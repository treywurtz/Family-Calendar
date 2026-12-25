// Calendar API: calendars, events, monthly themes, notes, import/export.
// Every query is scoped to the logged-in user.
import express from 'express';
import multer from 'multer';
import { requireUser } from './auth.js';
import { DEFAULT_HOLIDAYS, isHolidayId, isWedding } from '../public/js/lib/calendar-core.js';
import { TEMPLATE_IDS, defaultTemplateFor } from '../public/js/lib/themes.js';
import { parseCalendarWorkbook, parseEventsCsv, eventsToCsv, validDay } from './import.js';
import { buildIcs } from './ics.js';
import { sharingRoutes } from './sharing.js';
import crypto from 'node:crypto';

// Only used for importing a spreadsheet or CSV; nothing uploaded is stored.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = msg => new HttpError(400, msg);

const intOrNull = v => (v === null || v === undefined || v === '' ? null : Number.parseInt(v, 10));
const yearOk = y => Number.isInteger(y) && y >= 1900 && y <= 2200;

function cleanEvent(body, existing = {}) {
  const e = { ...existing, ...body };
  const out = {
    month: Number.parseInt(e.month, 10),
    day: Number.parseInt(e.day, 10),
    year_started: intOrNull(e.year_started),
    hide_number: e.hide_number ? 1 : 0,
    in_memory: e.in_memory ? 1 : 0,
    name: String(e.name || '').trim().slice(0, 120),
    event_type: String(e.event_type || '').trim().slice(0, 80),
    only_year: intOrNull(e.only_year),
  };
  if (isWedding(out)) {
    out.event_type = 'Wedding';
    out.only_year = null;
    if (out.year_started === null) throw bad('Please enter the year of the wedding, so it can turn into an anniversary after that.');
  }
  if (!(out.month >= 1 && out.month <= 12)) throw bad('Please choose a month.');
  if (!validDay(out.month, out.day)) throw bad('That day doesn\'t exist in that month.');
  if (!out.name) throw bad('Please enter a name.');
  if (out.year_started !== null && !yearOk(out.year_started)) throw bad('Year started should be a 4-digit year.');
  if (out.only_year !== null && !yearOk(out.only_year)) throw bad('The one-time year should be a 4-digit year.');
  return out;
}

export function calendarRouter(db) {
  const r = express.Router();
  r.use(requireUser);

  // Who may do what with a calendar: its owner can do anything; people it's shared with can
  // edit ('editor') or only look and print ('viewer'). Everyone else gets "not found".
  const RANK = { viewer: 1, editor: 2, owner: 3 };
  const access = async (req, need = 'view') => {
    const cal = await db.get(`SELECT c.*, CASE WHEN c.user_id = ? THEN 'owner' ELSE m.role END AS role
      FROM calendars c LEFT JOIN calendar_members m ON m.calendar_id = c.id AND m.user_id = ?
      WHERE c.id = ? AND (c.user_id = ? OR m.user_id IS NOT NULL)`, [req.user.id, req.user.id, req.params.id, req.user.id]);
    if (!cal) throw new HttpError(404, 'Calendar not found.');
    const needed = need === 'view' ? 1 : need === 'edit' ? 2 : 3;
    if (RANK[cal.role] < needed) {
      throw new HttpError(403, need === 'owner' ? 'Only the calendar\'s owner can do that.' : 'You can look at this calendar but not change it.');
    }
    return cal;
  };
  const touch = id => db.run("UPDATE calendars SET updated_at = datetime('now') WHERE id = ?", [id]);
  // Never send the phone-calendar link to people the calendar is only shared with.
  const shape = cal => {
    const out = { ...cal, holidays: JSON.parse(cal.holidays) };
    if (cal.role && cal.role !== 'owner') delete out.feed_token;
    return out;
  };

  const INSERT_EVENT = `INSERT INTO events (calendar_id, month, day, year_started, hide_number, name, event_type, only_year, in_memory)
    VALUES (?,?,?,?,?,?,?,?,?)`;
  const eventArgs = (calId, e) => [calId, e.month, e.day, e.year_started, e.hide_number, e.name, e.event_type, e.only_year, e.in_memory];
  const SET_THEME = `INSERT INTO month_themes (calendar_id, month, template_id) VALUES (?,?,?)
    ON CONFLICT(calendar_id, month) DO UPDATE SET template_id = excluded.template_id`;

  /** Creates a calendar with a theme for every month; `t` is an open transaction. */
  async function createCalendar(t, userId, { title, year, week_start, holidays, paper = 'letter' }) {
    const { lastInsertRowid: id } = await t.run(
      'INSERT INTO calendars (user_id, title, year, week_start, holidays, paper) VALUES (?,?,?,?,?,?)',
      [userId, title, year, week_start, JSON.stringify(holidays), paper]);
    for (let m = 1; m <= 12; m++) await t.run(SET_THEME, [id, m, defaultTemplateFor(m)]);
    return id;
  }

  // ---- calendars
  r.get('/', async (req, res) => {
    const rows = await db.all(`SELECT c.*, (SELECT COUNT(*) FROM events e WHERE e.calendar_id = c.id) AS event_count,
        CASE WHEN c.user_id = ? THEN 'owner' ELSE m.role END AS role, o.name AS owner_name, o.email AS owner_email
      FROM calendars c JOIN users o ON o.id = c.user_id
      LEFT JOIN calendar_members m ON m.calendar_id = c.id AND m.user_id = ?
      WHERE c.user_id = ? OR m.user_id IS NOT NULL
      ORDER BY (c.user_id = ?) DESC, c.updated_at DESC`, [req.user.id, req.user.id, req.user.id, req.user.id]);
    res.json({ calendars: rows.map(shape) });
  });

  r.post('/', async (req, res) => {
    const title = String(req.body.title || '').trim().slice(0, 100) || 'Family Calendar';
    const year = Number.parseInt(req.body.year, 10) || new Date().getFullYear() + 1;
    if (!yearOk(year)) throw bad('Please choose a year between 1900 and 2200.');
    const week_start = req.body.week_start === 'monday' ? 'monday' : 'sunday';
    const id = await db.tx(t => createCalendar(t, req.user.id, { title, year, week_start, holidays: DEFAULT_HOLIDAYS }));
    res.status(201).json({ id });
  });

  r.get('/:id', async (req, res) => {
    const cal = await access(req, 'view');
    const year = Number.parseInt(req.query.year, 10) || cal.year;
    const [events, themes, notes] = await Promise.all([
      db.all('SELECT * FROM events WHERE calendar_id = ? ORDER BY month, day, id', [cal.id]),
      db.all('SELECT * FROM month_themes WHERE calendar_id = ? ORDER BY month', [cal.id]),
      db.all('SELECT month, text FROM month_notes WHERE calendar_id = ? AND year = ?', [cal.id, year]),
    ]);
    const owner = await db.get('SELECT name, email FROM users WHERE id = ?', [cal.user_id]);
    res.json({ calendar: shape(cal), role: cal.role, owner: cal.role === 'owner' ? null : { name: owner.name, email: owner.email },
      year, events, themes, notes });
  });

  r.patch('/:id', async (req, res) => {
    const cal = await access(req, 'edit');
    const b = req.body;
    const next = {
      title: b.title !== undefined ? String(b.title).trim().slice(0, 100) || cal.title : cal.title,
      year: b.year !== undefined ? Number.parseInt(b.year, 10) : cal.year,
      week_start: b.week_start !== undefined ? (b.week_start === 'monday' ? 'monday' : 'sunday') : cal.week_start,
      paper: b.paper !== undefined ? (['letter', 'a4', 'legal'].includes(b.paper) ? b.paper : 'letter') : cal.paper,
      holidays: b.holidays !== undefined ? JSON.stringify([...new Set(b.holidays)].filter(isHolidayId)) : cal.holidays,
      hide_numbers: b.hide_numbers !== undefined ? (b.hide_numbers ? 1 : 0) : cal.hide_numbers,
      cupcakes: b.cupcakes !== undefined ? (b.cupcakes ? 1 : 0) : cal.cupcakes,
      holiday_icons: b.holiday_icons !== undefined ? (b.holiday_icons ? 1 : 0) : cal.holiday_icons,
      rings: b.rings !== undefined ? (b.rings ? 1 : 0) : cal.rings,
      cover_template: b.cover_template !== undefined
        ? (b.cover_template && TEMPLATE_IDS.has(b.cover_template) ? b.cover_template : null) : cal.cover_template,
    };
    if (!yearOk(next.year)) throw bad('Please choose a year between 1900 and 2200.');
    await db.run(`UPDATE calendars SET title = ?, year = ?, week_start = ?, paper = ?, holidays = ?, cover_template = ?, hide_numbers = ?, cupcakes = ?, holiday_icons = ?, rings = ?,
      updated_at = datetime('now') WHERE id = ?`, [next.title, next.year, next.week_start, next.paper, next.holidays, next.cover_template, next.hide_numbers, next.cupcakes, next.holiday_icons, next.rings, cal.id]);
    res.json({ calendar: shape({ ...(await db.get('SELECT * FROM calendars WHERE id = ?', [cal.id])), role: cal.role }) });
  });

  r.delete('/:id', async (req, res) => {
    const cal = await access(req, 'owner');
    await db.batch([
      ['DELETE FROM month_notes WHERE calendar_id = ?', [cal.id]],
      ['DELETE FROM month_themes WHERE calendar_id = ?', [cal.id]],
      ['DELETE FROM events WHERE calendar_id = ?', [cal.id]],
      ['DELETE FROM calendar_members WHERE calendar_id = ?', [cal.id]],
      ['DELETE FROM calendar_invites WHERE calendar_id = ?', [cal.id]],
      ['DELETE FROM calendars WHERE id = ?', [cal.id]],
    ]);
    res.json({ ok: true });
  });

  r.post('/:id/copy', async (req, res) => {
    const cal = await access(req, 'view');
    const id = await db.tx(async t => {
      const newId = await createCalendar(t, req.user.id, { title: cal.role === 'owner' ? `${cal.title} (copy)` : cal.title, year: cal.year,
        week_start: cal.week_start, holidays: JSON.parse(cal.holidays), paper: cal.paper });
      await t.run('UPDATE calendars SET cover_template = ?, hide_numbers = ?, cupcakes = ?, holiday_icons = ?, rings = ? WHERE id = ?', [cal.cover_template, cal.hide_numbers || 0, cal.cupcakes ?? 1, cal.holiday_icons ?? 1, cal.rings ?? 1, newId]);
      await t.run(`INSERT INTO events (calendar_id, month, day, year_started, hide_number, name, event_type, only_year, in_memory)
        SELECT ?, month, day, year_started, hide_number, name, event_type, only_year, in_memory FROM events WHERE calendar_id = ?`, [newId, cal.id]);
      await t.run(`UPDATE month_themes SET template_id = (SELECT o.template_id FROM month_themes o
        WHERE o.calendar_id = ? AND o.month = month_themes.month) WHERE calendar_id = ?`, [cal.id, newId]);
      await t.run(`INSERT INTO month_notes (calendar_id, year, month, text)
        SELECT ?, year, month, text FROM month_notes WHERE calendar_id = ?`, [newId, cal.id]);
      return newId;
    });
    res.status(201).json({ id });
  });

  // ---- events
  r.post('/:id/events', async (req, res) => {
    const cal = await access(req, 'edit');
    const ev = cleanEvent(req.body);
    const { lastInsertRowid } = await db.run(INSERT_EVENT, eventArgs(cal.id, ev));
    await touch(cal.id);
    res.status(201).json({ event: await db.get('SELECT * FROM events WHERE id = ?', [lastInsertRowid]) });
  });

  r.patch('/:id/events/:eventId', async (req, res) => {
    const cal = await access(req, 'edit');
    const existing = await db.get('SELECT * FROM events WHERE id = ? AND calendar_id = ?', [req.params.eventId, cal.id]);
    if (!existing) throw new HttpError(404, 'Event not found.');
    const ev = cleanEvent(req.body, existing);
    await db.run(`UPDATE events SET month = ?, day = ?, year_started = ?, hide_number = ?, name = ?, event_type = ?,
      only_year = ?, in_memory = ? WHERE id = ?`, [ev.month, ev.day, ev.year_started, ev.hide_number, ev.name, ev.event_type, ev.only_year, ev.in_memory, existing.id]);
    await touch(cal.id);
    res.json({ event: await db.get('SELECT * FROM events WHERE id = ?', [existing.id]) });
  });

  r.delete('/:id/events/:eventId', async (req, res) => {
    const cal = await access(req, 'edit');
    await db.run('DELETE FROM events WHERE id = ? AND calendar_id = ?', [req.params.eventId, cal.id]);
    await touch(cal.id);
    res.json({ ok: true });
  });

  // ---- themes & notes
  r.put('/:id/themes/:month', async (req, res) => {
    const cal = await access(req, 'edit');
    const month = Number.parseInt(req.params.month, 10);
    if (!(month >= 1 && month <= 12)) throw bad('Unknown month.');
    if (!TEMPLATE_IDS.has(req.body.template_id)) throw bad('Unknown theme.');
    await db.run(SET_THEME, [cal.id, month, req.body.template_id]);
    await touch(cal.id);
    res.json({ theme: await db.get('SELECT * FROM month_themes WHERE calendar_id = ? AND month = ?', [cal.id, month]) });
  });

  r.put('/:id/themes', async (req, res) => { // one theme for the whole year
    const cal = await access(req, 'edit');
    if (!TEMPLATE_IDS.has(req.body.template_id)) throw bad('Unknown theme.');
    await db.batch(Array.from({ length: 12 }, (_, i) => [SET_THEME, [cal.id, i + 1, req.body.template_id]]));
    await touch(cal.id);
    res.json({ themes: await db.all('SELECT * FROM month_themes WHERE calendar_id = ? ORDER BY month', [cal.id]) });
  });

  r.put('/:id/notes/:year/:month', async (req, res) => {
    const cal = await access(req, 'edit');
    const year = Number.parseInt(req.params.year, 10), month = Number.parseInt(req.params.month, 10);
    if (!yearOk(year) || !(month >= 1 && month <= 12)) throw bad('Unknown month.');
    const text = String(req.body.text || '').slice(0, 2000);
    await db.run(`INSERT INTO month_notes (calendar_id, year, month, text) VALUES (?,?,?,?)
      ON CONFLICT(calendar_id, year, month) DO UPDATE SET text = excluded.text`, [cal.id, year, month, text]);
    res.json({ ok: true });
  });

  // ---- import / export
  r.post('/:id/import', upload.single('file'), async (req, res) => {
    const cal = await access(req, 'edit');
    if (!req.file) throw bad('Please choose a file.');
    const name = req.file.originalname.toLowerCase();
    let parsed;
    try {
      if (name.endsWith('.xlsx') || name.endsWith('.xlsm')) parsed = await parseCalendarWorkbook(req.file.buffer);
      else if (name.endsWith('.csv')) parsed = { events: parseEventsCsv(req.file.buffer.toString('utf8')), holidays: [] };
      else throw new Error('Please upload the calendar spreadsheet (.xlsx) or a .csv file.');
    } catch (err) {
      // Our own messages are friendly; anything else means the file wasn't in the expected shape.
      const friendly = /Inputs|Please upload|CSV needs/.test(err.message || '');
      throw bad(friendly ? err.message : 'That file couldn\'t be read. Please upload the calendar spreadsheet (.xlsx) saved from Excel, or a .csv file.');
    }
    const existing = await db.all('SELECT month, day, name, event_type FROM events WHERE calendar_id = ?', [cal.id]);
    const key = e => `${e.month}|${e.day}|${e.name.toLowerCase()}|${(e.event_type || '').toLowerCase()}`;
    const seen = new Set(existing.map(key));
    let added = 0, skipped = 0, invalid = 0;
    const writes = [];
    for (const raw of parsed.events) {
      let ev;
      try { ev = cleanEvent(raw); } catch { invalid++; continue; }
      if (seen.has(key(ev))) { skipped++; continue; }
      seen.add(key(ev));
      writes.push([INSERT_EVENT, eventArgs(cal.id, ev)]);
      added++;
    }
    const holidays = [...new Set([...JSON.parse(cal.holidays), ...parsed.holidays])];
    writes.push(["UPDATE calendars SET holidays = ?, updated_at = datetime('now') WHERE id = ?", [JSON.stringify(holidays), cal.id]]);
    if (req.body.use_settings === 'true') {
      if (parsed.year && yearOk(parsed.year)) writes.push(['UPDATE calendars SET year = ? WHERE id = ?', [parsed.year, cal.id]]);
      if (parsed.weekStart) writes.push(['UPDATE calendars SET week_start = ? WHERE id = ?', [parsed.weekStart, cal.id]]);
    }
    await db.batch(writes); // all saved together in one trip, or none at all
    res.json({ added, skipped, invalid, holidays: parsed.holidays.length });
  });

  sharingRoutes(r, db, access);

  // ---- phone calendars (.ics)
  r.post('/:id/feed', async (req, res) => { // make (or replace) the private subscription link
    const cal = await access(req, 'owner');
    const token = crypto.randomBytes(24).toString('base64url');
    await db.run('UPDATE calendars SET feed_token = ? WHERE id = ?', [token, cal.id]);
    res.json({ feed_token: token });
  });
  r.delete('/:id/feed', async (req, res) => { // switch the link off
    const cal = await access(req, 'owner');
    await db.run('UPDATE calendars SET feed_token = NULL WHERE id = ?', [cal.id]);
    res.json({ ok: true });
  });
  r.get('/:id/birthdays.ics', async (req, res) => { // one-time download: ten years from the calendar's year
    const cal = await access(req, 'view');
    const events = await db.all('SELECT * FROM events WHERE calendar_id = ? ORDER BY month, day, id', [cal.id]);
    const from = Math.max(cal.year, new Date().getFullYear());
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${cal.title.replace(/[^\w -]+/g, '').trim() || 'calendar'} birthdays.ics"`);
    res.send(buildIcs(cal, events, { fromYear: from, toYear: from + 9 }));
  });

  r.get('/:id/export.csv', async (req, res) => {
    const cal = await access(req, 'view');
    const events = await db.all('SELECT * FROM events WHERE calendar_id = ? ORDER BY month, day, id', [cal.id]);
    const filename = `${cal.title.replace(/[^\w -]+/g, '').trim() || 'calendar'} events.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('﻿' + eventsToCsv(events));
  });

  return r;
}

/**
 * The private subscription link phones check for updates (no login; the link itself is the key).
 * Covers last year to four years ahead, so it always stays current without anyone doing anything.
 */
export function feedHandler(db) {
  return async (req, res) => {
    const token = String(req.params.file || '').replace(/\.ics$/i, '');
    const cal = token.length >= 20 && await db.get('SELECT * FROM calendars WHERE feed_token = ?', [token]);
    if (!cal) return res.status(404).type('text').send('This calendar link has been switched off or replaced.');
    const events = await db.all('SELECT * FROM events WHERE calendar_id = ? ORDER BY month, day, id', [cal.id]);
    const now = new Date().getFullYear();
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(buildIcs(cal, events, { fromYear: now - 1, toYear: now + 4 }));
  };
}

export { HttpError };
