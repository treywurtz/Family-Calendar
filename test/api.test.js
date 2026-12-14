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

    // "in loving memory" is saved and kept when editing other details
    const mem = await a.call('POST', `/api/calendars/${id}/events`, { month: 12, day: 9, name: "Grandpa Joe's", event_type: 'Birthday', year_started: 1938, in_memory: true });
    assert.equal(mem.body.event.in_memory, 1);
    const memEdit = await a.call('PATCH', `/api/calendars/${id}/events/${mem.body.event.id}`, { day: 10 });
    assert.equal(memEdit.body.event.in_memory, 1);
    await a.call('DELETE', `/api/calendars/${id}/events/${mem.body.event.id}`);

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

    // phone calendar: private link works without logging in, and can be replaced or turned off
    const feed = (await a.call('POST', `/api/calendars/${id}/feed`)).body.feed_token;
    const pub = await fetch(`${base}/feed/${feed}.ics`);
    assert.equal(pub.status, 200);
    assert.match(pub.headers.get('content-type'), /text\/calendar/);
    assert.match(await pub.text(), /SUMMARY:Alex's \d+th Birthday/);
    assert.equal((await b.call('POST', `/api/calendars/${id}/feed`)).status, 404, 'only the owner can make a link');
    const feed2 = (await a.call('POST', `/api/calendars/${id}/feed`)).body.feed_token;
    assert.equal((await fetch(`${base}/feed/${feed}.ics`)).status, 404, 'old link stops working');
    assert.equal((await fetch(`${base}/feed/${feed2}.ics`)).status, 200);
    await a.call('DELETE', `/api/calendars/${id}/feed`);
    assert.equal((await fetch(`${base}/feed/${feed2}.ics`)).status, 404);
    assert.equal((await fetch(`${base}/api/calendars/${id}/birthdays.ics`)).status, 401, 'download needs a login');
    assert.match((await a.call('GET', `/api/calendars/${id}/birthdays.ics`)).body, /BEGIN:VCALENDAR/);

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

    // change name and email: email needs the password and must be free
    assert.equal((await a.call('POST', '/api/auth/change-details', { email: 'b@x.com', password: 'password1' })).status, 409);
    assert.equal((await a.call('POST', '/api/auth/change-details', { email: 'new@x.com', password: 'wrong' })).status, 400);
    const changed = await a.call('POST', '/api/auth/change-details', { name: 'Ann', email: 'new@x.com', password: 'password1' });
    assert.deepEqual([changed.body.user.name, changed.body.user.email], ['Ann', 'new@x.com']);
    assert.equal((await a.call('POST', '/api/auth/change-details', { name: 'Annie' })).status, 200, 'name alone needs no password');
    assert.equal((await client(base).call('POST', '/api/auth/login', { email: 'new@x.com', password: 'password1' })).status, 200);

    assert.equal((await a.call('DELETE', '/api/auth/account', { password: 'password1' })).status, 200);
    assert.equal((await a.call('GET', '/api/calendars')).status, 401);
  } finally { server.close(); }
});

test('password reset, login limits, owner numbers', async () => {
  process.env.OWNER_EMAIL = 'owner@x.com';
  process.env.CONTACT_EMAIL = 'hello@x.com';
  const { server, base } = await start();
  const logged = [];
  const origLog = console.log;
  console.log = (...a) => { logged.push(a.join(' ')); };
  try {
    const owner = client(base), other = client(base), anon = client(base);
    await owner.call('POST', '/api/auth/signup', { email: 'owner@x.com', password: 'password1', name: 'Owner' });
    await other.call('POST', '/api/auth/signup', { email: 'other@x.com', password: 'password2' });

    // config is public; owner flag only for the owner
    assert.deepEqual((await anon.call('GET', '/api/config')).body, { contactEmail: 'hello@x.com', owner: false, printOrders: false, printOrdersPublic: false });
    assert.equal((await owner.call('GET', '/api/config')).body.owner, true);
    // owner numbers: owner only, and totals only
    assert.equal((await other.call('GET', '/api/owner/stats')).status, 404);
    const stats = (await owner.call('GET', '/api/owner/stats')).body;
    assert.equal(stats.users, 2);
    assert.ok(!JSON.stringify(stats).includes('@'), 'no email addresses in owner numbers');

    // forgot password: same answer for unknown emails; a real one gets a working link
    assert.equal((await anon.call('POST', '/api/auth/forgot', { email: 'nobody@x.com' })).status, 200);
    assert.equal((await anon.call('POST', '/api/auth/forgot', { email: 'other@x.com' })).status, 200);
    const link = logged.join('\n').match(/#\/reset\/([\w-]+)/);
    assert.ok(link, 'reset link was produced');
    assert.equal((await anon.call('POST', '/api/auth/reset', { token: link[1], password: 'newpassword9' })).status, 200);
    assert.equal((await anon.call('POST', '/api/auth/reset', { token: link[1], password: 'again12345' })).status, 400, 'link works once');
    assert.equal((await anon.call('POST', '/api/auth/login', { email: 'other@x.com', password: 'newpassword9' })).status, 200);

    // ten wrong passwords lock that one email for a while, not everyone
    for (let i = 0; i < 10; i++) await anon.call('POST', '/api/auth/login', { email: 'owner@x.com', password: 'wrong' });
    assert.equal((await anon.call('POST', '/api/auth/login', { email: 'owner@x.com', password: 'password1' })).status, 429);
    assert.equal((await anon.call('POST', '/api/auth/login', { email: 'other@x.com', password: 'newpassword9' })).status, 200);
    // the owner is told about new sign-ups (totals only), at most 25 a day
    const notices = () => logged.filter(l => l.includes('New sign-up on Family Calendar Maker'));
    assert.equal(notices().length, 1, 'one notice for other@x.com, none for the owner signing up');
    assert.ok(!notices()[0].includes('other@x.com'), 'notice never names who signed up');
    // many sign-ups from one address still work
    for (let i = 0; i < 40; i++) {
      assert.equal((await client(base).call('POST', '/api/auth/signup', { email: `fan${i}@x.com`, password: 'password1' })).status, 201);
    }
    await new Promise(r => setTimeout(r, 300));
    assert.equal(notices().length, 25, 'notices stop at 25 a day');
    assert.ok(notices()[24].includes("That's 25 of these today"));
  } finally {
    console.log = origLog;
    server.close();
    delete process.env.OWNER_EMAIL; delete process.env.CONTACT_EMAIL;
  }
});

test('sign-up robot traps and the owner account list', async () => {
  const { makeSignupTicket, checkSignupTicket } = await import('../src/auth.js');
  const t0 = 1_800_000_000_000;
  const tk = makeSignupTicket(t0);
  assert.equal(checkSignupTicket(tk, t0 + 500), 'fast');
  assert.equal(checkSignupTicket(tk, t0 + 4000), 'ok');
  assert.equal(checkSignupTicket(tk, t0 + 7 * 3600000), 'bad');
  assert.equal(checkSignupTicket(tk.replace(/.$/, c => (c === 'A' ? 'B' : 'A')), t0 + 4000), 'bad');
  assert.equal(checkSignupTicket(`${t0 - 10000}.${tk.split('.')[1]}`, t0 + 4000), 'bad', 'can\'t reuse a signature with another time');
  assert.equal(checkSignupTicket(undefined), 'bad');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcm-own-'));
  const db = await openDb({ url: `file:${path.join(dir, 't.db')}` });
  const saved = { owner: process.env.OWNER_EMAIL, tickets: process.env.SIGNUP_TICKETS };
  process.env.OWNER_EMAIL = 'boss@x.com';
  const server = createApp({ db }).listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const origLog = console.log; console.log = () => {};
  try {
    const mk = () => { let cookie = ''; return async (method, url, body) => {
      const res = await fetch(base + url, { method, headers: { 'X-Requested-With': 'fetch', 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) });
      const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
      return { status: res.status, body: await res.json().catch(() => null) };
    }; };
    const boss = mk(), bot = mk(), real = mk();
    // the hidden box catches robots even with tickets off
    assert.equal((await bot('POST', '/api/auth/signup', { email: 'bot@x.com', password: 'password1', website: 'http://spam' })).status, 400);
    // with tickets on: none or too quick is refused
    process.env.SIGNUP_TICKETS = 'on';
    assert.equal((await bot('POST', '/api/auth/signup', { email: 'bot@x.com', password: 'password1' })).body.retry, 'bad');
    const { ticket } = (await bot('GET', '/api/auth/signup-ticket')).body;
    assert.equal((await bot('POST', '/api/auth/signup', { email: 'bot@x.com', password: 'password1', ticket })).body.retry, 'fast');
    process.env.SIGNUP_TICKETS = 'off';

    await boss('POST', '/api/auth/signup', { email: 'boss@x.com', password: 'password1', name: 'Boss' });
    await real('POST', '/api/auth/signup', { email: 'real@x.com', password: 'password1', name: 'Real' });
    await real('POST', '/api/calendars', { title: 'Mine', year: 2027 });
    await bot('POST', '/api/auth/signup', { email: 'bot1@x.com', password: 'password1', name: 'xJqzPw' });

    // only the owner sees the list, and others can't delete
    assert.equal((await real('GET', '/api/owner/users')).status, 404);
    assert.equal((await real('POST', '/api/owner/users/delete', { ids: [1] })).status, 404);
    const { users } = (await boss('GET', '/api/owner/users')).body;
    assert.deepEqual(users.map(u => [u.email, u.calendars]).sort(), [['boss@x.com', 0], ['bot1@x.com', 0], ['real@x.com', 1]]);
    assert.ok(users.every(u => u.created_at && u.last_seen_at && !('password_hash' in u)));
    const id = e => users.find(u => u.email === e).id;
    // can't delete yourself; deleting the robot works
    assert.equal((await boss('POST', '/api/owner/users/delete', { ids: [id('boss@x.com')] })).status, 400);
    assert.equal((await boss('POST', '/api/owner/users/delete', { ids: [id('bot1@x.com')] })).body.deleted, 1);
    assert.equal((await bot('GET', '/api/calendars')).status, 401, 'the robot is logged out');
    assert.deepEqual((await boss('GET', '/api/owner/users')).body.users.map(u => u.email).sort(), ['boss@x.com', 'real@x.com']);
  } finally {
    console.log = origLog; server.close();
    for (const [k, v] of [['OWNER_EMAIL', saved.owner], ['SIGNUP_TICKETS', saved.tickets]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('sign-up refuses test-only email addresses', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcm-fake-'));
  const db = await openDb({ url: `file:${path.join(dir, 't.db')}` });
  const server = createApp({ db }).listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const origLog = console.log; console.log = () => {};
  try {
    const su = email => fetch(base + '/api/auth/signup', { method: 'POST', headers: { 'X-Requested-With': 'fetch', 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'password1' }) }).then(r => r.status);
    for (const e of ['mass1179@test.com', 'a@example.com', 'a@EXAMPLE.org', 'a@foo.test', 'a@site.invalid']) assert.equal(await su(e), 400, e);
    for (const e of ['a@gmail.com', 'a@contest.com', 'a@testing.com', 'a@test.co.uk']) assert.equal(await su(e), 201, e);
  } finally { console.log = origLog; server.close(); }
});
