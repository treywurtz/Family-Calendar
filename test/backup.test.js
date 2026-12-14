import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { openDb } from '../src/db.js';
import { makeBackup, restoreBackup, maybeEmailBackup } from '../src/backup.js';

const fresh = async () => openDb({ url: `file:${path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fcm-bk-')), 'b.db')}` });

async function fill(db) {
  await db.run("INSERT INTO users (id, email, name, password_hash) VALUES (1, 'a@x.com', 'Ann', 'hash1'), (2, 'b@x.com', 'Bob', 'hash2')");
  await db.run("INSERT INTO calendars (id, user_id, title, year) VALUES (10, 1, 'Smiths', 2027)");
  await db.run("INSERT INTO events (calendar_id, month, day, year_started, name, event_type, in_memory) VALUES (10, 3, 4, 1950, 'Grandpa', 'Birthday', 1), (10, 6, 1, 1980, 'Ann & Bob', 'Wedding', 0)");
  await db.run("INSERT INTO month_themes (calendar_id, month, template_id) VALUES (10, 1, 'winter-wonderland')");
  await db.run("INSERT INTO month_notes (calendar_id, year, month, text) VALUES (10, 2027, 1, 'Hello')");
  await db.run("INSERT INTO calendar_members (calendar_id, user_id, role) VALUES (10, 2, 'editor')");
  await db.run("INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (1, 'secret-session', 9999999999)");
}

test('backup zip round trip into an empty database', async () => {
  const db = await fresh();
  await fill(db);
  const { buffer, name, counts } = await makeBackup(db);
  assert.match(name, /^family-calendar-backup-\d{4}-\d{2}-\d{2}\.zip$/);
  assert.deepEqual(counts, { users: 2, calendars: 1, events: 2, month_themes: 1, month_notes: 1, calendar_members: 1, print_orders: 0, print_order_items: 0 });
  const json = await (await JSZip.loadAsync(buffer)).file('backup.json').async('string');
  assert.ok(!json.includes('secret-session'), 'logins in progress are left out');

  const db2 = await fresh();
  assert.deepEqual(await restoreBackup(db2, buffer), counts);
  const ev = await db2.all('SELECT name, in_memory FROM events ORDER BY month');
  assert.deepEqual(ev, [{ name: 'Grandpa', in_memory: 1 }, { name: 'Ann & Bob', in_memory: 0 }]);
  assert.equal((await db2.get('SELECT password_hash FROM users WHERE id = 2')).password_hash, 'hash2');
  assert.equal((await db2.get('SELECT role FROM calendar_members')).role, 'editor');
  // won't overwrite a database that already has people in it
  await assert.rejects(restoreBackup(db2, buffer), /empty database/);
});

test('backup emails are off unless switched on, and go out only when due', async () => {
  const db = await fresh();
  await fill(db);
  const saved = { ...process.env };
  try {
    delete process.env.BACKUP_EMAILS;
    assert.equal(await maybeEmailBackup(db), 'off');
    process.env.BACKUP_EMAILS = 'off';
    assert.equal(await maybeEmailBackup(db), 'off');
    process.env.BACKUP_EMAILS = 'weekly';
    delete process.env.OWNER_EMAIL;
    assert.match(await maybeEmailBackup(db), /needs/);
    process.env.OWNER_EMAIL = 'owner@x.com';
    process.env.BREVO_API_KEY = 'test'; process.env.MAIL_FROM_EMAIL = 'from@x.com';
    const realFetch = globalThis.fetch;
    const sent = [];
    globalThis.fetch = async (url, opts) => { sent.push(JSON.parse(opts.body)); return new Response('{}', { status: 201 }); };
    try {
      const day = 86400000, t0 = Date.UTC(2027, 0, 1);
      assert.equal(await maybeEmailBackup(db, t0), 'sent');
      assert.equal(sent[0].to[0].email, 'owner@x.com');
      assert.match(sent[0].attachment[0].name, /\.zip$/);
      assert.equal(await maybeEmailBackup(db, t0 + day), 'not due');
      assert.equal(await maybeEmailBackup(db, t0 + 7 * day), 'sent');
      process.env.BACKUP_EMAILS = 'monthly';
      assert.equal(await maybeEmailBackup(db, t0 + 20 * day), 'not due');
      assert.equal(await maybeEmailBackup(db, t0 + 37 * day), 'sent');
      // a failed send is retried the next day
      globalThis.fetch = async () => new Response('nope', { status: 500 });
      assert.equal(await maybeEmailBackup(db, t0 + 80 * day), 'problem');
      globalThis.fetch = async (url, opts) => { sent.push(1); return new Response('{}', { status: 201 }); };
      assert.equal(await maybeEmailBackup(db, t0 + 81 * day), 'sent');
    } finally { globalThis.fetch = realFetch; }
  } finally {
    for (const k of ['BACKUP_EMAILS', 'OWNER_EMAIL', 'BREVO_API_KEY', 'MAIL_FROM_EMAIL']) {
      if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
    }
  }
});
