// Family Calendar Maker — web server.
// Run `npm start`, then open http://localhost:3000
import './src/env.js';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './src/db.js';
import { authMiddleware, authRouter } from './src/auth.js';
import { calendarRouter } from './src/calendars.js';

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
        'img-src': ["'self'", 'data:', 'blob:'],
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
  app.get('/api/health', async (_req, res) => { await db.get('SELECT 1 AS ok'); res.json({ ok: true }); });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

  // Fonts and icons never change, so browsers may keep them. Everything else is checked on every visit
  // (a quick "has it changed?" question), so updates show up on a normal reload.
  for (const dir of ['fonts', 'icons']) {
    app.use(`/${dir}`, express.static(path.join(root, 'public', dir), {
      setHeaders: res => res.setHeader('Cache-Control', 'public, max-age=2592000'),
    }));
  }
  app.use(express.static(path.join(root, 'public'), {
    extensions: ['html'],
    setHeaders: res => res.setHeader('Cache-Control', 'no-cache'),
  }));
  app.get('/{*splat}', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(root, 'public', 'index.html'));
  });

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
}
