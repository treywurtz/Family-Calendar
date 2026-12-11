import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';
import { openDb } from '../src/db.js';

function client(base) {
  let cookie = '';
  const call = async (method, p, body) => {
    const headers = { 'X-Requested-With': 'fetch', cookie };
    if (body) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text() };
  };
  return { call };
}

test('sharing: invites, can-edit vs can-view, removing, leaving', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcm-share-'));
  const db = await openDb({ url: `file:${path.join(dir, 't.db')}` });
  const server = createApp({ db }).listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const origLog = console.log; console.log = () => {};
  try {
    const owner = client(base), sis = client(base), kid = client(base), stranger = client(base);
    await owner.call('POST', '/api/auth/signup', { email: 'mom@x.com', password: 'password1', name: 'Mom' });
    await sis.call('POST', '/api/auth/signup', { email: 'sis@x.com', password: 'password1' });
    await kid.call('POST', '/api/auth/signup', { email: 'kid@x.com', password: 'password1' });
    await stranger.call('POST', '/api/auth/signup', { email: 'x@x.com', password: 'password1' });
    const { body: { id } } = await owner.call('POST', '/api/calendars', { title: 'Family', year: 2027 });
    await owner.call('POST', `/api/calendars/${id}/events`, { month: 1, day: 12, name: "Pam's", event_type: 'Birthday', year_started: 1971 });
    await owner.call('POST', `/api/calendars/${id}/feed`);

    // only the owner can invite
    assert.equal((await sis.call('POST', `/api/calendars/${id}/invites`, { email: 'a@x.com' })).status, 404);
    assert.equal((await owner.call('POST', `/api/calendars/${id}/invites`, { email: 'mom@x.com' })).status, 400, 'not yourself');
    const inv1 = (await owner.call('POST', `/api/calendars/${id}/invites`, { email: 'sis@x.com', role: 'editor' })).body;
    const inv2 = (await owner.call('POST', `/api/calendars/${id}/invites`, { email: 'kid@x.com', role: 'viewer' })).body;
    const t1 = inv1.link.split('/invite/')[1], t2 = inv2.link.split('/invite/')[1];

    // anyone can look at an invite; accepting needs a login; each link works once
    assert.deepEqual((await stranger.call('GET', `/api/invites/${t1}`)).body, { title: 'Family', role: 'editor', from: 'Mom' });
    assert.equal((await client(base).call('POST', `/api/invites/${t1}/accept`)).status, 401);
    assert.equal((await sis.call('POST', `/api/invites/${t1}/accept`)).body.calendarId, id);
    assert.equal((await stranger.call('POST', `/api/invites/${t1}/accept`)).status, 404, 'used link is spent');
    await kid.call('POST', `/api/invites/${t2}/accept`);
    assert.equal((await stranger.call('GET', `/api/calendars/${id}`)).status, 404, 'others still see nothing');

    // the shared calendar appears in their lists, with their access level and the owner's name
    const sisList = (await sis.call('GET', '/api/calendars')).body.calendars;
    assert.deepEqual([sisList[0].id, sisList[0].role, sisList[0].owner_name], [id, 'editor', 'Mom']);
    const kidView = (await kid.call('GET', `/api/calendars/${id}`)).body;
    assert.equal(kidView.role, 'viewer');
    assert.equal(kidView.calendar.feed_token, undefined, 'the phone link stays private to the owner');
    assert.equal(kidView.events.length, 1);

    // editor can change things; viewer can't
    assert.equal((await sis.call('POST', `/api/calendars/${id}/events`, { month: 2, day: 3, name: "Sis's", event_type: 'Birthday' })).status, 201);
    assert.equal((await sis.call('PUT', `/api/calendars/${id}/themes/5`, { template_id: 'busy-bees' })).status, 200);
    assert.equal((await kid.call('POST', `/api/calendars/${id}/events`, { month: 2, day: 4, name: 'No' })).status, 403);
    assert.equal((await kid.call('PATCH', `/api/calendars/${id}`, { title: 'Mine' })).status, 403);
    assert.equal((await kid.call('PUT', `/api/calendars/${id}/notes/2027/1`, { text: 'hi' })).status, 403);
    assert.equal((await kid.call('GET', `/api/calendars/${id}/export.csv`)).status, 200, 'viewer can download');
    assert.match((await kid.call('GET', `/api/calendars/${id}/birthdays.ics`)).body, /Pam's 56th Birthday/);
    // only the owner deletes, shares, or controls the phone link
    assert.equal((await sis.call('DELETE', `/api/calendars/${id}`)).status, 403);
    assert.equal((await sis.call('GET', `/api/calendars/${id}/sharing`)).status, 403);
    assert.equal((await sis.call('POST', `/api/calendars/${id}/feed`)).status, 403);

    // a viewer can make their own copy, which is theirs alone
    const copy = (await kid.call('POST', `/api/calendars/${id}/copy`)).body.id;
    assert.equal((await kid.call('GET', `/api/calendars/${copy}`)).body.role, 'owner');
    assert.equal((await owner.call('GET', `/api/calendars/${copy}`)).status, 404);

    // owner sees who has access, changes and removes
    const sharing = (await owner.call('GET', `/api/calendars/${id}/sharing`)).body;
    assert.deepEqual(sharing.members.map(m => [m.email, m.role]), [['sis@x.com', 'editor'], ['kid@x.com', 'viewer']]);
    const kidId = sharing.members[1].user_id;
    await owner.call('PATCH', `/api/calendars/${id}/members/${kidId}`, { role: 'editor' });
    assert.equal((await kid.call('POST', `/api/calendars/${id}/events`, { month: 2, day: 4, name: 'Now ok' })).status, 201);
    await owner.call('DELETE', `/api/calendars/${id}/members/${kidId}`);
    assert.equal((await kid.call('GET', `/api/calendars/${id}`)).status, 404);

    // pending invites can be cancelled
    const inv3 = (await owner.call('POST', `/api/calendars/${id}/invites`, { email: 'aunt@x.com' })).body;
    const pending = (await owner.call('GET', `/api/calendars/${id}/sharing`)).body.invites;
    assert.equal(pending.length, 1);
    await owner.call('DELETE', `/api/calendars/${id}/invites/${pending[0].id}`);
    assert.equal((await stranger.call('GET', `/api/invites/${inv3.link.split('/invite/')[1]}`)).status, 404);

    // leaving; the owner can't "leave" their own calendar
    assert.equal((await sis.call('DELETE', `/api/calendars/${id}/members/me`)).status, 200);
    assert.equal((await sis.call('GET', `/api/calendars/${id}`)).status, 404);
    assert.equal((await owner.call('DELETE', `/api/calendars/${id}/members/me`)).status, 400);

    // deleting the owner's account removes the calendar for everyone
    await owner.call('POST', `/api/calendars/${id}/invites`, { email: 'kid@x.com' }).then(r => kid.call('POST', `/api/invites/${r.body.link.split('/invite/')[1]}/accept`));
    assert.equal((await kid.call('GET', `/api/calendars/${id}`)).status, 200);
    await owner.call('DELETE', '/api/auth/account', { password: 'password1' });
    assert.equal((await kid.call('GET', `/api/calendars/${id}`)).status, 404);
    assert.equal((await kid.call('GET', '/api/calendars')).body.calendars.length, 1, 'kid keeps their own copy');
  } finally { console.log = origLog; server.close(); }
});

test('sharing: the owner can hand the calendar to a family member', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcm-own-'));
  const db = await openDb({ url: `file:${path.join(dir, 't.db')}` });
  const server = createApp({ db }).listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const origLog = console.log; console.log = () => {};
  try {
    const dad = client(base), son = client(base), other = client(base);
    await dad.call('POST', '/api/auth/signup', { email: 'dad@x.com', password: 'password1', name: 'Dad' });
    await son.call('POST', '/api/auth/signup', { email: 'son@x.com', password: 'password1', name: 'Son' });
    await other.call('POST', '/api/auth/signup', { email: 'o@x.com', password: 'password1' });
    const { body: { id } } = await dad.call('POST', '/api/calendars', { title: 'Family', year: 2027 });
    await dad.call('POST', `/api/calendars/${id}/events`, { month: 5, day: 2, name: 'Grandma', event_type: 'Birthday' });
    const sonId = (await son.call('GET', '/api/auth/me')).body.user.id;
    const otherId = (await other.call('GET', '/api/auth/me')).body.user.id;

    // only to someone it's shared with, and only by the owner
    assert.equal((await dad.call('POST', `/api/calendars/${id}/transfer`, { userId: otherId })).status, 400);
    const t = (await dad.call('POST', `/api/calendars/${id}/invites`, { email: 'son@x.com', role: 'viewer' })).body.link.split('/invite/')[1];
    await son.call('POST', `/api/invites/${t}/accept`);
    assert.equal((await son.call('POST', `/api/calendars/${id}/transfer`, { userId: sonId })).status, 403);

    assert.equal((await dad.call('POST', `/api/calendars/${id}/transfer`, { userId: sonId })).status, 200);
    const sonView = (await son.call('GET', `/api/calendars/${id}`)).body;
    assert.equal(sonView.role, 'owner');
    assert.equal(sonView.events.length, 1, 'everything comes along');
    assert.equal((await dad.call('GET', `/api/calendars/${id}`)).body.role, 'editor', 'the old owner can still edit');
    const people = (await son.call('GET', `/api/calendars/${id}/sharing`)).body.members;
    assert.deepEqual(people.map(m => [m.email, m.role]), [['dad@x.com', 'editor']]);
    // the old owner can now leave, and the new owner keeps it
    assert.equal((await dad.call('DELETE', `/api/calendars/${id}/members/me`)).status, 200);
    assert.equal((await son.call('GET', `/api/calendars/${id}`)).status, 200);
    // and deleting the old owner's account doesn't touch it
    await dad.call('DELETE', '/api/auth/account', { password: 'password1' });
    assert.equal((await son.call('GET', `/api/calendars/${id}`)).body.events.length, 1);
  } finally {
    console.log = origLog;
    server.close();
  }
});
