// Sharing a calendar with family. The owner invites someone by email as an editor
// ("can edit") or a viewer ("can view"). The invite is a private link: whoever opens it
// and is logged in (or signs up) gets access. A link, not just a matching email address,
// is what grants access, so nobody can claim an invite by signing up with someone
// else's email.
import express from 'express';
import crypto from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { requireUser } from './auth.js';
import { sendMail } from './mailer.js';

const hash = t => crypto.createHash('sha256').update(t).digest('hex');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITE_DAYS = 30;
const ROLES = new Set(['editor', 'viewer']);
const roleWords = r => (r === 'editor' ? 'can edit' : 'can view');
const escHtml = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const baseUrl = req => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

/** Routes under /api/calendars/:id/... for the owner to manage who has access, and for leaving. */
export function sharingRoutes(r, db, access) {
  const invitesPerDay = rateLimit({ windowMs: 24 * 60 * 60 * 1000, limit: 30, keyGenerator: req => `invite:${req.user?.id}`,
    standardHeaders: true, legacyHeaders: false, message: { error: 'That\'s a lot of invites for one day. Please try again tomorrow.' } });

  r.get('/:id/sharing', async (req, res) => {
    const cal = await access(req, 'owner');
    const members = await db.all(`SELECT u.id AS user_id, u.name, u.email, m.role, m.added_at FROM calendar_members m
      JOIN users u ON u.id = m.user_id WHERE m.calendar_id = ? ORDER BY m.added_at`, [cal.id]);
    const invites = await db.all(`SELECT id, email, role, created_at FROM calendar_invites
      WHERE calendar_id = ? AND expires_at > ? ORDER BY id`, [cal.id, Date.now()]);
    res.json({ members, invites });
  });

  r.post('/:id/invites', invitesPerDay, async (req, res) => {
    const cal = await access(req, 'owner');
    const email = String(req.body.email || '').trim();
    const role = ROLES.has(req.body.role) ? req.body.role : 'viewer';
    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please enter a valid email address.');
    if (email.toLowerCase() === req.user.email.toLowerCase()) throw new HttpError(400, 'That\'s your own email. This calendar is already yours.');
    const already = await db.get(`SELECT 1 AS x FROM calendar_members m JOIN users u ON u.id = m.user_id
      WHERE m.calendar_id = ? AND u.email = ?`, [cal.id, email]);
    if (already) throw new HttpError(409, 'That person already has access. You can change what they can do in the list below.');
    const token = crypto.randomBytes(24).toString('base64url');
    await db.batch([
      ['DELETE FROM calendar_invites WHERE calendar_id = ? AND email = ?', [cal.id, email]], // a new invite replaces an old one
      ['INSERT INTO calendar_invites (calendar_id, email, role, token_hash, invited_by, expires_at) VALUES (?,?,?,?,?,?)',
        [cal.id, email, role, hash(token), req.user.id, Date.now() + INVITE_DAYS * 864e5]],
    ]);
    const link = `${baseUrl(req)}/#/invite/${token}`;
    const who = req.user.name || req.user.email;
    let emailed = true;
    try {
      await sendMail({
        to: email,
        subject: `${who} shared a family calendar with you`,
        text: `${who} has shared "${cal.title}" with you on Family Calendar Maker (you ${roleWords(role)} it).\n\n`
          + `To see it, open this link and log in or create a free account:\n${link}\n\nThe link works for ${INVITE_DAYS} days.`,
        html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#26262e;max-width:520px">
          <p><strong>${escHtml(who)}</strong> has shared <strong>${escHtml(cal.title)}</strong> with you on Family Calendar Maker
          (you ${roleWords(role)} it).</p>
          <p><a href="${escHtml(link)}" style="display:inline-block;background:#2f6f4f;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">Open the calendar</a></p>
          <p style="font-size:14px;color:#6b6b76">You'll be asked to log in or create a free account. The link works for ${INVITE_DAYS} days.
          If the button doesn't work, copy this address into your browser:<br>${escHtml(link)}</p></div>`,
      });
    } catch (err) {
      emailed = false;
      console.error('Invite email failed:', err.message);
    }
    res.status(201).json({ link, emailed });
  });

  r.delete('/:id/invites/:inviteId', async (req, res) => {
    const cal = await access(req, 'owner');
    await db.run('DELETE FROM calendar_invites WHERE id = ? AND calendar_id = ?', [req.params.inviteId, cal.id]);
    res.json({ ok: true });
  });

  r.patch('/:id/members/:userId', async (req, res) => {
    const cal = await access(req, 'owner');
    if (!ROLES.has(req.body.role)) throw new HttpError(400, 'Unknown access level.');
    await db.run('UPDATE calendar_members SET role = ? WHERE calendar_id = ? AND user_id = ?', [req.body.role, cal.id, req.params.userId]);
    res.json({ ok: true });
  });

  // The owner hands the calendar to someone it's already shared with. They become the owner;
  // the old owner stays on it as an editor (and can leave afterwards if they want).
  r.post('/:id/transfer', async (req, res) => {
    const cal = await access(req, 'owner');
    const to = await db.get(`SELECT u.id, u.name, u.email FROM calendar_members m JOIN users u ON u.id = m.user_id
      WHERE m.calendar_id = ? AND m.user_id = ?`, [cal.id, Number(req.body.userId)]);
    if (!to) throw new HttpError(400, 'You can only hand the calendar to someone it\'s already shared with.');
    await db.batch([
      ['UPDATE calendars SET user_id = ?, updated_at = datetime(\'now\') WHERE id = ?', [to.id, cal.id]],
      ['DELETE FROM calendar_members WHERE calendar_id = ? AND user_id = ?', [cal.id, to.id]],
      [`INSERT INTO calendar_members (calendar_id, user_id, role) VALUES (?, ?, 'editor')
        ON CONFLICT(calendar_id, user_id) DO UPDATE SET role = 'editor'`, [cal.id, req.user.id]],
    ]);
    const from = req.user.name || req.user.email;
    sendMail({
      to: to.email,
      subject: `${from} made you the owner of ${cal.title}`,
      text: `${from} has made you the owner of the calendar "${cal.title}" on Family Calendar Maker.\n\n`
        + `You can now share it with other family members, change who can edit it, and set up the phone-calendar link.\n`
        + `${from} can still edit it. Open it here: ${baseUrl(req)}/#/c/${cal.id}/settings`,
    }).catch(err => console.error('Ownership email failed:', err.message));
    res.json({ ok: true });
  });

  // The owner removes someone, or anyone removes themselves ("me") to leave a shared calendar.
  r.delete('/:id/members/:userId', async (req, res) => {
    const leaving = req.params.userId === 'me';
    const cal = await access(req, leaving ? 'view' : 'owner');
    if (leaving && cal.role === 'owner') throw new HttpError(400, 'You own this calendar. To get rid of it, delete it instead.');
    await db.run('DELETE FROM calendar_members WHERE calendar_id = ? AND user_id = ?', [cal.id, leaving ? req.user.id : req.params.userId]);
    res.json({ ok: true });
  });
}

/** /api/invites: look at an invite (no login needed) and accept it (logged in). */
export function invitesRouter(db) {
  const r = express.Router();
  const find = token => db.get(`SELECT i.*, c.title, c.user_id AS owner_id, u.name AS inviter_name, u.email AS inviter_email
    FROM calendar_invites i JOIN calendars c ON c.id = i.calendar_id JOIN users u ON u.id = i.invited_by
    WHERE i.token_hash = ? AND i.expires_at > ?`, [hash(String(token || '')), Date.now()]);

  r.get('/:token', async (req, res) => {
    const inv = await find(req.params.token);
    if (!inv) return res.status(404).json({ error: 'This invite link has expired or was cancelled. Ask for a new one.' });
    res.json({ title: inv.title, role: inv.role, from: inv.inviter_name || inv.inviter_email });
  });

  r.post('/:token/accept', requireUser, async (req, res) => {
    const inv = await find(req.params.token);
    if (!inv) return res.status(404).json({ error: 'This invite link has expired or was cancelled. Ask for a new one.' });
    if (inv.owner_id === req.user.id) {
      await db.run('DELETE FROM calendar_invites WHERE id = ?', [inv.id]);
      return res.json({ calendarId: inv.calendar_id, note: 'This is your own calendar.' });
    }
    await db.batch([
      [`INSERT INTO calendar_members (calendar_id, user_id, role) VALUES (?,?,?)
        ON CONFLICT(calendar_id, user_id) DO UPDATE SET role = excluded.role`, [inv.calendar_id, req.user.id, inv.role]],
      ['DELETE FROM calendar_invites WHERE id = ?', [inv.id]], // each link works once
    ]);
    res.json({ calendarId: inv.calendar_id });
  });
  return r;
}
