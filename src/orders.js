// Printed copies, made and delivered by the site's owner (not a print company).
//
// Someone taps "Order a printed copy" on the Print / PDF tab, says how many and whether
// they'll pick it up or want it delivered. The owner gets an email, and the order shows up
// on the Owner page with a button to download that calendar's PDF for printing.
// Payment happens in person (cash, Venmo, Zelle…); the owner ticks "Paid".
//
// OFF for the public until PRINT_ORDERS=on is set in Render → Environment. While it's off,
// only the owner sees the button (so they can try it out). Optional settings:
//   PRINT_PRICE  e.g. "$30 per calendar"   PRINT_AREA  e.g. "Indianapolis area"
//   PRINT_SHIPPING  e.g. "+$8 shipping" (shown next to "Mail it to me")
//   PRINT_HOME_ZIP  the owner's ZIP code. Mail (FedEx/USPS) goes anywhere in the US; pickup and
//   hand delivery are only offered within PRINT_MILES (default 20, roughly a 20–30 minute
//   drive) of it. Kept in Render, not in the code, so the owner's location isn't public."
import { rateLimit } from 'express-rate-limit';
import { createRequire } from 'node:module';
import { sendMail } from './mailer.js';

// The ZIP code list is big, so it's only loaded the first time someone checks a ZIP.
let zipcodes;
const zipLib = () => (zipcodes ||= createRequire(import.meta.url)('zipcodes'));
const homeZip = () => String(process.env.PRINT_HOME_ZIP || '').trim().slice(0, 5);
const maxMiles = () => Number(process.env.PRINT_MILES) || 20;
export const FULFILLMENT = ['ship', 'pickup', 'delivery']; // mail anywhere / pick up / hand delivery
export const LOCAL_ONLY = new Set(['pickup', 'delivery']);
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

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const baseUrl = req => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const ORDER_STATUSES = ['new', 'printed', 'delivered', 'cancelled'];
const STATUS_WORDS = { new: 'Received', printed: 'Printed, ready soon', delivered: 'Delivered', cancelled: 'Cancelled' };

export const isOwnerUser = user => Boolean(user && process.env.OWNER_EMAIL
  && user.email.toLowerCase() === process.env.OWNER_EMAIL.trim().toLowerCase());
export const ordersPublic = () => String(process.env.PRINT_ORDERS || 'off').trim().toLowerCase() === 'on';

/** What the browser needs to know: whether to show the button, and the owner's price/area text. */
export function printOrderConfig(user) {
  const show = ordersPublic() || isOwnerUser(user);
  return show
    ? { printOrders: true, printOrdersPublic: ordersPublic(), printPrice: process.env.PRINT_PRICE || '', printArea: process.env.PRINT_AREA || '',
      printShipping: process.env.PRINT_SHIPPING || '', printZip: !!homeZip() }
    : { printOrders: false, printOrdersPublic: false };
}

const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const orderText = o => [
  `Calendar: ${o.title} (${o.year})`,
  `Copies: ${o.copies}`,
  o.zip ? `ZIP: ${o.zip}${o.miles != null ? ` (about ${o.miles} miles away)` : ''}` : '',
  `Name: ${o.name}`,
  `Phone: ${o.phone || '—'}`,
  `Email: ${o.email}`,
  { ship: `Mail to: ${o.address}`, delivery: `Hand delivery to: ${o.address}`, pickup: 'Pickup' }[o.fulfillment],
  o.notes ? `Notes: ${o.notes}` : '',
].filter(Boolean).join('\n');

/** Customer routes, mounted on the calendars router: /api/calendars/:id/print-orders */
export function orderRoutes(r, db, access) {
  const perDay = rateLimit({ windowMs: 24 * 60 * 60 * 1000, limit: 10, skipFailedRequests: true, keyGenerator: req => `order:${req.user?.id}`,
    standardHeaders: true, legacyHeaders: false, message: { error: 'That\'s a lot of orders for one day. Please get in touch instead.' } });
  const enabledFor = req => { if (!ordersPublic() && !isOwnerUser(req.user)) throw new HttpError(404, 'Not found.'); };

  // Quick check while they fill in the form, so nobody far away fills in everything for nothing.
  const zipChecks = rateLimit({ windowMs: 60 * 60 * 1000, limit: 40, keyGenerator: req => `zip:${req.user?.id}`,
    standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Please try again later.' } });
  r.get('/:id/print-zip', zipChecks, async (req, res) => {
    enabledFor(req);
    await access(req, 'view');
    const c = zipCheck(req.query.zip);
    // Only yes/no for "nearby", never the distance: that would give away where the owner lives.
    res.json({ ok: c.ok, near: !!c.near, reason: c.reason || null, nearText: nearText() });
  });

  r.get('/:id/print-orders', async (req, res) => {
    enabledFor(req);
    const cal = await access(req, 'view');
    const orders = await db.all(`SELECT id, year, copies, fulfillment, status, created_at FROM print_orders
      WHERE calendar_id = ? AND user_id = ? ORDER BY id DESC LIMIT 20`, [cal.id, req.user.id]);
    res.json({ orders });
  });

  r.post('/:id/print-orders', perDay, async (req, res) => {
    enabledFor(req);
    const cal = await access(req, 'view');
    const b = req.body || {};
    const o = {
      year: Number.parseInt(b.year, 10) || cal.year,
      copies: Number.parseInt(b.copies, 10),
      name: clean(b.name, 100),
      phone: clean(b.phone, 40),
      email: clean(b.email, 200) || req.user.email,
      fulfillment: FULFILLMENT.includes(b.fulfillment) ? b.fulfillment : 'ship',
      address: clean(b.address, 300),
      notes: clean(b.notes, 1000),
      include_cover: cal.cover_template ? 1 : 0,
      zip: clean(b.zip, 5),
    };
    if (!(o.copies >= 1 && o.copies <= 20)) throw new HttpError(400, 'Please choose between 1 and 20 copies.');
    if (o.year < 1900 || o.year > 2200) throw new HttpError(400, 'Please choose a year.');
    if (!o.name) throw new HttpError(400, 'Please enter your name.');
    if (!EMAIL_RE.test(o.email)) throw new HttpError(400, 'Please enter a valid email address.');
    if (!o.phone && !b.email) throw new HttpError(400, 'Please enter a phone number so you can be reached about pickup or delivery.');
    if (o.fulfillment !== 'pickup' && o.address.length < 8) throw new HttpError(400, 'Please enter the address to send it to.');
    const area = zipCheck(o.zip);
    if (!area.ok) throw new HttpError(400, area.reason);
    if (LOCAL_ONLY.has(o.fulfillment) && !area.near) {
      throw new HttpError(400, `Pickup and hand delivery are only available ${nearText()}. Please choose "Mail it to me" instead.`);
    }
    o.miles = area.miles ?? null;
    const { lastInsertRowid: id } = await db.run(`INSERT INTO print_orders
      (user_id, calendar_id, year, copies, name, phone, email, fulfillment, address, notes, include_cover, zip, miles)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [req.user.id, cal.id, o.year, o.copies, o.name, o.phone, o.email, o.fulfillment, o.fulfillment === 'pickup' ? '' : o.address, o.notes, o.include_cover, o.zip, o.miles]);
    const details = orderText({ ...o, title: cal.title });
    const customerDetails = orderText({ ...o, miles: null, title: cal.title }); // no distance: it would hint where the owner lives
    const owner = process.env.OWNER_EMAIL?.trim();
    if (owner) {
      sendMail({ to: owner, subject: `New print order #${id}: ${cal.title}`,
        text: `A new printed calendar order came in.\n\n${details}\n\nOpen it on your Owner page: ${baseUrl(req)}/#/owner` })
        .catch(err => console.error('Order email (owner) failed:', err.message));
    }
    sendMail({ to: o.email, subject: `We got your calendar order (#${id})`,
      text: `Thanks for your order! Here's what you asked for:\n\n${customerDetails}\n\n`
        + `You'll be contacted about payment${o.fulfillment === 'ship' ? ' (before it\'s mailed)' : ''} and ${{ ship: 'shipping', delivery: 'delivery', pickup: 'pickup' }[o.fulfillment]}.`
        + `${process.env.PRINT_PRICE ? `\nPrice: ${process.env.PRINT_PRICE}` : ''}${o.fulfillment === 'ship' && process.env.PRINT_SHIPPING ? ` (${process.env.PRINT_SHIPPING})` : ''}\n\n`
        + 'The calendar is printed the way it looks on the website when it\'s printed, so finish any changes soon.' })
      .catch(err => console.error('Order email (customer) failed:', err.message));
    res.status(201).json({ id });
  });

  // The person who ordered can cancel while it's still new.
  r.delete('/:id/print-orders/:orderId', async (req, res) => {
    const cal = await access(req, 'view');
    const order = await db.get('SELECT * FROM print_orders WHERE id = ? AND calendar_id = ? AND user_id = ?', [Number(req.params.orderId), cal.id, req.user.id]);
    if (!order) throw new HttpError(404, 'Order not found.');
    if (order.status !== 'new') throw new HttpError(400, 'That order is already being printed. Please get in touch to change it.');
    await db.run("UPDATE print_orders SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?", [order.id]);
    const owner = process.env.OWNER_EMAIL?.trim();
    if (owner) sendMail({ to: owner, subject: `Print order #${order.id} was cancelled`, text: `${order.name} cancelled order #${order.id}.` }).catch(() => {});
    res.json({ ok: true });
  });
}

/** Owner routes: /api/owner/orders… */
export function ownerOrderRoutes(app, db) {
  const owner = req => { if (!isOwnerUser(req.user)) throw new HttpError(404, 'Not found.'); };

  app.get('/api/owner/orders', async (req, res) => {
    owner(req);
    const orders = await db.all(`SELECT o.*, c.title, c.paper, c.cover_template FROM print_orders o
      LEFT JOIN calendars c ON c.id = o.calendar_id ORDER BY o.id DESC LIMIT 500`);
    res.json({ orders, public: ordersPublic(), homeZipSet: !!homeZip(), miles: maxMiles() });
  });

  app.patch('/api/owner/orders/:id', async (req, res) => {
    owner(req);
    const order = await db.get('SELECT * FROM print_orders WHERE id = ?', [Number(req.params.id)]);
    if (!order) throw new HttpError(404, 'Order not found.');
    const status = req.body.status !== undefined ? String(req.body.status) : order.status;
    if (!ORDER_STATUSES.includes(status)) throw new HttpError(400, 'Unknown status.');
    const paid = req.body.paid !== undefined ? (req.body.paid ? 1 : 0) : order.paid;
    await db.run("UPDATE print_orders SET status = ?, paid = ?, updated_at = datetime('now') WHERE id = ?", [status, paid, order.id]);
    res.json({ order: await db.get('SELECT * FROM print_orders WHERE id = ?', [order.id]) });
  });

  // Everything needed to make the PDF for an order: the calendar as it is now, for the ordered year.
  app.get('/api/owner/orders/:id/calendar', async (req, res) => {
    owner(req);
    const order = await db.get('SELECT * FROM print_orders WHERE id = ?', [Number(req.params.id)]);
    if (!order) throw new HttpError(404, 'Order not found.');
    const cal = await db.get('SELECT * FROM calendars WHERE id = ?', [order.calendar_id]);
    if (!cal) throw new HttpError(404, 'That calendar has been deleted, so it can\'t be printed.');
    const [events, themes, notes] = await Promise.all([
      db.all('SELECT * FROM events WHERE calendar_id = ? ORDER BY month, day, id', [cal.id]),
      db.all('SELECT * FROM month_themes WHERE calendar_id = ? ORDER BY month', [cal.id]),
      db.all('SELECT month, text FROM month_notes WHERE calendar_id = ? AND year = ?', [cal.id, order.year]),
    ]);
    delete cal.feed_token;
    res.json({ calendar: { ...cal, holidays: JSON.parse(cal.holidays) }, year: order.year, events, themes, notes,
      include_cover: !!(order.include_cover && cal.cover_template) });
  });
}

export const statusWords = STATUS_WORDS;
