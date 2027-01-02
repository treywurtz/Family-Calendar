// Family Calendar Maker — web server.
// Run `npm start`, then open http://localhost:3000
import './src/env.js';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb } from './src/db.js';
import { authMiddleware, authRouter, deleteUserData } from './src/auth.js';
import { calendarRouter, feedHandler } from './src/calendars.js';
import { invitesRouter } from './src/sharing.js';
import { keepEmailKeyActive } from './src/mailer.js';
import { makeBackup, maybeEmailBackup } from './src/backup.js';

export function createApp({ db, production = process.env.NODE_ENV === 'production' } = {}) {
  const app = express();
  const root = path.dirname(fileURLToPath(import.meta.url));
  if (production) app.set('trust proxy', 1); // behind the host's HTTPS proxy

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'"],
        'font-src': ["'self'"],
        // decal-ranch.myshopify.com: the Decal Ranch logo on the "friend of the site" card
        'img-src': ["'self'", 'data:', 'blob:', 'https://decal-ranch.myshopify.com'],
        'upgrade-insecure-requests': production ? [] : null,
      },
    },
    hsts: production,
  }));
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use(authMiddleware(db));

  // CSRF protection: state-changing API calls must come from our own pages.
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.get('X-Requested-With') !== 'fetch') return res.status(403).json({ error: 'Request blocked.' });
    next();
  });

  app.use('/api/auth', authRouter(db, { secureCookies: production }));
  app.use('/api/calendars', calendarRouter(db));
  app.use('/api/invites', invitesRouter(db));
  app.get('/feed/:file', feedHandler(db));
  // Visited once a day by cron-job.org: keeps the database and the email key in use.
  app.get('/api/health', async (_req, res) => {
    await db.get('SELECT 1 AS ok');
    const email = await keepEmailKeyActive();
    res.json({ ok: true, email, backups: await maybeEmailBackup(db) });
  });

  // Public settings the pages need (no secrets).
  const isOwner = req => Boolean(req.user && process.env.OWNER_EMAIL
    && req.user.email.toLowerCase() === process.env.OWNER_EMAIL.trim().toLowerCase());
  // SPONSOR=off in Render hides the Decal Ranch "friend of the site" card and footer link.
  app.get('/api/config', (req, res) => res.json({ contactEmail: process.env.CONTACT_EMAIL || null, owner: isOwner(req),
    sponsor: String(process.env.SPONSOR || 'on').trim().toLowerCase() !== 'off' }));

  // Owner-only numbers: totals only, never anyone's details.
  app.get('/api/owner/stats', async (req, res) => {
    if (!isOwner(req)) return res.status(404).json({ error: 'Not found.' });
    const one = sql => db.get(sql).then(r => r.n);
    const [users, users7, users30, calendars, events, active7] = await Promise.all([
      one('SELECT COUNT(*) AS n FROM users'),
      one("SELECT COUNT(*) AS n FROM users WHERE created_at >= datetime('now', '-7 days')"),
      one("SELECT COUNT(*) AS n FROM users WHERE created_at >= datetime('now', '-30 days')"),
      one('SELECT COUNT(*) AS n FROM calendars'),
      one('SELECT COUNT(*) AS n FROM events'),
      one("SELECT COUNT(*) AS n FROM calendars WHERE updated_at >= datetime('now', '-7 days')"),
    ]);
    const byDay = await db.all(`SELECT date(created_at) AS day, COUNT(*) AS n FROM users
      WHERE created_at >= datetime('now', '-30 days') GROUP BY day ORDER BY day`);
    const backups = String(process.env.BACKUP_EMAILS || 'off').trim().toLowerCase();
    res.json({ users, users7, users30, calendars, events, active7, byDay, backups: ['weekly', 'monthly'].includes(backups) ? backups : 'off' });
  });
  // Owner-only: every account, with the clues that tell a real person from a robot
  // (did they make a calendar or add anything? have they come back?).
  app.get('/api/owner/users', async (req, res) => {
    if (!isOwner(req)) return res.status(404).json({ error: 'Not found.' });
    const users = await db.all(`SELECT u.id, u.email, u.name, u.created_at, u.last_seen_at,
        (SELECT COUNT(*) FROM calendars c WHERE c.user_id = u.id) AS calendars,
        (SELECT COUNT(*) FROM events e JOIN calendars c ON c.id = e.calendar_id WHERE c.user_id = u.id) AS events,
        (SELECT COUNT(*) FROM calendar_members m WHERE m.user_id = u.id) AS shared_with_them
      FROM users u ORDER BY u.created_at DESC, u.id DESC LIMIT 2000`);
    res.json({ users });
  });
  // Owner-only: remove accounts (e.g. robots). Never the owner's own account.
  app.post('/api/owner/users/delete', async (req, res) => {
    if (!isOwner(req)) return res.status(404).json({ error: 'Not found.' });
    const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(Number))].filter(n => Number.isInteger(n) && n > 0 && n !== req.user.id);
    if (!ids.length) return res.status(400).json({ error: 'Pick at least one account.' });
    if (ids.length > 500) return res.status(400).json({ error: 'Delete at most 500 at a time.' });
    for (const uid of ids) await deleteUserData(db, uid);
    res.json({ deleted: ids.length });
  });
  // Owner-only: a copy of everything saved on the site, as a .zip.
  app.get('/api/owner/backup', async (req, res) => {
    if (!isOwner(req)) return res.status(404).json({ error: 'Not found.' });
    const { buffer, name } = await makeBackup(db);
    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' });
    res.send(buffer);
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

  // Fonts and icons never change, so browsers may keep them. Everything else is checked on every visit
  // (a quick "has it changed?" question), so updates show up on a normal reload.
  for (const dir of ['fonts', 'icons']) {
    app.use(`/${dir}`, express.static(path.join(root, 'public', dir), {
      setHeaders: res => res.setHeader('Cache-Control', 'public, max-age=2592000'),
    }));
  }
  // The main page has the site's own address filled into its link-preview tags.
  const indexTemplate = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  const sendIndex = (req, res) => {
    const base = (process.env.PUBLIC_URL || `${production ? 'https' : req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(indexTemplate.replaceAll('__BASE_URL__', base.replace(/[<>"]/g, '')));
  };
  app.get(['/', '/index.html'], sendIndex);
  // For search engines: everything public may be read; the API and account pages aren't worth indexing.
  const siteBase = req => (process.env.PUBLIC_URL || `${production ? 'https' : req.protocol}://${req.get('host')}`).replace(/\/+$/, '').replace(/[<>"]/g, '');
  app.get('/robots.txt', (req, res) => {
    res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /feed/\n\nSitemap: ${siteBase(req)}/sitemap.xml\n`);
  });
  app.get('/sitemap.xml', (req, res) => {
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteBase(req)}/</loc><changefreq>monthly</changefreq></url>\n</urlset>\n`);
  });
  app.use(express.static(path.join(root, 'public'), {
    index: false,
    extensions: ['html'],
    setHeaders: res => res.setHeader('Cache-Control', 'no-cache'),
  }));
  app.get('/{*splat}', sendIndex);

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'That file is too large.' });
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on our side. Please try again.' : err.message });
  });
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const db = await openDb();
  console.log(`Saving data in: ${db.url.startsWith('file:') ? db.url.slice(5) : 'Turso (' + db.url + ')'}`);
  createApp({ db }).listen(port, () => console.log(`Family Calendar Maker running at http://localhost:${port}`));
  // Also check the email key each time the site wakes up, so a daily visit that only
  // reaches Render's "waking up" page still keeps the key from expiring.
  keepEmailKeyActive().then(status => console.log(`Email key check: ${status}`));
}
