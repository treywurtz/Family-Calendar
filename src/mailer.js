// Sends email: password resets, invitations, and (if switched on) backups.
//
// Render's free plan blocks ordinary email sending (SMTP), so online we use Brevo's
// web API instead: set BREVO_API_KEY and MAIL_FROM_EMAIL (a sender address you've
// verified in Brevo), plus optional MAIL_FROM_NAME.
// SMTP_* settings still work on hosts that allow SMTP. With neither set, emails are
// written to the server log instead, which is handy for testing on your own computer.
import nodemailer from 'nodemailer';

const fromName = () => process.env.MAIL_FROM_NAME || 'Family Calendar Maker';

let smtp = null;
if (process.env.SMTP_HOST) {
  smtp = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
}

export function emailConfigured() {
  return Boolean((process.env.BREVO_API_KEY && process.env.MAIL_FROM_EMAIL) || smtp);
}

async function sendWithBrevo({ to, subject, text, html, attachments }) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: fromName(), email: process.env.MAIL_FROM_EMAIL },
      to: [{ email: to }],
      subject,
      textContent: text,
      ...(html ? { htmlContent: html } : {}),
      ...(attachments?.length ? { attachment: attachments.map(a => ({ name: a.name, content: Buffer.from(a.content).toString('base64') })) } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Brevo said ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

/** Sends one email. Throws if the email service refuses it. */
export async function sendMail({ to, subject, text, html, attachments }) {
  if (process.env.BREVO_API_KEY && process.env.MAIL_FROM_EMAIL) return sendWithBrevo({ to, subject, text, html, attachments });
  if (smtp) {
    return smtp.sendMail({ from: `"${fromName()}" <${process.env.MAIL_FROM_EMAIL || process.env.SMTP_USER}>`, to, subject, text, html,
      attachments: attachments?.map(a => ({ filename: a.name, content: a.content })) });
  }
  console.log(`\n[email not set up — would send]\nTo: ${to}\nSubject: ${subject}\n\n${text}\n${attachments?.length ? `(attached: ${attachments.map(a => a.name).join(', ')})\n` : ''}`);
}

// Brevo switches off API keys that go 90 days without being used. The site may go months
// without anyone resetting a password, so the daily health check (from the free daily
// visit on cron-job.org) makes one small read-only request at most once a day to keep
// the key in use. It reads a count of sent emails; it sends nothing.
let lastTouch = 0;
export async function keepEmailKeyActive() {
  if (!process.env.BREVO_API_KEY) return 'not set up';
  if (Date.now() - lastTouch < 20 * 60 * 60 * 1000) return 'ok';
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/statistics/aggregatedReport?days=1', {
      headers: { 'api-key': process.env.BREVO_API_KEY, accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Brevo said ${res.status}`);
    lastTouch = Date.now();
    return 'ok';
  } catch (err) {
    console.error('Email key check failed:', err.message);
    return 'problem';
  }
}
