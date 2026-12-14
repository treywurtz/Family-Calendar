// Accounts: sign up, log in, log out, password reset. Sessions are random tokens
// in an httpOnly cookie; only a SHA-256 hash of each token is stored.
import express from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { sendMail } from './mailer.js';

const SESSION_DAYS = 60;
const COOKIE = 'fcm_session';
const hash = t => crypto.createHash('sha256').update(t).digest('hex');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Addresses that are only ever used for testing, never by real people.
const FAKE_DOMAIN = /@(?:test\.com|example\.(?:com|org|net)|(?:[^@]+\.)?(?:test|example|invalid|localhost))$/i;

const escHtml = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function resetEmailHtml(name, link) {
  return `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#26262e;max-width:520px">
  <p>Hi${name ? ` ${escHtml(name)}` : ''},</p>
  <p>Someone asked to reset the password for your <strong>Family Calendar Maker</strong> account.</p>
  <p><a href="${escHtml(link)}" style="display:inline-block;background:#2f6f4f;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">Choose a new password</a></p>
  <p style="font-size:14px;color:#6b6b76">This link works for one hour. If the button doesn't work, copy this address into your browser:<br>${escHtml(link)}</p>
  <p style="font-size:14px;color:#6b6b76">If this wasn't you, you can ignore this email. Your password won't change.</p></div>`;
}

// Tells the site owner (OWNER_EMAIL) when someone new signs up. Totals only: the email never
// includes who signed up. At most 25 a day so a busy day can't flood the inbox or use up the
// daily email allowance that password resets also need. Set NOTIFY_SIGNUPS=off to stop them.
const notified = { day: '', count: 0 };
const DAILY_NOTICE_LIMIT = 25;
async function notifyOwnerOfSignup(db, newEmail, req) {
  const owner = (process.env.OWNER_EMAIL || '').trim();
  if (!owner || process.env.NOTIFY_SIGNUPS === 'off' || newEmail.toLowerCase() === owner.toLowerCase()) return;
  const today = new Date().toISOString().slice(0, 10);
  if (notified.day !== today) { notified.day = today; notified.count = 0; }
  if (notified.count >= DAILY_NOTICE_LIMIT) return;
  notified.count++;
  const { n: total } = await db.get('SELECT COUNT(*) AS n FROM users');
  const { n: todayCount } = await db.get("SELECT COUNT(*) AS n FROM users WHERE date(created_at) = date('now')");
  const base = (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const last = notified.count === DAILY_NOTICE_LIMIT
    ? `\n\nThat's ${DAILY_NOTICE_LIMIT} of these today, so the rest of today's sign-ups won't send an email. See them all on your Owner page.` : '';
  await sendMail({
    to: owner,
    subject: `New sign-up on Family Calendar Maker (${total} total)`,
    text: `Someone just created an account on Family Calendar Maker.\n\nTotal accounts: ${total}\nNew today: ${todayCount}${last}\n\nOwner page: ${base}/#/owner`,
  });
}

export function authMiddleware(db) {
  return async (req, _res, next) => {
    try {
      const token = req.cookies?.[COOKIE];
      req.user = token
        ? (await db.get(`SELECT u.id, u.email, u.name, u.last_seen_at FROM sessions s JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = ? AND s.expires_at > ?`, [hash(token), Date.now()])) || null
        : null;
      // Note the last visit, at most once an hour (shown on the Owner page's account list).
      if (req.user && (!req.user.last_seen_at || Date.parse(req.user.last_seen_at + 'Z') < Date.now() - 3600000)) {
        db.run("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?", [req.user.id]).catch(() => {});
      }
      if (req.user) delete req.user.last_seen_at;
      next();
    } catch (err) { next(err); }
  };
}

export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  next();
}

// ---- sign-up tickets: "this form was opened at time T", signed so it can't be faked.
// The key changes whenever the server restarts; the page then just fetches a new ticket.
const TICKET_KEY = crypto.randomBytes(32);
const MIN_TICKET_AGE = Number(process.env.SIGNUP_MIN_SECONDS ?? 3) * 1000;
const sign = t => crypto.createHmac('sha256', TICKET_KEY).update(String(t)).digest('base64url');
export function makeSignupTicket(now = Date.now()) { return `${now}.${sign(now)}`; }
export function checkSignupTicket(ticket, now = Date.now()) {
  const [t, sig] = String(ticket || '').split('.');
  if (!t || !sig || sig.length !== 43) return 'bad';
  const a = Buffer.from(sig), b = Buffer.from(sign(t));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return 'bad';
  const age = now - Number(t);
  if (age < MIN_TICKET_AGE) return 'fast';
  if (age > 6 * 3600000) return 'bad';
  return 'ok';
}

/** Removes a user and everything they own. */
export async function deleteUserData(db, userId) {
  const inCals = 'calendar_id IN (SELECT id FROM calendars WHERE user_id = ?)';
  await db.batch([
    [`DELETE FROM calendar_members WHERE ${inCals} OR user_id = ?`, [userId, userId]],
    [`DELETE FROM calendar_invites WHERE ${inCals} OR invited_by = ?`, [userId, userId]],
    [`DELETE FROM month_notes WHERE ${inCals}`, [userId]],
    [`DELETE FROM month_themes WHERE ${inCals}`, [userId]],
    [`DELETE FROM events WHERE ${inCals}`, [userId]],
    ['DELETE FROM calendars WHERE user_id = ?', [userId]],
    ['DELETE FROM print_order_items WHERE order_id IN (SELECT id FROM print_orders WHERE user_id = ?)', [userId]],
    ['DELETE FROM print_orders WHERE user_id = ?', [userId]],
    ['DELETE FROM sessions WHERE user_id = ?', [userId]],
    ['DELETE FROM password_resets WHERE user_id = ?', [userId]],
    ['DELETE FROM users WHERE id = ?', [userId]],
  ]);
}

export function authRouter(db, { secureCookies }) {
  const r = express.Router();
  // Limits on repeated attempts. Most are counted per email address, not per network address:
  // behind a hosting provider many visitors can share one address, and a busy launch day
  // must never lock everyone out at once.
  const msg = { error: 'Too many attempts. Please wait a few minutes and try again.' };
  const opts = { standardHeaders: true, legacyHeaders: false, message: msg };
  const byEmail = req => `email:${String(req.body?.email || '').trim().toLowerCase()}`;
  const loginLimiter = rateLimit({ ...opts, windowMs: 15 * 60 * 1000, limit: 10, keyGenerator: byEmail });
  const forgotLimiter = rateLimit({ ...opts, windowMs: 60 * 60 * 1000, limit: 5, keyGenerator: byEmail });
  const accountLimiter = rateLimit({ ...opts, windowMs: 15 * 60 * 1000, limit: 10, keyGenerator: req => `user:${req.user?.id}` });
  // Per network address. A family on one Wi-Fi can still sign up together; a script can't make dozens.
  const signupLimiter = rateLimit({ ...opts, windowMs: 60 * 60 * 1000, limit: Number(process.env.SIGNUP_PER_HOUR) || 30 });
  const resetLimiter = rateLimit({ ...opts, windowMs: 15 * 60 * 1000, limit: 100 });

  async function startSession(res, userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const expires = Date.now() + SESSION_DAYS * 864e5;
    await db.batch([
      ['INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)', [hash(token), userId, expires]],
      ['DELETE FROM sessions WHERE expires_at < ?', [Date.now()]],
    ]);
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: secureCookies, maxAge: SESSION_DAYS * 864e5, path: '/' });
  }

  r.get('/me', (req, res) => res.json({ user: req.user }));

  r.get('/signup-ticket', (_req, res) => res.json({ ticket: makeSignupTicket() }));

  r.post('/signup', signupLimiter, async (req, res) => {
    const email = String(req.body.email || '').trim();
    const name = String(req.body.name || '').trim().slice(0, 80);
    const password = String(req.body.password || '');
    if (!EMAIL_RE.test(email) || FAKE_DOMAIN.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
    if (password.length < 8) return res.status(400).json({ error: 'Passwords need at least 8 characters.' });
    if (await db.get('SELECT 1 AS x FROM users WHERE email = ?', [email])) {
      return res.status(409).json({ error: 'An account with that email already exists. Try logging in.' });
    }
    // Bot traps (people never notice them): a hidden box only robots fill in, and a ticket from
    // the sign-up page that must be at least a few seconds old, so scripts can't sign up instantly.
    if (String(req.body.website || '').trim()) return res.status(400).json({ error: 'Something went wrong. Please try again.' });
    const ticket = process.env.SIGNUP_TICKETS === 'off' ? 'ok' : checkSignupTicket(req.body.ticket); // off only in tests
    if (ticket !== 'ok') {
      return res.status(400).json({ error: ticket === 'fast' ? 'One moment… please try again.' : 'Please reload the page and try again.', retry: ticket });
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const { lastInsertRowid: id } = await db.run("INSERT INTO users (email, name, password_hash, last_seen_at) VALUES (?,?,?,datetime('now'))", [email, name, passwordHash]);
    await startSession(res, id);
    res.status(201).json({ user: { id, email, name } });
    notifyOwnerOfSignup(db, email, req).catch(err => console.error('Sign-up notice failed:', err.message));
  });

  r.post('/login', loginLimiter, async (req, res) => {
    const email = String(req.body.email || '').trim();
    const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);
    const ok = user && await bcrypt.compare(String(req.body.password || ''), user.password_hash);
    if (!ok) return res.status(401).json({ error: 'That email and password don\'t match.' });
    await startSession(res, user.id);
    db.run("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?", [user.id]).catch(() => {});
    res.json({ user: { id: user.id, email: user.email, name: user.name } });
  });

  r.post('/logout', async (req, res) => {
    const token = req.cookies?.[COOKIE];
    if (token) await db.run('DELETE FROM sessions WHERE token_hash = ?', [hash(token)]);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  // Always answers the same way, so the form can't be used to discover who has an account.
  r.post('/forgot', forgotLimiter, async (req, res) => {
    const email = String(req.body.email || '').trim();
    const user = await db.get('SELECT id, email, name FROM users WHERE email = ?', [email]);
    if (user) {
      const token = crypto.randomBytes(32).toString('base64url');
      await db.run('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?,?,?)',
        [hash(token), user.id, Date.now() + 60 * 60 * 1000]);
      const base = (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
      const link = `${base}/#/reset/${token}`;
      try {
        await sendMail({
          to: user.email,
          subject: 'Reset your Family Calendar Maker password',
          text: `Hi${user.name ? ` ${user.name}` : ''},\n\nSomeone asked to reset the password for your Family Calendar Maker account.\n\n`
            + `To choose a new password, open this link within the next hour:\n${link}\n\n`
            + `If this wasn't you, you can ignore this email. Your password won't change.`,
          html: resetEmailHtml(user.name, link),
        });
      } catch (err) {
        // Don't tell the visitor (that would reveal the account exists); log it for the owner.
        console.error('Password reset email failed:', err.message);
      }
    }
    res.json({ ok: true });
  });

  r.post('/reset', resetLimiter, async (req, res) => {
    const token = String(req.body.token || '');
    const password = String(req.body.password || '');
    if (password.length < 8) return res.status(400).json({ error: 'Passwords need at least 8 characters.' });
    const row = await db.get('SELECT * FROM password_resets WHERE token_hash = ? AND expires_at > ?', [hash(token), Date.now()]);
    if (!row) return res.status(400).json({ error: 'This reset link has expired. Please request a new one.' });
    const passwordHash = await bcrypt.hash(password, 12);
    await db.batch([
      ['UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, row.user_id]],
      ['DELETE FROM password_resets WHERE user_id = ?', [row.user_id]],
      ['DELETE FROM sessions WHERE user_id = ?', [row.user_id]],
    ]);
    await startSession(res, row.user_id);
    res.json({ ok: true });
  });

  r.post('/change-password', requireUser, accountLimiter, async (req, res) => {
    const user = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!await bcrypt.compare(String(req.body.current || ''), user.password_hash)) {
      return res.status(400).json({ error: 'Your current password isn\'t right.' });
    }
    const password = String(req.body.password || '');
    if (password.length < 8) return res.status(400).json({ error: 'Passwords need at least 8 characters.' });
    await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(password, 12), user.id]);
    res.json({ ok: true });
  });

  // Change name and/or email. Changing the email needs the current password, and the old
  // address gets a heads-up, so a stolen login can't quietly take over the account.
  r.post('/change-details', requireUser, accountLimiter, async (req, res) => {
    const user = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    const name = req.body.name !== undefined ? String(req.body.name).trim().slice(0, 80) : user.name;
    const email = req.body.email !== undefined ? String(req.body.email).trim() : user.email;
    const emailChanged = email.toLowerCase() !== user.email.toLowerCase();
    if (emailChanged) {
      if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
      if (!await bcrypt.compare(String(req.body.password || ''), user.password_hash)) {
        return res.status(400).json({ error: 'Your current password isn\'t right.' });
      }
      if (await db.get('SELECT 1 AS x FROM users WHERE email = ? AND id <> ?', [email, user.id])) {
        return res.status(409).json({ error: 'Another account already uses that email.' });
      }
    }
    await db.run('UPDATE users SET name = ?, email = ? WHERE id = ?', [name, email, user.id]);
    if (emailChanged) {
      sendMail({
        to: user.email,
        subject: 'Your Family Calendar Maker email was changed',
        text: `The email address for your Family Calendar Maker account was changed to ${email}.\n\n`
          + 'If you made this change, there is nothing to do. If you didn\'t, reply to this email or contact the site owner straight away.',
      }).catch(err => console.error('Email-change notice failed:', err.message));
    }
    res.json({ user: { id: user.id, email, name } });
  });

  r.delete('/account', requireUser, async (req, res) => {
    const user = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!await bcrypt.compare(String(req.body.password || ''), user.password_hash)) {
      return res.status(400).json({ error: 'Your password isn\'t right.' });
    }
    await deleteUserData(db, user.id);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  return r;
}
