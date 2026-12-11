import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';
import { openDb } from '../src/db.js';

async function start() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcm-'));
  const db = await openDb({ url: process.env.TEST_DB_URL || `file:${path.join(dir, 'test.db')}` });
  const server = createApp({ db }).listen(0);
  await new Promise(r => server.once('listening', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
function client(base) {
  let cookie = '';
  const call = async (method, path, body, form) => {
    const headers = { 'X-Requested-With': 'fetch', cookie };
    if (body && !form) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + path, { method, headers, body: form ? body : body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text() };
  };
  return { call };
}

test('accounts, calendars, privacy, import', async () => {
  const { server, base } = await start();
  try {
    const a = client(base), b = client(base);
    assert.equal((await a.call('POST', '/api/auth/signup', { email: 'a@x.com', password: 'password1', name: 'A' })).status, 201);
    assert.equal((await a.call('POST', '/api/auth/signup', { email: 'A@x.com', password: 'password1' })).status, 409);
    assert.equal((await b.call('POST', '/api/auth/signup', { email: 'b@x.com', password: 'short' })).status, 400);
    await b.call('POST', '/api/auth/signup', { email: 'b@x.com', password: 'password2' });

    const { body: { id } } = await a.call('POST', '/api/calendars', { title: 'Fam', year: 2027 });
    const ev = await a.call('POST', `/api/calendars/${id}/events`, { month: 2, day: 30, name: "X's" });
    assert.equal(ev.status, 400, 'Feb 30 rejected');
    await a.call('POST', `/api/calendars/${id}/events`, { month: 1, day: 12, name: "Alex's", event_type: 'Birthday', year_started: 1971 });

    // a Wedding needs its year so it can become an anniversary
    assert.equal((await a.call('POST', `/api/calendars/${id}/events`, { month: 6, day: 27, name: "R and K's", event_type: 'wedding' })).status, 400);
    const wed = await a.call('POST', `/api/calendars/${id}/events`, { month: 6, day: 27, name: "R and K's", event_type: 'wedding', year_started: 2027 });
    assert.equal(wed.body.event.event_type, 'Wedding');

    // B cannot see or change A's calendar
    assert.equal((await b.call('GET', `/api/calendars/${id}`)).status, 404);
    assert.equal((await b.call('POST', `/api/calendars/${id}/events`, { month: 1, day: 1, name: 'hack' })).status, 404);
    assert.equal((await b.call('GET', '/api/calendars')).body.calendars.length, 0);

    // requests without the fetch header are blocked (CSRF)
    const raw = await fetch(`${base}/api/auth/logout`, { method: 'POST' });
    assert.equal(raw.status, 403);

    // import the original spreadsheet
    const fd = new FormData();
    fd.append('file', new Blob([fs.readFileSync(new URL('./fixtures/sample-calendar.xlsx', import.meta.url))]), 'Calendar.xlsx');
    const imp = await a.call('POST', `/api/calendars/${id}/import`, fd, true);
    assert.deepEqual(imp.body, { added: 68, skipped: 1, invalid: 0, holidays: 12 });

    // photo uploads no longer exist
    assert.equal((await a.call('POST', '/api/images', {})).status, 404);

    // notes are kept per year; themes carry over
    await a.call('PUT', `/api/calendars/${id}/themes/5`, { template_id: 'busy-bees' });
    await a.call('PUT', `/api/calendars/${id}/notes/2027/5`, { text: 'hello' });
    const y28 = await a.call('GET', `/api/calendars/${id}?year=2028`);
    assert.equal(y28.body.notes.length, 0);
    assert.equal(y28.body.themes.find(t => t.month === 5).template_id, 'busy-bees');

    // duplicating a calendar copies events, themes and notes
    const copy = await a.call('POST', `/api/calendars/${id}/copy`);
    const c2 = await a.call('GET', `/api/calendars/${copy.body.id}?year=2027`);
    assert.equal(c2.body.events.length, 70);
    assert.equal(c2.body.themes.length, 12);
    assert.equal(c2.body.themes.find(t => t.month === 5).template_id, 'busy-bees');
    assert.equal(c2.body.notes[0].text, 'hello');
    assert.equal((await a.call('DELETE', `/api/calendars/${copy.body.id}`)).status, 200);
    assert.equal((await a.call('GET', `/api/calendars/${copy.body.id}`)).status, 404);

    const csv = await a.call('GET', `/api/calendars/${id}/export.csv`);
    assert.match(csv.body, /Alex's/);

    assert.equal((await a.call('DELETE', '/api/auth/account', { password: 'password1' })).status, 200);
    assert.equal((await a.call('GET', '/api/calendars')).status, 401);
  } finally { server.close(); }
});
