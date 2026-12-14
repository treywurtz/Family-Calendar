import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';
import { openDb } from '../src/db.js';
import { shippingEstimate } from '../src/orders.js';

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

const ENV_KEYS = ['OWNER_EMAIL', 'PRINT_ORDERS', 'PRINT_PRICE', 'PRINT_HOME_ZIP', 'PRINT_MILES', 'PRINT_SHIPPING_TABLE'];

test('shipping estimate table', () => {
  const saved = process.env.PRINT_SHIPPING_TABLE;
  try {
    delete process.env.PRINT_SHIPPING_TABLE;
    assert.deepEqual([1, 2, 3, 8, 9, 20, 21].map(shippingEstimate), [14, 14, 26, 26, 36, 36, null]);
    process.env.PRINT_SHIPPING_TABLE = '1:10, 2-4:$18.50, 5-30:40';
    assert.deepEqual([1, 3, 30, 31].map(shippingEstimate), [10, 18.5, 40, null]);
    process.env.PRINT_SHIPPING_TABLE = 'nonsense';
    assert.equal(shippingEstimate(5), 26, 'a typo falls back to the default table');
  } finally { if (saved === undefined) delete process.env.PRINT_SHIPPING_TABLE; else process.env.PRINT_SHIPPING_TABLE = saved; }
});

test('print orders: hidden until switched on; several calendars per order; owner prints each', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcm-ord-'));
  const db = await openDb({ url: `file:${path.join(dir, 't.db')}` });
  const saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  process.env.OWNER_EMAIL = 'boss@x.com';
  process.env.PRINT_PRICE = '$30 each';
  process.env.PRINT_HOME_ZIP = '46204'; // downtown Indianapolis
  const server = createApp({ db }).listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const logs = []; const origLog = console.log; console.log = (...a) => logs.push(a.join(' '));
  try {
    const boss = client(base), mom = client(base), stranger = client(base);
    await boss.call('POST', '/api/auth/signup', { email: 'boss@x.com', password: 'password1', name: 'Trey' });
    await mom.call('POST', '/api/auth/signup', { email: 'mom@x.com', password: 'password1', name: 'Mom' });
    await stranger.call('POST', '/api/auth/signup', { email: 's@x.com', password: 'password1' });
    const momSide = (await mom.call('POST', '/api/calendars', { title: "Mom's Side", year: 2027 })).body.id;
    const dadSide = (await mom.call('POST', '/api/calendars', { title: "Dad's Side", year: 2027 })).body.id;
    await mom.call('POST', `/api/calendars/${momSide}/events`, { month: 5, day: 2, name: "Grandma's", event_type: 'Birthday', year_started: 1950 });
    await mom.call('PATCH', `/api/calendars/${dadSide}`, { cover_template: 'winter-wonderland' });
    const strangerCal = (await stranger.call('POST', '/api/calendars', { title: 'Not yours', year: 2027 })).body.id;
    const base0 = { name: 'Mom', phone: '555-1234', year: 2027, zip: '46032' }; // Carmel, ~14 miles
    const pickup = { ...base0, fulfillment: 'pickup', items: [{ calendarId: momSide, copies: 2 }] };

    // ---- off: the public can't see or use it; the owner can (to try it out)
    assert.equal((await mom.call('GET', '/api/config')).body.printOrders, false);
    assert.equal((await mom.call('POST', '/api/print-orders', pickup)).status, 404);
    assert.equal((await mom.call('GET', '/api/print-orders/mine')).status, 404);
    const bossCfg = (await boss.call('GET', '/api/config')).body;
    assert.equal(bossCfg.printOrders, true); assert.equal(bossCfg.printOrdersPublic, false);
    assert.equal(bossCfg.printShippingTable.length, 3);
    const bossCal = (await boss.call('POST', '/api/calendars', { title: 'Mine', year: 2027 })).body.id;
    assert.equal((await boss.call('POST', '/api/print-orders', { ...pickup, items: [{ calendarId: bossCal, copies: 1 }] })).status, 201);

    // ---- on
    process.env.PRINT_ORDERS = 'on';
    assert.equal((await mom.call('GET', '/api/config')).body.printOrdersPublic, true);
    // what's entered is checked
    for (const bad of [
      { ...pickup, items: [] },
      { ...pickup, items: [{ calendarId: momSide, copies: 0 }] },
      { ...pickup, items: [{ calendarId: momSide, copies: 51 }] },
      { ...pickup, items: [{ calendarId: momSide, copies: 1 }, { calendarId: momSide, copies: 2 }] }, // same calendar twice
      { ...pickup, name: '' },
      { ...pickup, zip: '' },
      { ...pickup, zip: '00000' },
      { ...pickup, fulfillment: 'ship' }, // mail needs an address
    ]) assert.equal((await mom.call('POST', '/api/print-orders', bad)).status, 400, JSON.stringify(bad));
    // only your own (or shared) calendars
    assert.equal((await mom.call('POST', '/api/print-orders', { ...pickup, items: [{ calendarId: strangerCal, copies: 1 }] })).status, 404);
    // pickup / hand delivery only nearby (Kokomo ~50 miles is too far)
    const farPickup = await mom.call('POST', '/api/print-orders', { ...pickup, zip: '46901' });
    assert.equal(farPickup.status, 400); assert.match(farPickup.body.error, /Mail it to me/);
    // the quick ZIP check says near / not near, never the distance
    const near = (await mom.call('GET', '/api/print-orders/zip?zip=46032')).body;
    assert.equal(near.ok, true); assert.equal(near.near, true);
    const far = (await mom.call('GET', '/api/print-orders/zip?zip=46901')).body;
    assert.equal(far.near, false); assert.ok(!('miles' in far));

    // two different calendars in one order, mailed to Los Angeles: 12 + 8 = 20 copies → large box estimate
    const placed = await mom.call('POST', '/api/print-orders', {
      ...base0, zip: '90012', fulfillment: 'ship', address: '200 N Spring St, Los Angeles, CA 90012', notes: 'Merry Christmas',
      items: [{ calendarId: momSide, copies: 12 }, { calendarId: dadSide, copies: 8 }] });
    assert.equal(placed.status, 201);
    assert.equal(placed.body.ship_estimate, 36);
    const ownerMail = logs.find(l => l.includes('New print order #2'));
    assert.match(ownerMail, /12 × Mom's Side/); assert.match(ownerMail, /8 × Dad's Side \(with cover\)/);
    assert.match(ownerMail, /Estimated shipping: \$36 \(final cost confirmed before printing\)/);
    const custMail = logs.find(l => l.includes('We got your calendar order (#2)'));
    assert.ok(custMail && !/miles/.test(custMail), 'the customer\'s email never shows the distance');
    assert.match(custMail, /final shipping cost before anything is printed/);
    // too many for the table → "to be quoted"
    const big = await mom.call('POST', '/api/print-orders', { ...base0, zip: '90012', fulfillment: 'ship', address: '200 N Spring St, LA',
      items: [{ calendarId: momSide, copies: 30 }] });
    assert.equal(big.status, 201); assert.equal(big.body.ship_estimate, null);
    const mine = (await mom.call('GET', '/api/print-orders/mine')).body.orders;
    assert.deepEqual(mine.find(o => o.id === placed.body.id).items, [{ title: "Mom's Side", copies: 12 }, { title: "Dad's Side", copies: 8 }]);

    // ---- owner side
    assert.equal((await mom.call('GET', '/api/owner/orders')).status, 404);
    const { orders } = (await boss.call('GET', '/api/owner/orders')).body;
    const o = orders.find(x => x.id === placed.body.id);
    assert.equal(o.copies, 20); assert.equal(o.items.length, 2); assert.equal(o.ship_estimate, 36); assert.equal(o.zip, '90012');
    const [first, second] = o.items;
    const d1 = (await boss.call('GET', `/api/owner/orders/${o.id}/items/${first.id}/calendar`)).body;
    assert.equal(d1.calendar.title, "Mom's Side"); assert.equal(d1.events.length, 1); assert.equal(d1.include_cover, false);
    assert.ok(!('feed_token' in d1.calendar));
    const d2 = (await boss.call('GET', `/api/owner/orders/${o.id}/items/${second.id}/calendar`)).body;
    assert.equal(d2.calendar.title, "Dad's Side"); assert.equal(d2.include_cover, true);
    assert.equal((await mom.call('GET', `/api/owner/orders/${o.id}/items/${first.id}/calendar`)).status, 404);
    assert.equal((await boss.call('GET', `/api/owner/orders/${o.id}/items/999/calendar`)).status, 404);
    assert.equal((await boss.call('PATCH', `/api/owner/orders/${o.id}`, { status: 'printed', paid: true })).body.order.paid, 1);
    assert.equal((await boss.call('PATCH', `/api/owner/orders/${o.id}`, { status: 'shipped-to-mars' })).status, 400);
    // once it's printed, the customer can't cancel; a new one can be cancelled; nobody can cancel someone else's
    assert.equal((await mom.call('DELETE', `/api/print-orders/${o.id}`)).status, 400);
    assert.equal((await stranger.call('DELETE', `/api/print-orders/${big.body.id}`)).status, 404);
    assert.equal((await mom.call('DELETE', `/api/print-orders/${big.body.id}`)).status, 200);
    assert.equal((await boss.call('GET', '/api/owner/orders')).body.orders.find(x => x.id === big.body.id).status, 'cancelled');

    // deleting an account removes its orders (and their calendar lines)
    await mom.call('DELETE', '/api/auth/account', { password: 'password1' });
    assert.ok(!(await boss.call('GET', '/api/owner/orders')).body.orders.some(x => x.email === 'mom@x.com'));
    assert.equal((await db.get('SELECT COUNT(*) AS n FROM print_order_items WHERE order_id = ?', [o.id])).n, 0);
  } finally {
    console.log = origLog; server.close();
    for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
});
