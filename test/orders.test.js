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

test('print orders: hidden until switched on, then order → owner prints → status', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcm-ord-'));
  const db = await openDb({ url: `file:${path.join(dir, 't.db')}` });
  const saved = { owner: process.env.OWNER_EMAIL, on: process.env.PRINT_ORDERS, price: process.env.PRINT_PRICE, zip: process.env.PRINT_HOME_ZIP, miles: process.env.PRINT_MILES };
  process.env.PRINT_HOME_ZIP = '46204'; // downtown Indianapolis
  delete process.env.PRINT_MILES;
  process.env.OWNER_EMAIL = 'boss@x.com';
  delete process.env.PRINT_ORDERS;
  process.env.PRINT_PRICE = '$30 each';
  const server = createApp({ db }).listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const logs = []; const origLog = console.log; console.log = (...a) => logs.push(a.join(' '));
  try {
    const boss = client(base), mom = client(base), stranger = client(base);
    await boss.call('POST', '/api/auth/signup', { email: 'boss@x.com', password: 'password1', name: 'Trey' });
    await mom.call('POST', '/api/auth/signup', { email: 'mom@x.com', password: 'password1', name: 'Mom' });
    await stranger.call('POST', '/api/auth/signup', { email: 's@x.com', password: 'password1' });
    const { body: { id: calId } } = await mom.call('POST', '/api/calendars', { title: 'Mom Family', year: 2027 });
    await mom.call('POST', `/api/calendars/${calId}/events`, { month: 5, day: 2, name: "Grandma's", event_type: 'Birthday', year_started: 1950 });
    const order = { copies: 2, name: 'Mom', phone: '555-1234', fulfillment: 'pickup', year: 2027, zip: '46032' }; // Carmel, ~14 miles

    // ---- off: the public can't see or use it; the owner can (to try it out)
    assert.equal((await mom.call('GET', '/api/config')).body.printOrders, false);
    assert.equal((await mom.call('POST', `/api/calendars/${calId}/print-orders`, order)).status, 404);
    const bossCfg = (await boss.call('GET', '/api/config')).body;
    assert.equal(bossCfg.printOrders, true); assert.equal(bossCfg.printOrdersPublic, false); assert.equal(bossCfg.printPrice, '$30 each');
    const { body: { id: bossCal } } = await boss.call('POST', '/api/calendars', { title: 'Mine', year: 2027 });
    assert.equal((await boss.call('POST', `/api/calendars/${bossCal}/print-orders`, order)).status, 201);

    // ---- on
    process.env.PRINT_ORDERS = 'on';
    assert.equal((await mom.call('GET', '/api/config')).body.printOrdersPublic, true);
    // checks on what's entered
    assert.equal((await mom.call('POST', `/api/calendars/${calId}/print-orders`, { ...order, copies: 0 })).status, 400);
    assert.equal((await mom.call('POST', `/api/calendars/${calId}/print-orders`, { ...order, name: '' })).status, 400);
    assert.equal((await mom.call('POST', `/api/calendars/${calId}/print-orders`, { ...order, fulfillment: 'delivery', address: '' })).status, 400);
    // pickup / hand delivery only nearby: Kokomo (~50 miles) can't pick up, but mail goes anywhere (here: Los Angeles)
    const farPickup = await mom.call('POST', `/api/calendars/${calId}/print-orders`, { ...order, zip: '46901' });
    assert.equal(farPickup.status, 400); assert.match(farPickup.body.error, /Mail it to me/);
    assert.equal((await mom.call('POST', `/api/calendars/${calId}/print-orders`, { ...order, zip: '46901', fulfillment: 'delivery', address: '5 Far Rd, Kokomo' })).status, 400);
    assert.equal((await mom.call('POST', `/api/calendars/${calId}/print-orders`, { ...order, zip: '90012', fulfillment: 'ship' })).status, 400, 'mail needs an address');
    const mailed = await mom.call('POST', `/api/calendars/${calId}/print-orders`, { ...order, zip: '90012', fulfillment: 'ship', address: '200 N Spring St, Los Angeles, CA 90012' });
    assert.equal(mailed.status, 201);
    assert.equal((await mom.call('POST', `/api/calendars/${calId}/print-orders`, { ...order, zip: '00000', fulfillment: 'ship', address: '1 Nowhere Rd' })).status, 400, 'made-up ZIP');
    assert.equal((await mom.call('POST', `/api/calendars/${calId}/print-orders`, { ...order, zip: '' })).status, 400);
    const near = (await mom.call('GET', `/api/calendars/${calId}/print-zip?zip=46032`)).body;
    assert.equal(near.ok, true); assert.equal(near.near, true);
    const farCheck = (await mom.call('GET', `/api/calendars/${calId}/print-zip?zip=46901`)).body;
    assert.equal(farCheck.ok, true); assert.equal(farCheck.near, false); assert.ok(!('miles' in farCheck), 'never the distance');
    process.env.PRINT_MILES = '60';
    assert.equal((await mom.call('GET', `/api/calendars/${calId}/print-zip?zip=46901`)).body.near, true, 'PRINT_MILES widens the area');
    delete process.env.PRINT_MILES;
    await mom.call('DELETE', `/api/calendars/${calId}/print-orders/${mailed.body.id}`);
    // can't order someone else's calendar
    assert.equal((await stranger.call('POST', `/api/calendars/${calId}/print-orders`, order)).status, 404);
    const placed = await mom.call('POST', `/api/calendars/${calId}/print-orders`, { ...order, fulfillment: 'delivery', address: '1 Main St, Town', notes: 'After 5pm' });
    assert.equal(placed.status, 201);
    assert.ok(logs.some(l => l.includes('New print order') && l.includes('1 Main St')), 'owner is emailed');
    assert.ok(logs.some(l => l.includes('mom@x.com') && l.includes('We got your calendar order')), 'customer is emailed');
    assert.deepEqual((await mom.call('GET', `/api/calendars/${calId}/print-orders`)).body.orders.map(o => o.status), ['new', 'cancelled']);

    // ---- owner side
    assert.equal((await mom.call('GET', '/api/owner/orders')).status, 404);
    const { orders } = (await boss.call('GET', '/api/owner/orders')).body;
    const o = orders.find(x => x.id === placed.body.id);
    assert.equal(o.title, 'Mom Family'); assert.equal(o.copies, 2); assert.equal(o.address, '1 Main St, Town'); assert.equal(o.paid, 0);
    assert.equal(o.zip, '46032'); assert.equal(o.miles, 14);
    assert.ok(!logs.some(l => l.includes('We got your calendar order') && l.includes('miles')), 'the customer\'s email never shows the distance');
    const data = (await boss.call('GET', `/api/owner/orders/${o.id}/calendar`)).body;
    assert.equal(data.year, 2027); assert.equal(data.events.length, 1); assert.ok(!('feed_token' in data.calendar));
    assert.equal((await mom.call('GET', `/api/owner/orders/${o.id}/calendar`)).status, 404);
    assert.equal((await boss.call('PATCH', `/api/owner/orders/${o.id}`, { status: 'printed', paid: true })).body.order.paid, 1);
    assert.equal((await boss.call('PATCH', `/api/owner/orders/${o.id}`, { status: 'shipped-to-mars' })).status, 400);
    // once it's printed, the customer can't cancel it
    assert.equal((await mom.call('DELETE', `/api/calendars/${calId}/print-orders/${o.id}`)).status, 400);
    // a new one can be cancelled
    const second = (await mom.call('POST', `/api/calendars/${calId}/print-orders`, order)).body.id;
    assert.equal((await mom.call('DELETE', `/api/calendars/${calId}/print-orders/${second}`)).status, 200);
    assert.equal((await boss.call('GET', '/api/owner/orders')).body.orders.find(x => x.id === second).status, 'cancelled');

    // deleting an account removes its orders
    await mom.call('DELETE', '/api/auth/account', { password: 'password1' });
    assert.ok(!(await boss.call('GET', '/api/owner/orders')).body.orders.some(x => x.email === 'mom@x.com'));
  } finally {
    console.log = origLog; server.close();
    for (const [k, v] of [['OWNER_EMAIL', saved.owner], ['PRINT_ORDERS', saved.on], ['PRINT_PRICE', saved.price], ['PRINT_HOME_ZIP', saved.zip], ['PRINT_MILES', saved.miles]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});
