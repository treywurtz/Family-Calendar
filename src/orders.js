// Printed copies, made and sent by the site's owner (not a print company).
//
// Someone taps "Order a printed copy" on a calendar's Print / PDF tab. One order can hold
// several of their calendars (e.g. one for Mom's side of the family and one for Dad's), each
// with its own number of copies. The owner gets an email, and the order shows up on the Owner
// page with a "Download PDF" button per calendar. Payment happens directly (cash, Venmo,
// Zelle…), and the owner ticks "Paid".
//
// OFF for the public until PRINT_ORDERS=on is set in Render → Environment. While it's off,
// only the owner sees the button (so they can try it out). Optional settings:
//   PRINT_PRICE           e.g. "$30 per calendar"
//   PRINT_AREA            e.g. "Indianapolis area"
//   PRINT_SHIPPING_TABLE  estimated mail cost by total copies, e.g. "1-2:14, 3-8:26, 9-20:36"
//                         (copies:dollars). More copies than the table covers = "we'll quote it".
//                         Always shown as an estimate; the owner confirms the real cost before printing.
//   PRINT_HOME_ZIP        the owner's ZIP code. Mail (FedEx/USPS) goes anywhere in the US; pickup and
//   PRINT_MILES           hand delivery only within PRINT_MILES (default 20, roughly a 20–30 minute
//                         drive). Kept in Render, not in the code, so the owner's location isn't public.
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { createRequire } from 'node:module';
import { sendMail } from './mailer.js';

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const baseUrl = req => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const ORDER_STATUSES = ['new', 'printed', 'delivered', 'cancelled'];
export const FULFILLMENT = ['ship', 'pickup', 'delivery']; // mail anywhere / pick up / hand delivery
const LOCAL_ONLY = new Set(['pickup', 'delivery']);
const HOW = { ship: 'by mail', pickup: 'pickup', delivery: 'hand delivery' };
const MAX_PER_CALENDAR = 50, MAX_CALENDARS = 10, MAX_TOTAL = 100;

export const isOwnerUser = user => Boolean(user && process.env.OWNER_EMAIL
  && user.email.toLowerCase() === process.env.OWNER_EMAIL.trim().toLowerCase());
export const ordersPublic = () => String(process.env.PRINT_ORDERS || 'off').trim().toLowerCase() === 'on';

// ---- where the owner can hand over calendars
let zipcodes; // the ZIP code list is big, so it's only loaded the first time someone checks a ZIP
const zipLib = () => (zipcodes ||= createRequire(import.meta.url)('zipcodes'));
const homeZip = () => String(process.env.PRINT_HOME_ZIP || '').trim().slice(0, 5);
const maxMiles = () => Number(process.env.PRINT_MILES) || 20;
const nearText = () => `within about ${maxMiles()} miles${process.env.PRINT_AREA ? ` (${process.env.PRINT_AREA})` : ''}`;

/** Is this a real US ZIP code, and is it near the owner? `near` decides whether pickup / hand delivery are offered. */
export function zipCheck(zip) {
  zip = String(zip || '').trim().slice(0, 5);
  if (!/^\d{5}$/.test(zip)) return { ok: false, reason: 'Please enter a 5-digit ZIP code.' };
  const lib = zipLib();
  if (!lib.lookup(zip)) return { ok: false, reason: 'We couldn\'t find that ZIP code.' };
  if (!homeZip() || !lib.lookup(homeZip())) return { ok: true, near: true, miles: null }; // not set up: offer everything
  const miles = lib.distance(zip, homeZip());
  return { ok: true, near: miles <= maxMiles(), miles };
}

// ---- estimated shipping, by total number of copies
const DEFAULT_TABLE = '1-2:14, 3-8:26, 9-20:36'; // USPS flat-rate envelope / medium box / large box, roughly
const parseTable = text => String(text).split(',').map(part => {
  const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*:\s*\$?\s*(\d+(?:\.\d+)?)\s*$/.exec(part);
  return m && { min: Number(m[1]), max: Number(m[2] ?? m[1]), price: Number(m[3]) };
}).filter(Boolean).sort((a, b) => a.min - b.min);
export function shippingTable() {
  const rows = parseTable(process.env.PRINT_SHIPPING_TABLE || DEFAULT_TABLE);
  return rows.length ? rows : parseTable(DEFAULT_TABLE); // a typo in the setting falls back to the default
}
/** Estimated mail cost for this many copies, or null = more than the table covers, the owner will quote it. */
export function shippingEstimate(copies) {
  return shippingTable().find(r => copies >= r.min && copies <= r.max)?.price ?? null;
}
const money = n => `$${Number(n).toFixed(Number.isInteger(Number(n)) ? 0 : 2)}`;

/** What the browser needs to know: whether to show the button, and the owner's price/area/shipping settings. */
export function printOrderConfig(user) {
  const show = ordersPublic() || isOwnerUser(user);
  return show
    ? { printOrders: true, printOrdersPublic: ordersPublic(), printPrice: process.env.PRINT_PRICE || '', printArea: process.env.PRINT_AREA || '',
      printShippingTable: shippingTable(), printZip: !!homeZip() }
    : { printOrders: false, printOrdersPublic: false };
}

const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const orderText = (o, items, { forOwner }) => [
  ...items.map(i => `${i.copies} × ${i.title}${i.include_cover ? ' (with cover)' : ''}`),
  `Year: ${o.year}`,
  '',
  `Name: ${o.name}`,
  `Phone: ${o.phone || '—'}`,
  `Email: ${o.email}`,
  `ZIP: ${o.zip}${forOwner && o.miles != null ? ` (about ${o.miles} miles away)` : ''}`, // never tell the customer the distance
  { ship: `Mail to: ${o.address}`, delivery: `Hand delivery to: ${o.address}`, pickup: 'Pickup' }[o.fulfillment],
  o.fulfillment === 'ship' ? `Estimated shipping: ${o.ship_estimate != null ? money(o.ship_estimate) : 'to be quoted'} (final cost confirmed before printing)` : '',
  o.notes ? `Notes: ${o.notes}` : '',
].filter(x => x !== '').join('\n');

async function itemsFor(db, orderIds) {
  if (!orderIds.length) return {};
  const rows = await db.all(`SELECT i.*, c.title AS live_title FROM print_order_items i
    LEFT JOIN calendars c ON c.id = i.calendar_id WHERE i.order_id IN (${orderIds.map(() => '?').join(',')}) ORDER BY i.id`, orderIds);
  const by = {};
  for (const r of rows) (by[r.order_id] ||= []).push({ ...r, title: r.live_title || r.title, deleted: !r.live_title });
  return by;
}

/** Customer routes: /api/print-orders… */
export function orderRouter(db, requireUser) {
  const r = express.Router();
  r.use(requireUser);
  r.use((req, _res, next) => next(ordersPublic() || isOwnerUser(req.user) ? undefined : new HttpError(404, 'Not found.')));

  const perDay = rateLimit({ windowMs: 24 * 60 * 60 * 1000, limit: 10, skipFailedRequests: true, keyGenerator: req => `order:${req.user?.id}`,
    standardHeaders: true, legacyHeaders: false, message: { error: 'That\'s a lot of orders for one day. Please get in touch instead.' } });
  const zipChecks = rateLimit({ windowMs: 60 * 60 * 1000, limit: 40, keyGenerator: req => `zip:${req.user?.id}`,
    standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Please try again later.' } });

  // Quick check while they fill in the form. Only "nearby: yes/no", never the distance,
  // which would give away where the owner lives.
  r.get('/zip', zipChecks, (req, res) => {
    const c = zipCheck(req.query.zip);
    res.json({ ok: c.ok, near: !!c.near, reason: c.reason || null, nearText: nearText() });
  });

  r.get('/mine', async (req, res) => {
    const orders = await db.all(`SELECT id, year, copies, fulfillment, status, ship_estimate, created_at FROM print_orders
      WHERE user_id = ? ORDER BY id DESC LIMIT 20`, [req.user.id]);
    const items = await itemsFor(db, orders.map(o => o.id));
    res.json({ orders: orders.map(o => ({ ...o, items: (items[o.id] || []).map(i => ({ title: i.title, copies: i.copies })) })) });
  });

  r.post('/', perDay, async (req, res) => {
    const b = req.body || {};
    // Which calendars, and how many of each. Only calendars this person owns or has been shared.
    const wanted = (Array.isArray(b.items) ? b.items : []).map(i => ({ id: Number(i.calendarId), copies: Number.parseInt(i.copies, 10) }))
      .filter(i => Number.isInteger(i.id) && i.copies > 0);
    if (!wanted.length) throw new HttpError(400, 'Please choose at least one calendar.');
    if (new Set(wanted.map(i => i.id)).size !== wanted.length) throw new HttpError(400, 'Each calendar can only be listed once. Change its number of copies instead.');
    if (wanted.length > MAX_CALENDARS) throw new HttpError(400, `Please order at most ${MAX_CALENDARS} different calendars at once.`);
    if (wanted.some(i => i.copies > MAX_PER_CALENDAR)) throw new HttpError(400, `Please choose at most ${MAX_PER_CALENDAR} copies of each calendar.`);
    const total = wanted.reduce((n, i) => n + i.copies, 0);
    if (total > MAX_TOTAL) throw new HttpError(400, `For more than ${MAX_TOTAL} calendars, please get in touch instead.`);
    const items = [];
    for (const w of wanted) {
      const cal = await db.get(`SELECT c.id, c.title, c.cover_template FROM calendars c
        LEFT JOIN calendar_members m ON m.calendar_id = c.id AND m.user_id = ?
        WHERE c.id = ? AND (c.user_id = ? OR m.user_id IS NOT NULL)`, [req.user.id, w.id, req.user.id]);
      if (!cal) throw new HttpError(404, 'Calendar not found.');
      items.push({ calendar_id: cal.id, title: cal.title, copies: w.copies, include_cover: cal.cover_template ? 1 : 0 });
    }
    const o = {
      year: Number.parseInt(b.year, 10),
      name: clean(b.name, 100),
      phone: clean(b.phone, 40),
      email: clean(b.email, 200) || req.user.email,
      fulfillment: FULFILLMENT.includes(b.fulfillment) ? b.fulfillment : 'ship',
      address: clean(b.address, 300),
      notes: clean(b.notes, 1000),
      zip: clean(b.zip, 5),
    };
    if (!(o.year >= 1900 && o.year <= 2200)) throw new HttpError(400, 'Please choose a year.');
    if (!o.name) throw new HttpError(400, 'Please enter your name.');
    if (!EMAIL_RE.test(o.email)) throw new HttpError(400, 'Please enter a valid email address.');
    if (o.fulfillment !== 'pickup' && o.address.length < 8) throw new HttpError(400, 'Please enter the address to send it to.');
    const area = zipCheck(o.zip);
    if (!area.ok) throw new HttpError(400, area.reason);
    if (LOCAL_ONLY.has(o.fulfillment) && !area.near) {
      throw new HttpError(400, `Pickup and hand delivery are only available ${nearText()}. Please choose "Mail it to me" instead.`);
    }
    o.miles = area.miles ?? null;
    o.ship_estimate = o.fulfillment === 'ship' ? shippingEstimate(total) : null;
    if (o.fulfillment === 'pickup') o.address = '';

    const id = await db.tx(async t => {
      const { lastInsertRowid } = await t.run(`INSERT INTO print_orders
        (user_id, calendar_id, year, copies, name, phone, email, fulfillment, address, notes, include_cover, zip, miles, ship_estimate)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [req.user.id, items[0].calendar_id, o.year, total, o.name, o.phone, o.email, o.fulfillment, o.address, o.notes,
        items[0].include_cover, o.zip, o.miles, o.ship_estimate]);
      for (const i of items) {
        await t.run('INSERT INTO print_order_items (order_id, calendar_id, title, copies, include_cover) VALUES (?,?,?,?,?)',
          [lastInsertRowid, i.calendar_id, i.title, i.copies, i.include_cover]);
      }
      return Number(lastInsertRowid);
    });

    const owner = process.env.OWNER_EMAIL?.trim();
    if (owner) {
      sendMail({ to: owner, subject: `New print order #${id}: ${total} calendar${total === 1 ? '' : 's'}`,
        text: `A new printed calendar order came in.\n\n${orderText(o, items, { forOwner: true })}\n\nOpen it on your Owner page: ${baseUrl(req)}/#/owner` })
        .catch(err => console.error('Order email (owner) failed:', err.message));
    }
    sendMail({ to: o.email, subject: `We got your calendar order (#${id})`,
      text: `Thanks for your order! Here's what you asked for:\n\n${orderText(o, items, { forOwner: false })}\n\n`
        + `You'll be contacted about payment${o.fulfillment === 'ship' ? ' and the final shipping cost before anything is printed' : ` and ${HOW[o.fulfillment]}`}.`
        + `${process.env.PRINT_PRICE ? `\nPrice: ${process.env.PRINT_PRICE}` : ''}\n\n`
        + 'Each calendar is printed the way it looks on the website when it\'s printed, so finish any changes soon.' })
      .catch(err => console.error('Order email (customer) failed:', err.message));
    res.status(201).json({ id, ship_estimate: o.ship_estimate });
  });

  // The person who ordered can cancel while it's still new.
  r.delete('/:orderId', async (req, res) => {
    const order = await db.get('SELECT * FROM print_orders WHERE id = ? AND user_id = ?', [Number(req.params.orderId), req.user.id]);
    if (!order) throw new HttpError(404, 'Order not found.');
    if (order.status !== 'new') throw new HttpError(400, 'That order is already being printed. Please get in touch to change it.');
    await db.run("UPDATE print_orders SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?", [order.id]);
    const owner = process.env.OWNER_EMAIL?.trim();
    if (owner) sendMail({ to: owner, subject: `Print order #${order.id} was cancelled`, text: `${order.name} cancelled order #${order.id}.` }).catch(() => {});
    res.json({ ok: true });
  });

  return r;
}

/** Owner routes: /api/owner/orders… */
export function ownerOrderRoutes(app, db) {
  const owner = req => { if (!isOwnerUser(req.user)) throw new HttpError(404, 'Not found.'); };

  app.get('/api/owner/orders', async (req, res) => {
    owner(req);
    const orders = await db.all('SELECT * FROM print_orders ORDER BY id DESC LIMIT 500');
    const items = await itemsFor(db, orders.map(o => o.id));
    res.json({ orders: orders.map(o => ({ ...o, items: items[o.id] || [] })), public: ordersPublic(), homeZipSet: !!homeZip(), miles: maxMiles(),
      shippingTable: shippingTable() });
  });

  app.patch('/api/owner/orders/:id', async (req, res) => {
    owner(req);
    const order = await db.get('SELECT * FROM print_orders WHERE id = ?', [Number(req.params.id)]);
    if (!order) throw new HttpError(404, 'Order not found.');
    const status = req.body.status !== undefined ? String(req.body.status) : order.status;
    if (!ORDER_STATUSES.includes(status)) throw new HttpError(400, 'Unknown status.');
    const paid = req.body.paid !== undefined ? (req.body.paid ? 1 : 0) : order.paid;
    await db.run("UPDATE print_orders SET status = ?, paid = ?, updated_at = datetime('now') WHERE id = ?", [status, paid, order.id]);
    const updated = await db.get('SELECT * FROM print_orders WHERE id = ?', [order.id]);
    res.json({ order: { ...updated, items: (await itemsFor(db, [order.id]))[order.id] || [] } });
  });

  // Everything needed to make the PDF for one calendar in an order: the calendar as it is now, for the ordered year.
  app.get('/api/owner/orders/:id/items/:itemId/calendar', async (req, res) => {
    owner(req);
    const order = await db.get('SELECT * FROM print_orders WHERE id = ?', [Number(req.params.id)]);
    const item = order && await db.get('SELECT * FROM print_order_items WHERE id = ? AND order_id = ?', [Number(req.params.itemId), order.id]);
    if (!item) throw new HttpError(404, 'Order not found.');
    const cal = await db.get('SELECT * FROM calendars WHERE id = ?', [item.calendar_id]);
    if (!cal) throw new HttpError(404, 'That calendar has been deleted, so it can\'t be printed.');
    const [events, themes, notes] = await Promise.all([
      db.all('SELECT * FROM events WHERE calendar_id = ? ORDER BY month, day, id', [cal.id]),
      db.all('SELECT * FROM month_themes WHERE calendar_id = ? ORDER BY month', [cal.id]),
      db.all('SELECT month, text FROM month_notes WHERE calendar_id = ? AND year = ?', [cal.id, order.year]),
    ]);
    delete cal.feed_token;
    res.json({ calendar: { ...cal, holidays: JSON.parse(cal.holidays) }, year: order.year, events, themes, notes,
      include_cover: !!(item.include_cover && cal.cover_template) });
  });
}
