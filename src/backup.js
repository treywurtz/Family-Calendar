// Backups of everything people have saved on the site.
//
// - The owner can download one any time from the Owner page ("Download backup now").
// - Backup EMAILS are OFF unless the BACKUP_EMAILS setting on Render is "weekly" or "monthly".
//   Then the daily health-check visit (cron-job.org) emails one to OWNER_EMAIL when it's due.
//
// A backup is a .zip holding one file, backup.json: every account (passwords stay scrambled,
// the same way the site stores them), calendar, event, theme, note and sharing setting.
// Logins in progress, password-reset links and unanswered invites are left out on purpose.
// scripts/restore-backup.js loads one into an empty database.
import JSZip from 'jszip';
import { sendMail, emailConfigured } from './mailer.js';

// In the order they must be loaded back (each table only points at tables above it).
export const BACKUP_TABLES = ['users', 'calendars', 'events', 'month_themes', 'month_notes', 'calendar_members', 'print_orders', 'print_order_items'];

export async function makeBackup(db) {
  const tables = {};
  for (const t of BACKUP_TABLES) tables[t] = await db.all(`SELECT * FROM ${t} ORDER BY rowid`);
  const data = { app: 'Family Calendar Maker', version: 1, made_at: new Date().toISOString(), tables };
  const zip = new JSZip();
  zip.file('backup.json', JSON.stringify(data));
  zip.file('READ ME.txt', [
    'Family Calendar Maker backup',
    `Made ${data.made_at}`,
    '',
    'This holds everything saved on the website. Keep it somewhere private:',
    'it includes everyone\'s names, email addresses and calendars.',
    'To load it into a new, empty database, see scripts/restore-backup.js in the website\'s code.',
  ].join('\r\n'));
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
  const counts = Object.fromEntries(Object.entries(tables).map(([t, rows]) => [t, rows.length]));
  return { buffer, name: `family-calendar-backup-${data.made_at.slice(0, 10)}.zip`, counts };
}

/** Reads a backup .zip (or its backup.json) and puts everything into an EMPTY database. */
export async function restoreBackup(db, fileBuffer) {
  let text;
  if (fileBuffer[0] === 0x50 && fileBuffer[1] === 0x4b) { // "PK" = a zip file
    const zip = await JSZip.loadAsync(fileBuffer);
    text = await zip.file('backup.json')?.async('string');
    if (!text) throw new Error('That zip file has no backup.json in it.');
  } else text = fileBuffer.toString('utf8');
  const data = JSON.parse(text);
  if (data.app !== 'Family Calendar Maker' || !data.tables) throw new Error("That isn't a Family Calendar Maker backup.");
  const existing = await db.get('SELECT COUNT(*) AS n FROM users');
  if (existing.n > 0) throw new Error('The database already has accounts in it. Restore only into a new, empty database.');
  const statements = [];
  for (const t of BACKUP_TABLES) {
    for (const row of data.tables[t] || []) {
      const cols = Object.keys(row);
      statements.push([`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map(c => row[c])]);
    }
  }
  await db.batch(statements);
  return Object.fromEntries(BACKUP_TABLES.map(t => [t, (data.tables[t] || []).length]));
}

const DAYS = { weekly: 7, monthly: 30 };

/** Called by the daily health check. Does nothing unless BACKUP_EMAILS is weekly or monthly. */
export async function maybeEmailBackup(db, now = Date.now()) {
  const mode = String(process.env.BACKUP_EMAILS || 'off').trim().toLowerCase();
  const to = process.env.OWNER_EMAIL?.trim();
  if (!DAYS[mode]) return 'off';
  if (!to || !emailConfigured()) return 'needs OWNER_EMAIL and email set up';
  const last = await db.get("SELECT value FROM app_state WHERE key = 'last_backup_email'");
  if (last && now - Number(last.value) < (DAYS[mode] - 0.5) * 86400000) return 'not due';
  // Claim this run first, so two visits at once can't both send one.
  await db.run(`INSERT INTO app_state (key, value) VALUES ('last_backup_email', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [String(now)]);
  try {
    const { buffer, name, counts } = await makeBackup(db);
    await sendMail({
      to,
      subject: `Family Calendar Maker ${mode} backup`,
      text: `Here's your ${mode} backup of Family Calendar Maker, attached as ${name}.\n\n`
        + `It has ${counts.users} account(s), ${counts.calendars} calendar(s) and ${counts.events} event(s).\n`
        + `Save it somewhere private. It has everyone's names, emails and calendars in it.\n\n`
        + `To stop these emails, set BACKUP_EMAILS to off in Render (Environment).`,
      attachments: [{ name, content: buffer }],
    });
    return 'sent';
  } catch (err) {
    // Let tomorrow's visit try again.
    if (last) await db.run("UPDATE app_state SET value = ? WHERE key = 'last_backup_email'", [last.value]);
    else await db.run("DELETE FROM app_state WHERE key = 'last_backup_email'");
    console.error('Backup email failed:', err.message);
    return 'problem';
  }
}
