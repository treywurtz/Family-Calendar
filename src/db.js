// Database: where every account, calendar, event, theme choice and note is kept.
//
// Online, this is a Turso database (set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN).
// On your own computer it falls back to a single file, data/calendar.db, so you can
// test without a Turso account. Both use the same SQLite language, so the rest of the
// site doesn't care which one it is talking to.
import { createClient } from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATIONS = [
  // 1 — initial schema
  [
    `CREATE TABLE users (
      id            INTEGER PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name          TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE sessions (
      token_hash TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    )`,
    `CREATE INDEX sessions_user ON sessions(user_id)`,
    `CREATE TABLE password_resets (
      token_hash TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    )`,
    // A user can keep several calendars (e.g. one per side of the family).
    `CREATE TABLE calendars (
      id          INTEGER PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title       TEXT NOT NULL,
      year        INTEGER NOT NULL,
      week_start  TEXT NOT NULL DEFAULT 'sunday' CHECK (week_start IN ('sunday','monday')),
      paper       TEXT NOT NULL DEFAULT 'letter' CHECK (paper IN ('letter','a4','legal')),
      holidays    TEXT NOT NULL DEFAULT '[]',
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE INDEX calendars_user ON calendars(user_id)`,
    // Recurring events carry over every year; the age / anniversary number is
    // worked out from year_started each time a year is shown.
    `CREATE TABLE events (
      id           INTEGER PRIMARY KEY,
      calendar_id  INTEGER NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      month        INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
      day          INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
      year_started INTEGER,
      hide_number  INTEGER NOT NULL DEFAULT 0,
      name         TEXT NOT NULL,
      event_type   TEXT NOT NULL DEFAULT '',
      only_year    INTEGER,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE INDEX events_cal ON events(calendar_id, month, day)`,
    // Theme for each month: kept per calendar, so it carries year to year.
    `CREATE TABLE month_themes (
      calendar_id INTEGER NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      month       INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
      template_id TEXT NOT NULL,
      PRIMARY KEY (calendar_id, month)
    )`,
    // Notes box at the bottom of each month: per calendar year.
    `CREATE TABLE month_notes (
      calendar_id INTEGER NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      year        INTEGER NOT NULL,
      month       INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
      text        TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (calendar_id, year, month)
    )`,
  ],
  // 2 — "In loving memory": shows a halo next to the event
  [`ALTER TABLE events ADD COLUMN in_memory INTEGER NOT NULL DEFAULT 0`],
  // 3 — private link for subscribing to a calendar's birthdays from a phone
  [`ALTER TABLE calendars ADD COLUMN feed_token TEXT`, `CREATE UNIQUE INDEX calendars_feed ON calendars(feed_token)`],
  // 4 — optional cover page (theme id; empty = no cover)
  [`ALTER TABLE calendars ADD COLUMN cover_template TEXT`],
  // 5 — sharing a calendar with family: who has access, and invitations not yet accepted
  [
    `CREATE TABLE calendar_members (
      calendar_id INTEGER NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role        TEXT NOT NULL CHECK (role IN ('editor','viewer')),
      added_at    TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (calendar_id, user_id)
    )`,
    `CREATE INDEX calendar_members_user ON calendar_members(user_id)`,
    `CREATE TABLE calendar_invites (
      id          INTEGER PRIMARY KEY,
      calendar_id INTEGER NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      email       TEXT NOT NULL COLLATE NOCASE,
      role        TEXT NOT NULL CHECK (role IN ('editor','viewer')),
      token_hash  TEXT NOT NULL UNIQUE,
      invited_by  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at  INTEGER NOT NULL,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
  ],
  // 6 — small bits the server remembers, e.g. when the last backup email went out
  [`CREATE TABLE app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)`],
  // 7 — one switch to hide every age / anniversary number on a calendar
  [`ALTER TABLE calendars ADD COLUMN hide_numbers INTEGER NOT NULL DEFAULT 0`],
  // 8 — when each person last used the site (for the Owner page's account list)
  [`ALTER TABLE users ADD COLUMN last_seen_at TEXT`],
  // 9 — printed copies ordered from the site's owner (off until PRINT_ORDERS=on)
  [`CREATE TABLE print_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      calendar_id INTEGER NOT NULL,
      year INTEGER NOT NULL,
      copies INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL,
      fulfillment TEXT NOT NULL DEFAULT 'pickup',
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      include_cover INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'new',
      paid INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
   `CREATE INDEX print_orders_user ON print_orders(user_id)`],
  // 10 — the customer's ZIP code on print orders (orders are only taken near the owner)
  [`ALTER TABLE print_orders ADD COLUMN zip TEXT NOT NULL DEFAULT ''`, `ALTER TABLE print_orders ADD COLUMN miles INTEGER`],
  // 11 — one order can hold several different calendars; and the shipping estimate shown to the customer
  [`CREATE TABLE print_order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      calendar_id INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      copies INTEGER NOT NULL DEFAULT 1,
      include_cover INTEGER NOT NULL DEFAULT 0)`,
   `CREATE INDEX print_order_items_order ON print_order_items(order_id)`,
   `INSERT INTO print_order_items (order_id, calendar_id, title, copies, include_cover)
      SELECT o.id, o.calendar_id, COALESCE(c.title, ''), o.copies, o.include_cover FROM print_orders o LEFT JOIN calendars c ON c.id = o.calendar_id`,
   `ALTER TABLE print_orders ADD COLUMN ship_estimate REAL`],
  // 12 — a cupcake in the box of every birthday (on unless switched off for a calendar)
  [`ALTER TABLE calendars ADD COLUMN cupcakes INTEGER NOT NULL DEFAULT 1`],
  // 13 — a small picture on each holiday (on unless switched off for a calendar)
  [`ALTER TABLE calendars ADD COLUMN holiday_icons INTEGER NOT NULL DEFAULT 1`],
  // 14 — wedding rings in the box of every anniversary (on unless switched off for a calendar)
  [`ALTER TABLE calendars ADD COLUMN rings INTEGER NOT NULL DEFAULT 1`],
  // 15 — printed-copy ordering was taken off the site (owner's decision): remove its tables and any orders in them
  [`DROP TABLE IF EXISTS print_order_items`, `DROP TABLE IF EXISTS print_orders`],
];

// Rows come back as plain objects; ids as ordinary numbers.
const plain = rs => rs.rows.map(r => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]])));
const stmt = (sql, args = []) => ({ sql, args });

function wrap(exec) {
  return {
    async all(sql, args) { return plain(await exec(stmt(sql, args))); },
    async get(sql, args) { return (await this.all(sql, args))[0]; },
    async run(sql, args) {
      const rs = await exec(stmt(sql, args));
      return { changes: rs.rowsAffected, lastInsertRowid: rs.lastInsertRowid === undefined ? undefined : Number(rs.lastInsertRowid) };
    },
  };
}

/**
 * Opens the database and brings its tables up to date.
 * @param {{url?: string, authToken?: string}} [opts]
 */
export async function openDb(opts = {}) {
  let url = opts.url || process.env.TURSO_DATABASE_URL;
  const authToken = opts.authToken || process.env.TURSO_AUTH_TOKEN;
  if (!url) {
    const dir = process.env.DATA_DIR || path.resolve('data');
    fs.mkdirSync(dir, { recursive: true });
    url = `file:${path.join(dir, 'calendar.db')}`;
  }
  const client = createClient({ url, authToken });
  if (url.startsWith('file:')) await client.execute('PRAGMA journal_mode = WAL');
  await client.execute('PRAGMA foreign_keys = ON');

  const db = {
    ...wrap(s => client.execute(s)),
    /** Several writes that must all happen together, sent in one trip. */
    async batch(statements) {
      return client.batch(statements.map(([sql, args]) => stmt(sql, args)), 'write');
    },
    /** Reads and writes that must all happen together (or not at all). */
    async tx(fn) {
      const t = await client.transaction('write');
      try {
        const result = await fn(wrap(s => t.execute(s)));
        await t.commit();
        return result;
      } catch (err) {
        await t.rollback().catch(() => {});
        throw err;
      } finally {
        t.close();
      }
    },
    close: () => client.close(),
    url: url.replace(/\?.*$/, ''),
  };
  await migrate(db);
  return db;
}

async function migrate(db) {
  await db.run('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime(\'now\')))');
  const row = await db.get('SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations');
  for (let v = row.v; v < MIGRATIONS.length; v++) {
    await db.batch([...MIGRATIONS[v].map(sql => [sql]), ['INSERT INTO schema_migrations (version) VALUES (?)', [v + 1]]]);
  }
}
