// Family Calendar Maker — browser app (no build step; plain ES modules).
import { api } from './api.js';
import { MONTH_NAMES, HOLIDAYS, DEFAULT_HOLIDAYS, eventLabel, daysInMonth, isWedding } from './lib/calendar-core.js';
import { TEMPLATES, templatesForMonth, templateById } from './lib/themes.js';
import { renderMonthPage, renderCoverPage, fitCellText, PAPER, PAGE_MARGIN, esc } from './lib/render.js';

const app = document.getElementById('app');
const nav = document.getElementById('nav');
const $ = (sel, root = app) => root.querySelector(sel);
const $$ = (sel, root = app) => [...root.querySelectorAll(sel)];

let user = null;
let siteConfig = { contactEmail: null, owner: false };
let cal = null; // the open calendar: { calendar, year, events, themes: {month: theme}, notes: {month: text} }

// ------------------------------------------------------------------ helpers
let toastTimer;
function toast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = `show${isError ? ' err' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, isError ? 5000 : 2500);
}
const fail = err => toast(err.message || String(err), true);

function dialog(html, onReady) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.innerHTML = html;
    document.body.appendChild(d);
    const done = val => { d.close(); d.remove(); resolve(val); };
    d.addEventListener('cancel', e => { e.preventDefault(); done(null); });
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-close]');
      if (b) { e.preventDefault(); done(b.dataset.close === 'ok' ? true : null); }
    });
    d.showModal();
    onReady?.(d, done);
  });
}
function confirmBox(text, okLabel = 'OK', danger = false) {
  return dialog(`<p>${text}</p><div class="buttons"><button data-close="cancel">Cancel</button>
    <button data-close="ok" class="${danger ? 'danger solid' : 'primary'}">${esc(okLabel)}</button></div>`);
}

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };

function paperVars(paperKey) {
  const p = PAPER[paperKey] || PAPER.letter;
  return { p, w: p.w - 2 * PAGE_MARGIN, h: p.h - 2 * PAGE_MARGIN };
}

/** A month page on a sheet of "paper", scaled to fit `width` pixels. */
function paperHtml(month, { width, data = cal, paper = data.calendar.paper } = {}) {
  const { p, w, h } = paperVars(paper);
  const zoom = width / (p.w * 96);
  const page = renderMonthPage({
    year: data.year, month, calendar: data.calendar, events: data.events,
    theme: data.themes[month], notes: data.notes[month] || '',
  });
  return `<div class="paper" data-month="${month}" style="--margin:${PAGE_MARGIN}in;--content-w:${w}in;--content-h:${h}in;zoom:${zoom}">${page}</div>`;
}

// The cover uses its own theme once one is picked; until then, January's.
const coverTemplate = (data = cal) => data.calendar.cover_template || data.themes[1]?.template_id || 'classic';

function coverPaperHtml(width, data = cal, templateId = null) {
  const { p, w, h } = paperVars(data.calendar.paper);
  const page = renderCoverPage({ year: data.year, calendar: data.calendar, templateId: templateId || coverTemplate(data) });
  return `<div class="paper" style="--margin:${PAGE_MARGIN}in;--content-w:${w}in;--content-h:${h}in;zoom:${width / (p.w * 96)}">${page}</div>`;
}

async function settle(root) {
  await document.fonts.ready;
  await Promise.all([...root.querySelectorAll('img')].map(img => img.complete ? null
    : new Promise(r => { img.onload = img.onerror = r; })));
  fitCellText(root);
}

// ------------------------------------------------------------------ printing

/** Puts full-size copies of the chosen months into #print-root (used by printing and PDF making). */
function buildPrintPages(months, data = cal, withCover = false) {
  const root = document.getElementById('print-root');
  const { p, w, h } = paperVars(data.calendar.paper);
  document.getElementById('page-size').textContent = `@page { size: ${p.css}; margin: ${PAGE_MARGIN}in; }`;
  root.style.setProperty('--content-w', `${w}in`);
  root.style.setProperty('--content-h', `${h}in`);
  const cover = withCover && data.calendar.cover_template
    ? renderCoverPage({ year: data.year, calendar: data.calendar, templateId: data.calendar.cover_template }) : '';
  root.innerHTML = cover + months.map(m => renderMonthPage({
    year: data.year, month: m, calendar: data.calendar, events: data.events,
    theme: data.themes[m], notes: data.notes[m] || '',
  })).join('');
  fitCellText(root);
  return root;
}

// Phones print from the PDF's Share button, so they get "Download PDF" instead of "Print".
const isPhone = () => matchMedia('(hover: none) and (pointer: coarse)').matches;

let lastPdfUrl = null;
/** Builds the PDF for these months; returns what's needed to open or share it. */
async function createPdf(months, onProgress, withCover = false) {
  const { makePdf } = await import('./pdf.js');
  const cover = withCover ? cal.calendar.cover_template : null;
  const blob = await makePdf({ months, data: cal, paperKey: cal.calendar.paper, cover, onProgress });
  const name = `${cal.calendar.title} ${cal.year}${months.length === 1 ? ` ${MONTH_NAMES[months[0] - 1]}` : ''}`
    .replace(/[^\w .-]+/g, '').replace(/\s+/g, ' ').trim() || 'Family calendar';
  if (lastPdfUrl) URL.revokeObjectURL(lastPdfUrl);
  lastPdfUrl = URL.createObjectURL(blob);
  const file = new File([blob], `${name}.pdf`, { type: 'application/pdf' });
  return { blob, name, file, url: lastPdfUrl, canShare: !!navigator.canShare?.({ files: [file] }), pages: months.length + (cover ? 1 : 0) };
}
/** The "Your PDF is ready" box: Open PDF, plus Share where the device supports it. */
function pdfReadyHtml(pdf) {
  return `<strong>Your PDF is ready</strong> <span class="muted small">(${pdf.pages} page${pdf.pages === 1 ? '' : 's'}, ${(pdf.blob.size / 1048576).toFixed(1)} MB)</span>
    <div class="row" style="margin-top:.6rem"><a class="btn btn-primary" data-pdf-open href="${pdf.url}" download="${esc(pdf.file.name)}" target="_blank" rel="noopener">Open PDF</a>
    ${pdf.canShare ? '<button data-pdf-share>Share, print or save…</button>' : ''}</div>
    ${isPhone() ? '<p class="small muted" style="margin:.6rem 0 0">To print, tap <strong>Share</strong> and then <strong>Print</strong>.</p>' : ''}`;
}
function wirePdfReady(el, pdf) {
  el.querySelector('[data-pdf-share]')?.addEventListener('click', () => navigator.share({ files: [pdf.file], title: pdf.name }).catch(() => {}));
}

// Everything here runs straight away, with no waiting: iPhones only open the print window
// if it's asked for in the same moment as the tap. (Fonts are already loaded by now,
// because the previews on screen use them.)
function printMonths(months, data = cal, withCover = false) {
  if (!months.length && !withCover) return toast('Pick at least one month to print.', true);
  buildPrintPages(months, data, withCover);
  const prevTitle = document.title;
  document.title = `${data.calendar.title} ${data.year}`; // becomes the suggested PDF file name
  window.print();
  document.title = prevTitle;
}

// ------------------------------------------------------------------ router

const routes = [
  [/^\/?$/, () => (user ? go('#/calendars') : viewLanding())],
  [/^\/how-it-works$/, () => viewLanding({ scrollToMore: true })],
  [/^\/login$/, () => viewAuth('login')],
  [/^\/signup$/, () => viewAuth('signup')],
  [/^\/forgot$/, () => viewForgot()],
  [/^\/reset\/([\w-]+)$/, m => viewReset(m[1])],
  [/^\/calendars$/, () => needUser(viewCalendars)],
  [/^\/account$/, () => needUser(viewAccount)],
  [/^\/privacy$/, () => viewPrivacy()],
  [/^\/invite\/([\w-]+)$/, m => viewInvite(m[1])],
  [/^\/owner$/, () => needUser(viewOwner)],
  [/^\/c\/(\d+)(?:\/(\w+))?(?:\/(\d+|cover))?$/, m => needUser(() => viewEditor(Number(m[1]), m[2] || 'events', m[3] === 'cover' ? 0 : Number(m[3]) || null))],
];

function needUser(fn) {
  if (!user) return go('#/login');
  return fn();
}

function renderNav() {
  nav.innerHTML = user
    ? `<a href="#/calendars">Calendars</a>${siteConfig.owner ? '<a href="#/owner">Owner</a>' : ''}<a href="#/account">Account</a>`
    : `<a href="#/login">Log in</a><a href="#/signup" class="btn btn-primary">Sign up free</a>`;
}

async function render() {
  renderNav();
  const path = location.hash.replace(/^#/, '') || '/';
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) {
      try { await fn(m); } catch (err) {
        if (err.status === 401) { user = null; return go('#/login'); }
        app.innerHTML = `<div class="card empty"><h2>Something went wrong</h2><p>${esc(err.message)}</p><a href="#/calendars" class="btn">Back to my calendars</a></div>`;
      }
      return;
    }
  }
  app.innerHTML = '<div class="card empty"><h2>Page not found</h2><a href="#/" class="btn">Go home</a></div>';
}

// ------------------------------------------------------------------ landing & auth

function demoData() {
  const events = [
    [5, 3, 2005, "Maya's", 'Birthday'], [5, 4, 1950, "Grandma's", 'Birthday'], [5, 10, 1998, "Leo's", 'Birthday'],
    [5, 18, 1996, "Nora's", 'Birthday'], [5, 24, 1995, "Mom and Dad's", 'Anniversary'], [4, 29, 2001, "Sam's", 'Birthday'],
    [5, 1, 2019, "Max's", 'Birthday'], [5, 19, 1970, "Aunt Jo's", 'Birthday'],
  ].map(([month, day, year_started, name, event_type]) => ({ month, day, year_started, name, event_type }));
  const year = new Date().getFullYear() + 1;
  return {
    calendar: { week_start: 'sunday', holidays: DEFAULT_HOLIDAYS, paper: 'letter' },
    year, events, themes: { 5: { template_id: 'flower-garden' } }, notes: { 5: 'Plant the garden after Mother\'s Day!' },
  };
}

function viewLanding({ scrollToMore = false } = {}) {
  // Logged-in people (who reach this from the footer's "How it works") get a button back to their calendars instead of sign-up.
  const cta = user
    ? '<a href="#/calendars" class="btn btn-primary big">Go to my calendars</a>'
    : '<a href="#/signup" class="btn btn-primary big">Make your calendar, it\'s free</a>';
  app.innerHTML = `
  <section class="hero">
    <div>
      <h1>Your family's calendar, ready to print every year</h1>
      <p class="lead">Enter everyone's birthdays and anniversaries once. Each new year, the calendar fills itself in, works out how old everyone is turning, and is ready to print for the whole family.</p>
      <ul>
        <li><strong>Ages and anniversaries count up automatically:</strong> "Grandma's 77th Birthday"</li>
        <li><strong>Holidays land on the right day</strong>, including Mother's Day, Easter and Thanksgiving</li>
        <li><strong>A different look for every month</strong>, from snowflakes to pumpkins</li>
        <li><strong>Print it or save it as a PDF</strong>, one month or the whole year</li>
        <li><strong>Already using the Excel calendar?</strong> Upload it and everything comes across.</li>
      </ul>
      <p>${cta}${user ? '' : '\n         <a href="#/login" class="btn big" style="margin-left:.4rem">Log in</a>'}</p>
    </div>
    <div class="hero-art" id="demo"></div>
  </section>
  <section class="landing-more">
    <h2>How it works</h2>
    <ol class="steps">
      <li><strong>Add your family once.</strong> Type in everyone's birthdays and anniversaries, or upload the Excel family calendar.</li>
      <li><strong>Pick a theme for each month.</strong> Snowflakes in January, hearts in February, pumpkins in October, and dozens more.</li>
      <li><strong>Print it or save it as a PDF.</strong> One month or the whole year, with an optional cover page with your family's name.</li>
    </ol>
    <h2>Made for families</h2>
    <div class="feature-grid">
      <div><h3>🧁 A cupcake on every birthday</h3><p>Colorful cupcakes, all different, so birthdays stand out on the wall.</p></div>
      <div><h3>💍 Anniversaries that count up</h3><p>Add the wedding year and it shows "1st Anniversary", "2nd Anniversary"… every year after.</p></div>
      <div><h3>😇 Remember loved ones</h3><p>Keep a grandparent's birthday on the calendar with a small golden halo above their name.</p></div>
      <div><h3>👨‍👩‍👧 Share with family</h3><p>Invite family to see or help update the calendar, so nobody's birthday gets missed.</p></div>
      <div><h3>📱 On your phone too</h3><p>Add everyone's birthdays to your phone's calendar, with the right age each year.</p></div>
      <div><h3>🎁 A gift people use every day</h3><p>Print one for the grandparents. It's the present that gets hung up and looked at all year.</p></div>
    </div>
    <h2>Questions</h2>
    <dl class="faq">
      <dt>Is it really free?</dt><dd>Yes. Making, printing and saving calendars is free, with no ads.</dd>
      <dt>Do I have to type everyone in again next year?</dt><dd>No. Your family is saved, so next year's calendar is ready the moment you switch the year, with every age updated.</dd>
      <dt>Can I print it at home?</dt><dd>Yes. Each month prints on a regular 8.5 × 11 inch page (or A4 / Legal), and you can save it as a PDF to print anywhere.</dd>
      <dt>Does it work on an iPhone?</dt><dd>Yes. Tap <strong>Download PDF</strong>, then use the Share button to print it, save it to Files or send it to family.</dd>
      <dt>Can I make different calendars for different sides of the family?</dt><dd>Yes. Make as many calendars as you like, each with its own people and themes.</dd>
    </dl>
    <p class="landing-cta">${cta}</p>
  </section>`;
  const demo = $('#demo');
  demo.innerHTML = paperHtml(5, { width: demo.clientWidth, data: demoData() });
  settle(demo);
  if (scrollToMore) $('.landing-more')?.scrollIntoView();
}

function viewAuth(mode) {
  const signup = mode === 'signup';
  app.innerHTML = `
  <div class="auth card">
    <h1>${signup ? 'Create your account' : 'Welcome back'}</h1>
    <form id="f" novalidate>
      ${signup ? `<div class="field"><label for="name">Your name</label><input id="name" name="name" autocomplete="name"></div>` : ''}
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="8">
        ${signup ? '<div class="hint">At least 8 characters.</div>' : ''}</div>
      ${signup ? `<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div>` : ''}
      <div class="error" id="err"></div>
      <button class="primary big" style="width:100%">${signup ? 'Create account' : 'Log in'}</button>
      ${signup ? '<p class="small muted" style="margin:.75rem 0 0;text-align:center">By creating an account you agree to the <a href="#/privacy">Privacy Policy</a>.</p>' : ''}
    </form>
    <p class="auth-switch small">${signup
      ? 'Already have an account? <a href="#/login">Log in</a>'
      : 'New here? <a href="#/signup">Create an account</a> · <a href="#/forgot">Forgot password?</a>'}</p>
  </div>`;
  // Sign-up needs a "ticket" from when this page opened (a simple robot check people never see).
  let ticket = null, ticketAt = 0;
  const getTicket = async () => { try { ({ ticket } = await api.get('/api/auth/signup-ticket')); ticketAt = Date.now(); } catch { /* the sign-up will say so */ } };
  if (signup) getTicket();
  $('#f').addEventListener('submit', async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    const btn = e.submitter || $('#f button');
    btn.disabled = true;
    try {
      if (signup) {
        if (!ticket) await getTicket();
        const wait = 3200 - (Date.now() - ticketAt); // someone very quick (or using autofill) just waits a moment
        if (wait > 0) await new Promise(r => setTimeout(r, wait));
        body.ticket = ticket;
        try { ({ user } = await api.post('/api/auth/signup', body)); }
        catch (err) {
          if (!err.data?.retry) throw err;
          await getTicket(); await new Promise(r => setTimeout(r, 3200)); // the site restarted since the page opened
          body.ticket = ticket;
          ({ user } = await api.post('/api/auth/signup', body));
        }
      } else ({ user } = await api.post('/api/auth/login', body));
      await loadConfig();
      const pending = pendingInvite();
      go(pending ? `#/invite/${pending}` : '#/calendars');
    } catch (err) { $('#err').textContent = err.message; btn.disabled = false; }
  });
  $('#email').focus();
}

function viewForgot() {
  app.innerHTML = `<div class="auth card"><h1>Reset your password</h1>
    <p class="muted">Enter your email and we'll send you a link to choose a new password.</p>
    <form id="f"><div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required></div>
    <div class="error" id="err"></div><button class="primary" style="width:100%">Send reset link</button></form>
    <p class="auth-switch small"><a href="#/login">Back to log in</a></p></div>`;
  $('#f').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api.post('/api/auth/forgot', { email: $('#email').value });
      $('#f').innerHTML = '<p>If that email has an account, a reset link is on its way. It works for one hour.</p>';
    } catch (err) { $('#err').textContent = err.message; }
  });
}

function viewReset(token) {
  app.innerHTML = `<div class="auth card"><h1>Choose a new password</h1>
    <form id="f"><div class="field"><label for="password">New password</label><input id="password" type="password" autocomplete="new-password" minlength="8" required>
    <div class="hint">At least 8 characters.</div></div><div class="error" id="err"></div>
    <button class="primary" style="width:100%">Save password</button></form></div>`;
  $('#f').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api.post('/api/auth/reset', { token, password: $('#password').value });
      ({ user } = await api.get('/api/auth/me'));
      toast('Password updated.');
      go('#/calendars');
    } catch (err) { $('#err').textContent = err.message; }
  });
}

// ------------------------------------------------------------------ calendar list

// ------------------------------------------------------------------ printed copies (owner prints & delivers)

async function drawOrderCard(box, open = false) {
  const id = cal.calendar.id;
  let mine = [], myCals = [];
  try { ({ orders: mine } = await api.get('/api/print-orders/mine')); } catch { /* fine: just no list */ }
  if (open) { try { ({ calendars: myCals } = await api.get('/api/calendars')); } catch { myCals = [cal.calendar]; } }
  const words = { new: 'Received', printed: 'Printed, ready soon', delivered: 'Delivered', cancelled: 'Cancelled' };
  const day = s => new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const money = n => `$${Number(n).toFixed(Number.isInteger(Number(n)) ? 0 : 2)}`;
  const table = siteConfig.printShippingTable || [];
  const estimate = copies => table.find(r => copies >= r.min && copies <= r.max)?.price ?? null;
  const testNote = siteConfig.printOrdersPublic ? '' : `<p class="owner-only-note small"><strong>Only you can see this.</strong>
    It stays hidden from everyone else until <strong>PRINT_ORDERS</strong> is set to <strong>on</strong> in Render → Environment.</p>`;
  const calOptions = selected => myCals.map(c => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.title)}${c.role && c.role !== 'owner' ? ' (shared)' : ''}</option>`).join('');
  const itemRow = (calId, copies = 1) => `<div class="order-item-row">
      <select class="oi-cal" aria-label="Calendar">${calOptions(calId)}</select>
      <input class="oi-copies" type="number" min="1" max="50" value="${copies}" aria-label="Copies"> <span class="small muted">copies</span>
      <button type="button" class="link danger oi-remove" aria-label="Remove this calendar">Remove</button></div>`;
  box.innerHTML = `
    <div class="order-head"><div><h2>Order printed copies</h2>
      <p class="muted small">Get your calendars printed for you, without printing them yourself. You can order several different
        calendars at once (say, one for each side of the family).
        ${siteConfig.printPrice ? `<strong>${esc(siteConfig.printPrice)}.</strong>` : ''}
        Mailed anywhere in the US, or pick up / hand delivery nearby${siteConfig.printArea ? ` (${esc(siteConfig.printArea)})` : ''}.
        You'll be contacted about payment.</p></div>
      ${open ? '' : '<button class="primary" id="oopen">Order printed copies</button>'}</div>
    ${testNote}
    ${open ? `<form id="of" class="order-form" novalidate>
      <div class="field"><span class="label">Which calendars, and how many of each?</span>
        <div id="oitems">${itemRow(id)}</div>
        ${myCals.length > 1 ? '<button type="button" class="link" id="oadd">+ Add another calendar</button>' : ''}
        <div class="hint">Each calendar is printed for <strong>${cal.year}</strong>${cal.calendar.cover_template ? '' : ''}, with its cover page if it has one.</div></div>
      <div class="field zip-field"><label for="ozip">Your ZIP code</label>
        <div class="row" style="align-items:center;gap:.6rem"><input id="ozip" inputmode="numeric" autocomplete="postal-code" maxlength="5" style="max-width:9rem" required>
        <span class="small" id="ozipmsg"></span></div>
        <div class="hint">So we know whether pickup and hand delivery are possible for you.</div></div>
      <div class="row">
        <div class="field" style="flex:2 1 200px"><label for="oname">Your name</label><input id="oname" autocomplete="name" value="${esc(user?.name || '')}" required></div>
        <div class="field" style="flex:1 1 140px"><label for="ophone">Phone</label><input id="ophone" type="tel" autocomplete="tel" placeholder="So we can reach you"></div>
      </div>
      <div class="field"><label for="oemail">Email</label><input id="oemail" type="email" autocomplete="email" value="${esc(user?.email || '')}"></div>
      <fieldset class="radios"><legend>How do you want to get them?</legend>
        <label class="check"><input type="radio" name="ofull" value="ship" checked> <span>Mail them to me</span></label>
        <label class="check local-opt"><input type="radio" name="ofull" value="pickup" disabled> <span>I'll pick them up</span></label>
        <label class="check local-opt"><input type="radio" name="ofull" value="delivery" disabled> <span>Hand-deliver them</span></label></fieldset>
      <p class="hint" id="olocalnote">Pickup and hand delivery open up if your ZIP code is nearby.</p>
      <div class="field" id="oaddrbox"><label for="oaddr">Address to send them to</label><textarea id="oaddr" rows="3" autocomplete="street-address" placeholder="Street, city, state and ZIP"></textarea></div>
      <div class="order-summary" id="osummary"></div>
      <div class="field"><label for="onotes">Anything else? <span class="muted small">(optional)</span></label><textarea id="onotes" rows="2" placeholder="Best times, questions…"></textarea></div>
      <p class="small muted">Each calendar is printed the way it looks here when it's printed, so finish any changes first.
        By ordering, you're letting the person who runs this site see these calendars to print them.</p>
      <div class="error" id="oerr"></div>
      <div class="row"><button class="primary" id="osend">Send my order</button><button type="button" id="ocancelform">Never mind</button></div>
    </form>` : ''}
    ${mine.length ? `<h3 class="small muted" style="margin-top:1rem">Your orders</h3><ul class="order-mine">${mine.map(o => `<li>
      <span>${day(o.created_at)} · ${o.year} · ${o.items.map(i => `${i.copies} × ${esc(i.title)}`).join(', ')} · ${{ ship: 'by mail', delivery: 'hand delivery', pickup: 'pickup' }[o.fulfillment] || o.fulfillment}</span>
      <span class="badge st-${o.status}">${words[o.status] || o.status}</span>
      ${o.status === 'new' ? `<button class="link danger" data-ocancel="${o.id}">Cancel</button>` : ''}</li>`).join('')}</ul>` : ''}`;

  $('#oopen', box)?.addEventListener('click', () => drawOrderCard(box, true).then(() => $('.oi-copies', box)?.focus()));
  $('#ocancelform', box)?.addEventListener('click', () => drawOrderCard(box));
  if (!open) { wireCancel(); return; }

  const items = () => [...box.querySelectorAll('.order-item-row')].map(r => ({ calendarId: Number(r.querySelector('.oi-cal').value), copies: Number(r.querySelector('.oi-copies').value) || 0 }));
  const how = () => box.querySelector('[name="ofull"]:checked').value;
  // The running total, and (for mail) the shipping estimate, always labelled as an estimate.
  const summary = () => {
    const list = items(), total = list.reduce((n, i) => n + i.copies, 0);
    box.querySelectorAll('.oi-remove').forEach(b => { b.hidden = list.length < 2; });
    const dup = new Set(list.map(i => i.calendarId)).size !== list.length;
    let ship = '';
    if (how() === 'ship' && total > 0) {
      const est = estimate(total);
      ship = est != null
        ? ` · Estimated shipping: <strong>about ${money(est)}</strong> <span class="muted">(the final shipping cost is confirmed with you before anything is printed)</span>`
        : ' · Shipping: <strong>we\'ll quote it</strong> for an order this size, before anything is printed';
    }
    $('#osummary', box).innerHTML = total
      ? `<strong>${total}</strong> calendar${total === 1 ? '' : 's'} in all${ship}${dup ? '<div class="error small">The same calendar is listed twice. Change its number of copies instead.</div>' : ''}`
      : '';
  };
  const syncAddr = () => { $('#oaddrbox', box).hidden = how() === 'pickup'; summary(); };
  box.querySelectorAll('[name="ofull"]').forEach(rb => rb.onchange = syncAddr);
  $('#oadd', box)?.addEventListener('click', () => {
    const used = new Set(items().map(i => i.calendarId));
    const next = myCals.find(c => !used.has(c.id)) || myCals[0];
    $('#oitems', box).insertAdjacentHTML('beforeend', itemRow(next.id));
    summary();
  });
  $('#oitems', box).addEventListener('input', summary);
  $('#oitems', box).addEventListener('change', summary);
  $('#oitems', box).addEventListener('click', e => {
    if (!e.target.closest('.oi-remove')) return;
    e.target.closest('.order-item-row').remove();
    summary();
  });
  // Pickup and hand delivery only for ZIP codes near the owner; mail works everywhere.
  const setNear = (near, text) => {
    box.querySelectorAll('.local-opt input').forEach(rb => { rb.disabled = !near; });
    box.querySelectorAll('.local-opt').forEach(l => l.classList.toggle('unavailable', !near));
    if (!near && how() !== 'ship') box.querySelector('[name="ofull"][value="ship"]').checked = true;
    $('#olocalnote', box).textContent = near ? 'You\'re nearby, so pickup and hand delivery are available too.' : `Pickup and hand delivery are only available ${text}, but we can mail them to you.`;
    syncAddr();
  };
  const zipInput = $('#ozip', box);
  let lastZip = '';
  zipInput.addEventListener('input', async () => {
    const zip = zipInput.value.replace(/\D/g, '').slice(0, 5);
    zipInput.value = zip;
    const msg = $('#ozipmsg', box);
    if (zip.length < 5) { msg.textContent = ''; msg.className = 'small'; lastZip = ''; return; }
    if (zip === lastZip) return;
    lastZip = zip;
    try {
      const res = await api.get(`/api/print-orders/zip?zip=${zip}`);
      msg.textContent = res.ok ? '✓' : res.reason;
      msg.className = `small ${res.ok ? 'ok' : 'error'}`;
      if (res.ok) setNear(res.near, res.nearText);
    } catch (err) { msg.textContent = err.message; msg.className = 'small error'; }
  });
  summary();

  $('#of', box).addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#osend', box); btn.disabled = true;
    try {
      const res = await api.post('/api/print-orders', {
        items: items(), year: cal.year, name: $('#oname', box).value, phone: $('#ophone', box).value,
        email: $('#oemail', box).value, fulfillment: how(), address: $('#oaddr', box).value,
        notes: $('#onotes', box).value, zip: zipInput.value,
      });
      toast('Order sent! Check your email for a copy.');
      drawOrderCard(box);
    } catch (err) { $('#oerr', box).textContent = err.message; btn.disabled = false; }
  });

  function wireCancel() {
    box.onclick = async e => {
      const c = e.target.closest('[data-ocancel]');
      if (!c) return;
      if (!await confirmBox('Cancel this order?', 'Cancel order', true)) return;
      try { await api.del(`/api/print-orders/${c.dataset.ocancel}`); toast('Order cancelled.'); drawOrderCard(box); }
      catch (err) { fail(err); }
    };
  }
  wireCancel();
}

// The Owner page's list of print orders, with a "Download PDF" button for each calendar in an order.
async function drawOwnerOrders() {
  const box = $('#orders');
  if (!box) return;
  let data;
  try { data = await api.get('/api/owner/orders'); } catch (err) { box.innerHTML = `<h2>Print orders</h2><p class="error">${esc(err.message)}</p>`; return; }
  let show = 'open';
  const when = s => new Date(s.replace(' ', 'T') + 'Z').toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const money = n => `$${Number(n).toFixed(Number.isInteger(Number(n)) ? 0 : 2)}`;
  const isOpen = o => o.status === 'new' || o.status === 'printed' || (o.status === 'delivered' && !o.paid);
  const tableText = (data.shippingTable || []).map(r => `${r.min === r.max ? r.min : `${r.min}–${r.max}`} → ${money(r.price)}`).join(', ');
  const draw = () => {
    const list = data.orders.filter(o => show === 'all' || isOpen(o));
    const copies = list.filter(o => o.status === 'new').reduce((n, o) => n + o.copies, 0);
    box.innerHTML = `<h2>Print orders</h2>
      <p class="small muted">${data.public
        ? 'Ordering is <strong>on</strong> for everyone. To hide it again, set <strong>PRINT_ORDERS</strong> to <strong>off</strong> in Render → Environment.'
        : 'Ordering is <strong>off</strong>: only you can see the order button (on any calendar\'s Print / PDF tab), so you can try it out. To open it to everyone, set <strong>PRINT_ORDERS</strong> to <strong>on</strong> in Render → Environment. You can also set <strong>PRINT_PRICE</strong> (e.g. "$30 per calendar") and <strong>PRINT_AREA</strong> (e.g. "Indianapolis area").'}
        ${data.homeZipSet
          ? ` Mail is offered everywhere; pickup and hand delivery only within about <strong>${data.miles} miles</strong> of your ZIP code (change with <strong>PRINT_MILES</strong>).`
          : ' <strong>Set PRINT_HOME_ZIP</strong> to your ZIP code so pickup and hand delivery are only offered nearby (about 20 miles; change with <strong>PRINT_MILES</strong>). Until then, they\'re offered to everyone.'}
        Estimated shipping by number of copies: ${tableText} (change with <strong>PRINT_SHIPPING_TABLE</strong>, e.g. <code>1-2:14, 3-8:26, 9-20:36</code>). Customers are told it's an estimate and that you'll confirm the final cost before printing.</p>
      <div class="toolbar acct-tools"><div class="seg" role="group" aria-label="Show">
        <button data-oshow="open" class="${show === 'open' ? 'active' : ''}">To do</button>
        <button data-oshow="all" class="${show === 'all' ? 'active' : ''}">All</button></div>
        ${copies ? `<span class="small"><strong>${copies}</strong> cop${copies === 1 ? 'y' : 'ies'} waiting to be printed</span>` : ''}</div>
      ${list.length ? `<div class="order-list">${list.map(o => `<div class="order-item st-${o.status}">
        <div class="order-main">
          <div><strong>#${o.id} · ${esc(o.name)}</strong> <span class="muted small">${when(o.created_at)}</span></div>
          <div class="small">${o.year} · <strong>${o.copies}</strong> calendar${o.copies === 1 ? '' : 's'} in all</div>
          <ul class="order-items">${o.items.map(i => `<li>
            <span><strong>${i.copies} ×</strong> ${esc(i.title)}${i.include_cover ? ' <span class="muted small">with cover</span>' : ''}${i.deleted ? ' <span class="error small">(calendar deleted)</span>' : ''}</span>
            ${i.deleted ? '' : `<button class="small-btn" data-opdf="${o.id}:${i.id}">Download PDF</button>`}
            <span class="small" data-oprog="${o.id}:${i.id}"></span></li>`).join('')}</ul>
          <div class="small">${{ ship: `📦 Mail to: ${esc(o.address)}`, delivery: `🚗 Hand-deliver to: ${esc(o.address)}`, pickup: '🏠 Pickup' }[o.fulfillment] || esc(o.fulfillment)}${o.zip ? ` · ZIP ${esc(o.zip)}${o.miles != null ? ` (about ${o.miles} mi)` : ''}` : ''}</div>
          ${o.fulfillment === 'ship' ? `<div class="small">Shipping estimate shown: <strong>${o.ship_estimate != null ? money(o.ship_estimate) : 'none (too many for the table, quote it)'}</strong> · confirm the real cost before printing</div>` : ''}
          <div class="small">${o.phone ? `<a href="tel:${esc(o.phone)}">${esc(o.phone)}</a> · ` : ''}<a href="mailto:${esc(o.email)}">${esc(o.email)}</a></div>
          ${o.notes ? `<div class="small order-notes">“${esc(o.notes)}”</div>` : ''}
        </div>
        <div class="order-side">
          <select data-ostatus="${o.id}" aria-label="Status of order ${o.id}">${['new', 'printed', 'delivered', 'cancelled'].map(s =>
            `<option value="${s}" ${s === o.status ? 'selected' : ''}>${{ new: 'New', printed: 'Printed', delivered: o.fulfillment === 'pickup' ? 'Picked up' : 'Delivered', cancelled: 'Cancelled' }[s]}</option>`).join('')}</select>
          <label class="check"><input type="checkbox" data-opaid="${o.id}" ${o.paid ? 'checked' : ''}> <span>Paid</span></label>
        </div></div>`).join('')}</div>`
        : `<p class="muted">${show === 'open' ? 'Nothing to do right now.' : 'No orders yet.'}</p>`}`;
  };
  const update = async (oid, change) => {
    try {
      const { order } = await api.patch(`/api/owner/orders/${oid}`, change);
      const i = data.orders.findIndex(o => o.id === order.id);
      data.orders[i] = order;
      draw();
    } catch (err) { fail(err); draw(); }
  };
  box.onchange = e => {
    if (e.target.dataset.ostatus) update(e.target.dataset.ostatus, { status: e.target.value });
    if (e.target.dataset.opaid) update(e.target.dataset.opaid, { paid: e.target.checked });
  };
  box.onclick = async e => {
    const sb = e.target.closest('[data-oshow]');
    if (sb) { show = sb.dataset.oshow; draw(); return; }
    const pb = e.target.closest('[data-opdf]');
    if (!pb) return;
    const [oid, itemId] = pb.dataset.opdf.split(':').map(Number), prog = $(`[data-oprog="${oid}:${itemId}"]`, box);
    pb.disabled = true;
    try {
      const d = await api.get(`/api/owner/orders/${oid}/items/${itemId}/calendar`);
      const themes = {}; for (const t of d.themes) themes[t.month] = t;
      const notes = {}; for (const n of d.notes) notes[n.month] = n.text;
      const orderData = { calendar: d.calendar, year: d.year, events: d.events, themes, notes };
      const { makePdf } = await import('./pdf.js');
      const blob = await makePdf({ months: Array.from({ length: 12 }, (_, i) => i + 1), data: orderData, paperKey: d.calendar.paper,
        cover: d.include_cover ? d.calendar.cover_template : null, onProgress: (n, t) => { prog.textContent = `Page ${n} of ${t}…`; } });
      const name = `Order ${oid} - ${d.calendar.title} ${d.year}`.replace(/[^\w .-]+/g, '').replace(/\s+/g, ' ').trim();
      const url = URL.createObjectURL(blob);
      prog.innerHTML = `<a class="btn small-btn" href="${url}" download="${esc(name)}.pdf" target="_blank" rel="noopener">Open PDF</a>`;
    } catch (err) { prog.textContent = ''; fail(err); }
    pb.disabled = false;
  };
  draw();
}

// ------------------------------------------------------------------ sharing the website itself

// When the site is pinned to an iPhone's Home Screen there's no Safari Share button,
// so the site offers its own. Falls back to copying the link.
async function shareSite() {
  const url = location.origin + '/';
  const text = 'Make a printable family calendar with everyone\'s birthdays and anniversaries. It\'s free.';
  if (navigator.share) {
    try { await navigator.share({ title: 'Family Calendar Maker', text, url }); } catch { /* they closed it */ }
    return;
  }
  try { await navigator.clipboard.writeText(url); toast('Link copied. Paste it in a text or email.'); }
  catch { prompt('Copy this link:', url); }
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-share-site]')) { e.preventDefault(); shareSite(); }
});

async function viewCalendars() {
  const { calendars } = await api.get('/api/calendars');
  app.innerHTML = `
  <div class="page-head"><h1>My calendars</h1><button class="primary" id="new">+ New calendar</button></div>
  ${calendars.length ? `<div class="cal-cards">${calendars.map(c => `
    <div class="card cal-card">
      <h3>${esc(c.title)}</h3>
      ${c.role === 'owner' ? '' : `<div class="shared-note">Shared by ${esc(c.owner_name || c.owner_email)} · you ${c.role === 'editor' ? 'can edit' : 'can view'}</div>`}
      <div class="muted small">${c.year} · ${c.event_count} event${c.event_count === 1 ? '' : 's'} · weeks start ${c.week_start === 'monday' ? 'Monday' : 'Sunday'}</div>
      <div class="actions">
        <a class="btn btn-primary" href="#/c/${c.id}/events">Open</a>
        <a class="btn" href="#/c/${c.id}/print">Print</a>
        <button data-copy="${c.id}">Duplicate</button>
      </div>
    </div>`).join('')}</div>`
    : `<div class="card empty"><h2>Let's make your first calendar</h2>
       <p class="muted">You'll add birthdays, anniversaries and other dates once, and they'll be there every year.</p>
       <button class="primary big" id="new2">Create a calendar</button></div>`}
  <div class="share-site"><button class="link" data-share-site>Share this website with a friend</button></div>`;
  $('#new').onclick = newCalendarDialog;
  $('#new2')?.addEventListener('click', newCalendarDialog);
  $$('[data-copy]').forEach(b => b.onclick = async () => {
    try { const { id } = await api.post(`/api/calendars/${b.dataset.copy}/copy`); toast('Calendar copied.'); go(`#/c/${id}/settings`); }
    catch (err) { fail(err); }
  });
}

function newCalendarDialog() {
  const nextYear = new Date().getMonth() >= 9 ? new Date().getFullYear() + 1 : new Date().getFullYear();
  dialog(`<h2>New calendar</h2>
    <form id="nf">
      <div class="field"><label for="nt">Calendar name</label><input id="nt" value="${esc(user.name ? `${user.name}'s Family Calendar` : 'Family Calendar')}" required></div>
      <div class="row">
        <div class="field"><label for="ny">Year</label><input id="ny" type="number" min="1900" max="2200" value="${nextYear}"></div>
        <div class="field"><label for="nw">Weeks start on</label><select id="nw"><option value="sunday">Sunday</option><option value="monday">Monday</option></select></div>
      </div>
      <div class="field" style="margin-top:1rem"><label for="nfile">Already have the Excel calendar? (optional)</label>
        <input id="nfile" type="file" accept=".xlsx,.xlsm,.csv"><div class="hint">Upload it and all your events come across. You can also do this later.</div></div>
      <div class="error" id="nerr"></div>
      <div class="buttons"><button type="button" data-close="cancel">Cancel</button><button class="primary">Create calendar</button></div>
    </form>`, (d, done) => {
    d.querySelector('#nf').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.submitter; btn.disabled = true;
      try {
        const { id } = await api.post('/api/calendars', {
          title: d.querySelector('#nt').value, year: d.querySelector('#ny').value, week_start: d.querySelector('#nw').value,
        });
        const file = d.querySelector('#nfile').files[0];
        if (file) {
          const fd = new FormData(); fd.append('file', file); fd.append('use_settings', 'true');
          const r = await api.upload(`/api/calendars/${id}/import`, fd);
          toast(`Imported ${r.added} events${r.holidays ? ` and ${r.holidays} holidays` : ''}.`);
        }
        done(true);
        go(`#/c/${id}/events`);
      } catch (err) { d.querySelector('#nerr').textContent = err.message; btn.disabled = false; }
    });
  });
}

// ------------------------------------------------------------------ editor shell

async function loadCalendar(id, year) {
  const data = await api.get(`/api/calendars/${id}${year ? `?year=${year}` : ''}`);
  const themes = {};
  for (const t of data.themes) themes[t.month] = t;
  const notes = {};
  for (const n of data.notes) notes[n.month] = n.text;
  cal = { calendar: data.calendar, year: data.year, events: data.events, themes, notes, role: data.role, owner: data.owner };
}

const TABS = [['events', 'Events'], ['holidays', 'Holidays'], ['themes', 'Months & themes'], ['print', 'Print / PDF'], ['settings', 'Settings']];

const canEdit = () => cal.role === 'owner' || cal.role === 'editor';
const isOwner = () => cal.role === 'owner';
const sharedBy = () => (cal.owner ? esc(cal.owner.name || cal.owner.email) : '');

async function viewEditor(id, tab, month) {
  if (!cal || cal.calendar.id !== id) await loadCalendar(id);
  if (!TABS.some(([k]) => k === tab)) tab = 'events';
  app.innerHTML = `
  <div class="editor-head">
    <div><a href="#/calendars" class="small">‹ My calendars</a>
      <div class="title-row"><h1>${esc(cal.calendar.title)}</h1>${canEdit() ? '<button class="link" id="rename" aria-label="Rename this calendar">✎ Rename</button>' : ''}</div>
      ${isOwner() ? '' : `<div class="shared-note">Shared with you by ${sharedBy()} · you ${cal.role === 'editor' ? 'can edit' : 'can view'}</div>`}</div>
    <div class="year-picker" title="Ages, anniversaries and holidays update for the year you choose">
      <button id="yprev" aria-label="Previous year">‹</button><strong id="ylabel">${cal.year}</strong><button id="ynext" aria-label="Next year">›</button>
    </div>
  </div>
  <nav class="tabs">${TABS.map(([k, label]) => `<a href="#/c/${id}/${k}" class="${k === tab ? 'active' : ''}">${label}</a>`).join('')}</nav>
  <div id="tab"></div>`;
  const changeYear = async delta => {
    try {
      const year = cal.year + delta;
      // Viewers just look at another year; for everyone else the calendar remembers it.
      if (canEdit()) await api.patch(`/api/calendars/${id}`, { year });
      await loadCalendar(id, year);
      render();
    } catch (err) { fail(err); }
  };
  $('#yprev').onclick = () => changeYear(-1);
  $('#ynext').onclick = () => changeYear(1);
  if (canEdit()) $('#rename').onclick = () => dialog(`<h2>Rename calendar</h2>
    <form id="rf"><div class="field"><label for="rt">Calendar name</label><input id="rt" maxlength="100" value="${esc(cal.calendar.title)}" required></div>
    <div class="error" id="rerr"></div>
    <div class="buttons"><button type="button" data-close="cancel">Cancel</button><button class="primary">Save</button></div></form>`, (d, done) => {
    const input = d.querySelector('#rt');
    input.select();
    d.querySelector('#rf').addEventListener('submit', async e => {
      e.preventDefault();
      if (!input.value.trim()) { d.querySelector('#rerr').textContent = 'Please enter a name.'; return; }
      try {
        cal.calendar = (await api.patch(`/api/calendars/${id}`, { title: input.value })).calendar;
        done(true); toast('Renamed.'); render();
      } catch (err) { d.querySelector('#rerr').textContent = err.message; }
    });
  });
  const views = { events: tabEvents, holidays: tabHolidays, themes: tabThemes, print: tabPrint, settings: tabSettings };
  $('#tab').classList.toggle('view-only', !canEdit());
  await views[tab]($('#tab'), month);
}

// ------------------------------------------------------------------ events tab

const EVENT_TYPES = ['Birthday', 'Wedding', 'Anniversary', 'Graduation', 'Retirement', 'Memorial', 'Adoption Day', 'Gotcha Day'];
const CUSTOM = '__custom';

function tabEvents(root) {
  const id = cal.calendar.id;
  let editing = null;
  let filter = '';
  let monthFilter = 0; // 0 = all months

  root.innerHTML = `
  <div class="split">
    <div class="card sticky edit-only">
      <h2 id="ftitle">Add an event</h2>
      <form id="ef" autocomplete="off">
        <div class="row">
          <div class="field"><label for="em">Month</label><select id="em">${MONTH_NAMES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select></div>
          <div class="field" style="flex:0 0 90px"><label for="ed">Day</label><select id="ed"></select></div>
        </div>
        <div class="field" style="margin-top:1rem"><label for="en">Name</label><input id="en" placeholder="John's" required>
          <div class="hint">Add the <strong>'s</strong> yourself, e.g. <em>John's</em> or <em>Mom and Dad's</em>.</div></div>
        <div class="field"><label for="etsel">Event</label>
          <select id="etsel">${EVENT_TYPES.map(t => `<option value="${t}">${t}</option>`).join('')}
            <option value="">None (holiday or reminder)</option><option value="${CUSTOM}">Custom…</option></select>
          <input id="et" maxlength="80" placeholder="Type your own, e.g. Baptism" style="margin-top:.4rem" hidden>
          <div class="hint" id="ethint"></div></div>
        <div class="field"><label for="ey" id="eylabel">Year it started</label><input id="ey" type="number" min="1900" max="2200" placeholder="e.g. 2003">
          <div class="hint" id="eyhint">Birth year or wedding year. Used to show "21st Birthday". Leave blank to show no number.</div></div>
        <label class="check"><input type="checkbox" id="eh"> <span>Don't show the number (hide the age)</span></label>
        <label class="check" style="margin-top:.4rem"><input type="checkbox" id="emem"> <span>In loving memory (adds a little <span class="halo" aria-hidden="true"></span>halo)</span></label>
        <label class="check" style="margin-top:.4rem"><input type="checkbox" id="eo"> <span>Only this year (a one-time event in ${cal.year})</span></label>
        <div id="eothers" class="also-add" hidden></div>
        <p class="small" style="margin:1rem 0 0">Shows as: <strong id="eprev">—</strong></p>
        <div class="error" id="eerr"></div>
        <div class="row"><button class="primary" id="esave">Add event</button><button type="button" id="ecancel" hidden>Cancel</button></div>
      </form>
    </div>
    <div>
      <div class="toolbar">
        <input type="search" id="esearch" placeholder="Search names…" aria-label="Search events">
        <span class="muted small" id="ecount"></span>
        <span style="flex:1"></span>
        <label class="btn edit-only" style="margin:0">Import… <input type="file" id="eimport" accept=".xlsx,.xlsm,.csv" hidden></label>
        <a class="btn" href="/api/calendars/${id}/export.csv">Export CSV</a>
        <a class="btn" href="#/c/${id}/settings" title="Put these birthdays in your phone's calendar app">Add to phone calendar</a>
      </div>
      <div class="cal-switches" ${canEdit() ? '' : 'hidden'}>
        <label class="check hide-all"><input type="checkbox" id="ehideall" ${cal.calendar.hide_numbers ? 'checked' : ''}>
          <span><strong>Hide all ages</strong> <span class="muted small">(no numbers on any birthday or anniversary)</span></span></label>
        <label class="check hide-all"><input type="checkbox" id="ecupcakes" ${cal.calendar.cupcakes !== 0 ? 'checked' : ''}>
          <span><strong>Cupcakes on birthdays</strong> <span class="muted small">(a colorful cupcake in each birthday's box)</span></span></label>
        <label class="check hide-all"><input type="checkbox" id="erings" ${cal.calendar.rings !== 0 ? 'checked' : ''}>
          <span><strong>Rings on anniversaries</strong> <span class="muted small">(wedding rings in each anniversary's box)</span></span></label>
        <label class="check hide-all"><input type="checkbox" id="eholicons" ${cal.calendar.holiday_icons !== 0 ? 'checked' : ''}>
          <span><strong>Pictures on holidays</strong> <span class="muted small">(a clover on St. Patrick's Day, fireworks on the Fourth…)</span></span></label>
      </div>
      <div class="month-strip with-all" id="emonths" role="group" aria-label="Show one month"></div>
      <div id="elist"></div>
    </div>
  </div>`;

  const f = {
    m: $('#em', root), d: $('#ed', root), mem: $('#emem', root), n: $('#en', root), sel: $('#etsel', root), t: $('#et', root), y: $('#ey', root), h: $('#eh', root), o: $('#eo', root),
  };
  const fillDays = () => {
    const keep = Number(f.d.value) || 1;
    const max = Number(f.m.value) === 2 ? 29 : daysInMonth(2025, Number(f.m.value));
    f.d.innerHTML = Array.from({ length: max }, (_, i) => `<option>${i + 1}</option>`).join('');
    f.d.value = String(Math.min(keep, max));
  };
  // The Event drop-down: a common event, nothing, or "Custom…" which shows a text box.
  const getType = () => (f.sel.value === CUSTOM ? f.t.value.trim() : f.sel.value);
  const setType = type => {
    const known = type === '' || EVENT_TYPES.includes(type);
    f.sel.value = known ? type : CUSTOM;
    f.t.value = known ? '' : type;
    showCustom();
  };
  const showCustom = () => {
    f.t.hidden = f.sel.value !== CUSTOM;
    $('#ethint', root).innerHTML = isWedding({ event_type: getType() })
      ? 'Shows as the <strong>Wedding</strong> in the wedding year, then turns into an Anniversary every year after.'
      : f.sel.value === '' ? 'Just the name is printed, e.g. "Family Reunion".' : '';
  };
  const formEvent = () => ({
    month: Number(f.m.value), day: Number(f.d.value), name: f.n.value.trim(), event_type: getType(),
    year_started: f.y.value ? Number(f.y.value) : null, hide_number: f.h.checked ? 1 : 0, in_memory: f.mem.checked ? 1 : 0,
    only_year: f.o.checked && !isWedding({ event_type: getType() }) ? (editing?.only_year || cal.year) : null,
  });
  // When the event is a Wedding, the year means the wedding year and is required.
  const syncWedding = () => {
    const on = isWedding({ event_type: getType() });
    if (on) f.o.checked = false;
    f.o.disabled = on; f.y.required = on;
    $('#eylabel', root).textContent = on ? 'Year of the wedding' : 'Year it started';
    $('#eyhint', root).textContent = on
      ? 'It shows as the Wedding in this year, then 1st Anniversary, 2nd Anniversary… after that.'
      : 'Birth year or wedding year. Used to show "21st Birthday". Leave blank to show no number.';
  };
  // What actually prints: the calendar-wide "Hide all ages" switch wins over each event's own setting.
  const label = (ev, y) => eventLabel(cal.calendar.hide_numbers ? { ...ev, hide_number: 1 } : ev, y);
  const updatePreview = () => {
    const ev = formEvent();
    if (!ev.name) { $('#eprev', root).textContent = '—'; return; }
    let text = label(ev, cal.year);
    if (isWedding(ev) && !ev.year_started) text += ' (add the wedding year so it becomes an anniversary afterward)';
    else if (isWedding(ev)) {
      const y = Math.max(cal.year, ev.year_started);
      text = ev.year_started > cal.year
        ? `Not shown until ${ev.year_started}: ${label(ev, ev.year_started)}, then ${label(ev, ev.year_started + 1)}`
        : y === ev.year_started ? `${text} (in ${y + 1}: ${label(ev, y + 1)})` : text;
    }
    $('#eprev', root).textContent = text;
  };
  const resetForm = () => {
    editing = null;
    $('#ef', root).reset(); fillDays(); showCustom(); syncWedding();
    $('#ftitle', root).textContent = 'Add an event'; $('#esave', root).textContent = 'Add event';
    $('#ecancel', root).hidden = true; $('#eerr', root).textContent = '';
    drawOthers(); updatePreview(); drawList();
  };
  // "Also add to my other calendars": only for new events, and only calendars this person can change.
  const alsoPicked = new Set();
  let otherCals = [];
  const drawOthers = () => {
    const box = $('#eothers', root);
    box.hidden = !otherCals.length || !!editing;
    if (box.hidden) return;
    const open = alsoPicked.size > 0 || box.dataset.open === '1';
    box.innerHTML = `<label class="check"><input type="checkbox" id="ealso" ${open ? 'checked' : ''}> <span>Also add to my other calendars</span></label>
      <div class="also-list" ${open ? '' : 'hidden'}>${otherCals.map(c => `<label class="check"><input type="checkbox" data-also="${c.id}" ${alsoPicked.has(c.id) ? 'checked' : ''}>
        <span>${esc(c.title)}${c.role && c.role !== 'owner' ? ' <span class="muted small">(shared)</span>' : ''}</span></label>`).join('')}
        <div class="hint">If it's already on one of these (same date and name), it won't be added twice.</div></div>`;
  };
  api.get('/api/calendars').then(({ calendars }) => {
    otherCals = calendars.filter(c => c.id !== id && (!c.role || c.role === 'owner' || c.role === 'editor'));
    drawOthers();
  }).catch(() => { /* the box just stays hidden */ });
  $('#eothers', root).addEventListener('change', e => {
    if (e.target.id === 'ealso') {
      $('#eothers', root).dataset.open = e.target.checked ? '1' : '';
      if (!e.target.checked) alsoPicked.clear();
      drawOthers();
    } else if (e.target.dataset.also) {
      const cid = Number(e.target.dataset.also);
      if (e.target.checked) alsoPicked.add(cid); else alsoPicked.delete(cid);
    }
  });
  /** Adds the same event to the other calendars that are ticked. Returns which were added and which already had it. */
  const addToOthers = async body => {
    const added = [], already = [], failed = [];
    for (const c of otherCals.filter(x => alsoPicked.has(x.id))) {
      try {
        const { events } = await api.get(`/api/calendars/${c.id}`);
        const same = events.some(x => x.month === body.month && x.day === body.day
          && x.name.trim().toLowerCase() === body.name.trim().toLowerCase()
          && (x.event_type || '').toLowerCase() === (body.event_type || '').toLowerCase());
        if (same) { already.push(c.title); continue; }
        await api.post(`/api/calendars/${c.id}/events`, body);
        added.push(c.title);
      } catch { failed.push(c.title); }
    }
    return { added, already, failed };
  };

  const startEdit = ev => {
    editing = ev;
    f.m.value = ev.month; fillDays(); f.d.value = ev.day; f.n.value = ev.name; setType(ev.event_type || '');
    f.y.value = ev.year_started ?? ''; f.h.checked = !!ev.hide_number; f.o.checked = !!ev.only_year; f.mem.checked = !!ev.in_memory;
    syncWedding();
    $('#ftitle', root).textContent = 'Edit event'; $('#esave', root).textContent = 'Save changes';
    $('#ecancel', root).hidden = false; drawOthers(); updatePreview(); drawList();
    $('#ef', root).closest('.card').scrollIntoView({ behavior: 'smooth', block: 'start' }); f.n.focus({ preventScroll: true });
  };

  function drawMonthButtons() {
    const counts = Array(13).fill(0);
    for (const e of cal.events) counts[e.month]++;
    $('#emonths', root).innerHTML = `<button data-mf="0" class="${monthFilter === 0 ? 'active' : ''}">All<span class="count">${cal.events.length}</span></button>`
      + MONTH_NAMES.map((m, i) => `<button data-mf="${i + 1}" class="${monthFilter === i + 1 ? 'active' : ''}${counts[i + 1] ? '' : ' none'}"
        title="${m}: ${counts[i + 1]} event${counts[i + 1] === 1 ? '' : 's'}">${m.slice(0, 3)}<span class="count">${counts[i + 1]}</span></button>`).join('');
  }

  function drawList() {
    drawMonthButtons();
    const q = filter.toLowerCase();
    const shown = cal.events.filter(e => !q || `${e.name} ${e.event_type}`.toLowerCase().includes(q));
    $('#ecount', root).textContent = `${cal.events.length} event${cal.events.length === 1 ? '' : 's'}`;
    if (!cal.events.length) {
      $('#elist', root).innerHTML = `<div class="card empty"><h3>No events yet</h3><p class="muted">Add birthdays and anniversaries with the form, or import your Excel calendar with <strong>Import…</strong>.</p></div>`;
      return;
    }
    let html = '';
    for (let m = 1; m <= 12; m++) {
      if (monthFilter && m !== monthFilter) continue;
      const evs = shown.filter(e => e.month === m).sort((a, b) => a.day - b.day || a.id - b.id);
      if (!evs.length) continue;
      html += `<div class="ev-month"><h3>${MONTH_NAMES[m - 1]}</h3><ul class="ev-list">${evs.map(e => {
        const meta = [isWedding(e) ? `wedding ${e.year_started}` : e.year_started ? `since ${e.year_started}` : 'no number', e.hide_number ? 'number hidden' : '', e.in_memory ? 'in loving memory' : '',
          e.only_year ? `only in ${e.only_year}` : ''].filter(Boolean).join(' · ');
        return `<li class="${editing?.id === e.id ? 'editing' : ''}"><span class="ev-day">${e.day}</span>
          <span class="ev-text">${e.in_memory ? '<span class="halo" aria-hidden="true"></span>' : ''}${esc(label(e, cal.year))}<div class="meta">${esc(meta)}</div></span>
          <span class="ev-actions edit-only"><button class="link" data-edit="${e.id}">Edit</button><button class="link danger" data-del="${e.id}" aria-label="Delete ${esc(e.name)}">Delete</button></span></li>`;
      }).join('')}</ul></div>`;
    }
    $('#elist', root).innerHTML = html || (monthFilter && !q
      ? `<p class="muted">No events in ${MONTH_NAMES[monthFilter - 1]} yet.</p>`
      : '<p class="muted">No events match your search.</p>');
  }

  f.m.onchange = () => { fillDays(); updatePreview(); };
  for (const el of [f.d, f.n, f.t, f.y, f.h, f.o, f.mem]) el.addEventListener('input', updatePreview);
  f.t.addEventListener('input', syncWedding);
  f.sel.addEventListener('change', () => {
    showCustom(); syncWedding(); updatePreview();
    if (f.sel.value === CUSTOM) f.t.focus();
  });
  $('#ecancel', root).onclick = resetForm;
  $('#esearch', root).oninput = e => { filter = e.target.value; drawList(); };
  $('#erings', root).onchange = async e => {
    try {
      cal.calendar = (await api.patch(`/api/calendars/${id}`, { rings: e.target.checked })).calendar;
      toast(e.target.checked ? 'Rings added to every anniversary.' : 'Rings taken off.');
    } catch (err) { e.target.checked = !e.target.checked; fail(err); }
  };
  $('#eholicons', root).onchange = async e => {
    try {
      cal.calendar = (await api.patch(`/api/calendars/${id}`, { holiday_icons: e.target.checked })).calendar;
      toast(e.target.checked ? 'Holiday pictures added.' : 'Holiday pictures taken off.');
    } catch (err) { e.target.checked = !e.target.checked; fail(err); }
  };
  $('#ecupcakes', root).onchange = async e => {
    try {
      cal.calendar = (await api.patch(`/api/calendars/${id}`, { cupcakes: e.target.checked })).calendar;
      toast(e.target.checked ? 'Cupcakes added to every birthday.' : 'Cupcakes taken off.');
    } catch (err) { e.target.checked = !e.target.checked; fail(err); }
  };
  $('#ehideall', root).onchange = async e => {
    try {
      cal.calendar = (await api.patch(`/api/calendars/${id}`, { hide_numbers: e.target.checked })).calendar;
      toast(e.target.checked ? 'Ages hidden on the whole calendar.' : 'Ages showing again.');
      updatePreview(); drawList();
    } catch (err) { e.target.checked = !e.target.checked; fail(err); }
  };
  $('#emonths', root).addEventListener('click', e => {
    const b = e.target.closest('[data-mf]');
    if (!b) return;
    monthFilter = Number(b.dataset.mf);
    // Picking a month also sets the form's month, ready to add someone to it.
    if (monthFilter && !editing) { f.m.value = monthFilter; fillDays(); updatePreview(); }
    drawList();
  });
  $('#ef', root).addEventListener('submit', async e => {
    e.preventDefault();
    const body = formEvent();
    try {
      if (editing) {
        const { event } = await api.patch(`/api/calendars/${id}/events/${editing.id}`, body);
        cal.events = cal.events.map(x => (x.id === event.id ? event : x));
        toast('Saved.');
      } else {
        const { event } = await api.post(`/api/calendars/${id}/events`, body);
        cal.events.push(event);
        if (monthFilter) monthFilter = event.month; // show the month you just added to
        let msg = `Added ${eventLabel(event, cal.year)}`;
        if (alsoPicked.size) {
          const { added, already, failed } = await addToOthers(body);
          if (added.length) msg += `, also to ${added.join(', ')}`;
          if (already.length) msg += `. Already on ${already.join(', ')}`;
          if (failed.length) msg += `. Couldn't add to ${failed.join(', ')}`;
          toast(`${msg}.`, failed.length > 0);
        } else toast(`${msg}.`);
      }
      const keepMonth = f.m.value;
      resetForm(); f.m.value = keepMonth; fillDays(); f.n.focus();
    } catch (err) { $('#eerr', root).textContent = err.message; }
  });
  $('#elist', root).addEventListener('click', async e => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (ed) startEdit(cal.events.find(x => x.id === Number(ed.dataset.edit)));
    if (del) {
      const ev = cal.events.find(x => x.id === Number(del.dataset.del));
      if (!await confirmBox(`Delete <strong>${esc(eventLabel(ev, cal.year))}</strong>? It will be removed from every year.`, 'Delete', true)) return;
      try {
        await api.del(`/api/calendars/${id}/events/${ev.id}`);
        cal.events = cal.events.filter(x => x.id !== ev.id);
        if (editing?.id === ev.id) resetForm(); else drawList();
        toast('Deleted.');
      } catch (err) { fail(err); }
    }
  });
  $('#eimport', root).onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    const fd = new FormData(); fd.append('file', file);
    try {
      const r = await api.upload(`/api/calendars/${id}/import`, fd);
      await loadCalendar(id, cal.year);
      toast(`Imported ${r.added} event${r.added === 1 ? '' : 's'}${r.skipped ? `, skipped ${r.skipped} already here` : ''}${r.holidays ? `, turned on ${r.holidays} holidays` : ''}.`);
      resetForm();
    } catch (err) { fail(err); }
    e.target.value = '';
  };
  fillDays(); showCustom(); drawList();
}

// ------------------------------------------------------------------ holidays tab

function tabHolidays(root) {
  const id = cal.calendar.id;
  const enabled = new Set(cal.calendar.holidays);
  const fmt = h => { const d = h.date(cal.year); return `${MONTH_NAMES[d.month - 1].slice(0, 3)} ${d.day}`; };
  const sorted = [...HOLIDAYS].sort((a, b) => { const x = a.date(cal.year), y = b.date(cal.year); return x.month - y.month || x.day - y.day; });
  root.innerHTML = `
  <div class="card">
    <h2>Holidays</h2>
    <p class="muted">Tick the holidays to show. Their dates are worked out for each year automatically, so Mother's Day, Easter and Thanksgiving always land on the right day.</p>
    <div class="toolbar edit-only"><button id="hall">Select all</button><button id="hnone">Clear all</button><button id="hdef">Reset to defaults</button><span class="saved-flag" id="hsaved"></span></div>
    <div class="hol-grid">${sorted.map(h => `<label><input type="checkbox" value="${h.id}" ${enabled.has(h.id) ? 'checked' : ''}> ${esc(h.name)}<span class="date">${fmt(h)}</span></label>`).join('')}</div>
    <p class="small muted" style="margin-top:1rem">Need a holiday that isn't listed? Add it on the Events tab with the Event box left blank.</p>
  </div>`;
  const save = debounce(async () => {
    const holidays = $$('input[type=checkbox]', root).filter(c => c.checked).map(c => c.value);
    try {
      const r = await api.patch(`/api/calendars/${id}`, { holidays });
      cal.calendar = r.calendar;
      $('#hsaved', root).textContent = 'Saved';
    } catch (err) { fail(err); }
  }, 400);
  if (!canEdit()) $$('input[type=checkbox]', root).forEach(c => { c.disabled = true; });
  else root.addEventListener('change', save);
  const setAll = fn => { $$('input[type=checkbox]', root).forEach(c => { c.checked = fn(c.value); }); save(); };
  $('#hall', root).onclick = () => setAll(() => true);
  $('#hnone', root).onclick = () => setAll(() => false);
  $('#hdef', root).onclick = () => setAll(v => DEFAULT_HOLIDAYS.includes(v));
}

// ------------------------------------------------------------------ themes tab

function tabThemes(root, startMonth) {
  const id = cal.calendar.id;
  let month = startMonth ?? 1; // 0 = the cover page
  const strip = () => `<div class="month-strip with-cover"><button data-month="0" class="${month === 0 ? 'active' : ''}">Cover</button>${MONTH_NAMES.map((m, i) =>
    `<button data-month="${i + 1}" class="${i + 1 === month ? 'active' : ''}">${m.slice(0, 3)}</button>`).join('')}</div>`;
  const setUrl = () => history.replaceState(null, '', `#/c/${id}/themes/${month === 0 ? 'cover' : month}`);

  // ---- the cover page: the calendar's name and the year, in a theme of its own
  function drawCover() {
    const on = !!cal.calendar.cover_template, current = coverTemplate();
    const tplButtons = list => list.map(t => `<button class="tpl ${on && t.id === current ? 'active' : ''}" data-cover-tpl="${t.id}" title="${esc(t.name)}">
      <div class="thumb cover-thumb" data-cthumb="${t.id}"></div><span class="name">${esc(t.name)}</span></button>`).join('');
    const { anyMonth } = templatesForMonth(1);
    const rest = TEMPLATES.filter(t => !anyMonth.includes(t));
    root.innerHTML = `${strip()}
    <div class="split themes-split">
      <div class="stack">
        <div class="card">
          <h2>Cover page</h2>
          <p class="muted small">An optional first page with your calendar's name and the year, in big letters.</p>
          <label class="check edit-only"><input type="checkbox" id="coveron" ${on ? 'checked' : ''}> <span>Print a cover page</span></label>
          ${canEdit() ? '' : `<p class="small">${on ? 'This calendar has a cover page.' : 'This calendar has no cover page.'}</p>`}
        </div>
        <div class="card edit-only">
          <h2>Cover theme</h2>
          <p class="muted small">Picking one also turns the cover page on.</p>
          <div class="tpl-grid">${tplButtons(anyMonth)}</div>
          <details style="margin-top:1rem" open><summary><strong>More themes</strong></summary>
            <div class="tpl-grid" style="margin-top:.6rem">${tplButtons(rest)}</div></details>
        </div>
      </div>
      <div class="sticky preview-col">
        <div class="toolbar"><strong>Preview</strong>${on ? '' : ' <span class="muted small">(not printed until you turn it on)</span>'}<span style="flex:1"></span>
          <button id="prevm" aria-label="Previous month">‹</button><button id="nextm" aria-label="Next month">›</button></div>
        <div class="preview-wrap" id="preview"></div>
      </div>
    </div>`;
    const box = $('#preview', root);
    box.innerHTML = coverPaperHtml(box.clientWidth - 32);
    settle(box);
    // thumbnails: a small cover in each theme (drawn as they scroll into view, there are many)
    const io = new IntersectionObserver(entries => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        const el = en.target; io.unobserve(el);
        el.innerHTML = coverPaperHtml(el.clientWidth || 170, cal, el.dataset.cthumb);
        fitCellText(el);
      }
    }, { rootMargin: '200px' });
    for (const el of $$('[data-cthumb]', root)) io.observe(el);
  }
  async function saveCover(value) {
    try { cal.calendar = (await api.patch(`/api/calendars/${id}`, { cover_template: value })).calendar; draw(); }
    catch (err) { fail(err); }
  }

  function draw() {
    if (month === 0) return drawCover();
    const theme = cal.themes[month];
    const { suggested, anyMonth } = templatesForMonth(month);
    const others = TEMPLATES.filter(t => !suggested.includes(t) && !anyMonth.includes(t));
    const tplButtons = list => list.map(t => `<button class="tpl ${t.id === theme.template_id ? 'active' : ''}" data-tpl="${t.id}" title="${esc(t.name)}">
      <div class="thumb" data-thumb="${t.id}"></div><span class="name">${esc(t.name)}</span></button>`).join('');
    root.innerHTML = `${strip()}
    <div class="split themes-split">
      <div class="stack">
        <div class="card edit-only">
          <h2>${MONTH_NAMES[month - 1]} theme</h2>
          <h3 class="small muted">Made for ${MONTH_NAMES[month - 1]}</h3>
          <div class="tpl-grid">${tplButtons(suggested)}</div>
          <h3 class="small muted" style="margin-top:1rem">Any month</h3>
          <div class="tpl-grid">${tplButtons(anyMonth)}</div>
          <details style="margin-top:1rem"><summary><strong>More themes from other months</strong></summary>
            <div class="tpl-grid" style="margin-top:.6rem">${tplButtons(others)}</div></details>
          <button style="margin-top:1rem" id="applyall">Use “${esc(templateById(theme.template_id).name)}” for every month</button>
        </div>
        <div class="card">
          <h2>Notes for ${MONTH_NAMES[month - 1]} ${cal.year}</h2>
          <textarea id="notes" maxlength="2000" ${canEdit() ? '' : 'readonly'} placeholder="${canEdit() ? 'Printed in the Notes box at the bottom of the page' : 'No notes for this month'}">${esc(cal.notes[month] || '')}</textarea>
          <div class="saved-flag" id="nsaved"></div>
        </div>
      </div>
      <div class="sticky preview-col">
        <div class="toolbar"><strong>Preview</strong><span style="flex:1"></span>
          <button id="prevm" aria-label="Previous month">‹</button><button id="nextm" aria-label="Next month">›</button>
          <button class="primary" id="printone">${isPhone() ? 'PDF of this month' : 'Print this month'}</button></div>
        <div class="preview-wrap" id="preview"></div>
      </div>
    </div>`;
    drawPreview();
    // template thumbnails: the top of a page in that theme
    for (const el of $$('[data-thumb]', root)) {
      const w = el.clientWidth || 170;
      const page = renderMonthPage({ year: cal.year, month, calendar: cal.calendar, events: [], theme: { template_id: el.dataset.thumb } });
      el.innerHTML = `<div style="--content-w:8in;--content-h:5in;zoom:${w / (8 * 96)}">${page}</div>`;
    }
  }
  function drawPreview() {
    const box = $('#preview', root);
    box.innerHTML = paperHtml(month, { width: box.clientWidth - 32 });
    settle(box);
  }
  async function saveTheme(patch) {
    const theme = { template_id: cal.themes[month].template_id, ...patch };
    try {
      const r = await api.put(`/api/calendars/${id}/themes/${month}`, theme);
      cal.themes[month] = r.theme;
      draw();
    } catch (err) { fail(err); }
  }
  const saveNotes = debounce(async text => {
    try {
      await api.put(`/api/calendars/${id}/notes/${cal.year}/${month}`, { text });
      $('#nsaved', root).textContent = 'Saved';
    } catch (err) { fail(err); }
  }, 600);

  root.onclick = async e => {
    const mb = e.target.closest('[data-month]');
    if (mb) { month = Number(mb.dataset.month); setUrl(); return draw(); }
    const cb = e.target.closest('[data-cover-tpl]');
    if (cb) return saveCover(cb.dataset.coverTpl);
    const tb = e.target.closest('[data-tpl]');
    if (tb) return saveTheme({ template_id: tb.dataset.tpl });
    if (e.target.id === 'prevm' || e.target.id === 'nextm') {
      month = (month + (e.target.id === 'nextm' ? 1 : 12)) % 13; // goes Cover, Jan … Dec, Cover
      setUrl();
      return draw();
    }
    if (e.target.id === 'printone') {
      if (!isPhone()) return printMonths([month]);
      const btn = e.target; btn.disabled = true; btn.textContent = 'Making PDF…';
      try {
        const pdf = await createPdf([month]);
        dialog(`${pdfReadyHtml(pdf)}<div class="buttons"><button data-close="cancel">Close</button></div>`, d => wirePdfReady(d, pdf));
      } catch (err) { fail(err); } finally { btn.disabled = false; btn.textContent = 'PDF of this month'; }
      return;
    }
    if (e.target.id === 'applyall') {
      const t = templateById(cal.themes[month].template_id);
      if (!await confirmBox(`Use <strong>${esc(t.name)}</strong> for all 12 months? This replaces the other months' themes.`, 'Use for every month')) return;
      try {
        const r = await api.put(`/api/calendars/${id}/themes`, { template_id: t.id });
        for (const th of r.themes) cal.themes[th.month] = th;
        toast('Theme applied to every month.'); draw();
      } catch (err) { fail(err); }
    }
  };
  root.onchange = e => {
    if (e.target.id === 'coveron') saveCover(e.target.checked ? coverTemplate() : null);
  };
  root.oninput = e => {
    if (e.target.id !== 'notes') return;
    cal.notes[month] = e.target.value;
    $('#nsaved', root).textContent = 'Saving…';
    saveNotes(e.target.value);
    const box = $('#preview', root);
    const txt = box.querySelector('.cal-notes-text');
    if (txt) { txt.textContent = e.target.value; fitCellText(box); }
  };
  draw();
}

// ------------------------------------------------------------------ print tab

function tabPrint(root) {
  const id = cal.calendar.id;
  const picked = new Set(Array.from({ length: 12 }, (_, i) => i + 1));
  let includeCover = true; // only matters for people who can't change the calendar's cover setting
  root.innerHTML = `
  <div class="card" style="margin-bottom:1rem">
    <div class="row" style="align-items:center">
      <div class="field" style="flex:0 1 260px"><label for="paper">Paper size</label>
        <select id="paper">${Object.entries(PAPER).map(([k, p]) => `<option value="${k}" ${k === cal.calendar.paper ? 'selected' : ''}>${p.label}</option>`).join('')}</select></div>
      <div class="field" style="flex:0 0 auto"><button id="pall">Select all</button> <button id="pnone">Clear</button></div>
      <span style="flex:1"></span>
      <div class="print-actions">
        <button class="primary big" id="pdl">Download PDF</button>
        <button class="big" id="pgo">Print</button>
      </div>
    </div>
    <div class="pdf-ready" id="pready" hidden></div>
    <div class="print-help phone-only" style="margin-top:1rem"><strong>On an iPhone or iPad:</strong> tap <strong>Download PDF</strong>.
      When it's ready, tap <strong>Open PDF</strong>, then the <strong>Share</strong> button to print it, save it to Files, or send it to family.</div>
    <div class="print-help computer-only" style="margin-top:1rem"><strong>Download PDF</strong> saves a PDF file straight to your computer, one page per month.
      <br><strong>Print</strong> opens your computer's print window. There you can also choose <strong>Save as PDF</strong>; if you do,
      <ol><li>set Layout to <strong>Landscape</strong>,</li>
      <li>under <em>More settings</em>, turn on <strong>Background graphics</strong> so the colours print,</li>
      <li>click <strong>Print</strong> or <strong>Save</strong>.</li></ol></div>
  </div>
  ${siteConfig.printOrders ? '<div class="card order-card" id="ordercard"></div>' : ''}
  <div class="print-grid" id="pgrid"></div>`;
  if (siteConfig.printOrders) drawOrderCard($('#ordercard', root));

  function drawGrid() {
    const grid = $('#pgrid', root);
    // The cover sits first, with a tick box like the months. Editors turning it on or off saves it;
    // people who can only view can still leave it out of their own printout.
    const coverOn = !!cal.calendar.cover_template && includeCover;
    const coverCard = canEdit() || cal.calendar.cover_template ? `<div class="pick ${coverOn ? '' : 'off'}" data-pick-cover>
      <label><input type="checkbox" id="pcover" ${coverOn ? 'checked' : ''}> Cover page</label>
      ${canEdit() ? `<a class="small cover-theme-link" href="#/c/${id}/themes/cover">Change its theme</a>` : ''}
      <div class="pv pv-cover"></div></div>` : '';
    grid.innerHTML = coverCard + Array.from({ length: 12 }, (_, i) => i + 1).map(m => `<div class="pick ${picked.has(m) ? '' : 'off'}" data-pick="${m}">
      <label><input type="checkbox" ${picked.has(m) ? 'checked' : ''} data-m="${m}"> ${MONTH_NAMES[m - 1]}</label><div class="pv"></div></div>`).join('');
    for (const pv of $$('.pv', grid)) {
      if (pv.classList.contains('pv-cover')) { pv.innerHTML = coverPaperHtml(pv.clientWidth); continue; }
      const m = Number(pv.parentElement.dataset.pick);
      pv.innerHTML = paperHtml(m, { width: pv.clientWidth });
    }
    settle(grid);
    updateButton();
  }
  const updateButton = () => {
    const hasCover = !!cal.calendar.cover_template && includeCover;
    const what = picked.size === 12 ? 'whole year' : picked.size === 0 ? 'cover only' : `${picked.size} month${picked.size === 1 ? '' : 's'}`;
    if (!making) $('#pdl', root).textContent = `Download PDF (${what})`;
    $('#pgo', root).textContent = `Print ${what}`;
    $('#pgo', root).disabled = picked.size === 0 && !hasCover;
    $('#pdl', root).disabled = (picked.size === 0 && !hasCover) || making;
  };
  root.addEventListener('click', e => {
    const cc = e.target.closest('[data-pick-cover]');
    if (cc && !e.target.matches('input, a') && !e.target.closest('label')) { $('#pcover', root).click(); return; }
    const card = e.target.closest('[data-pick]');
    if (card && !e.target.matches('input')) {
      const m = Number(card.dataset.pick);
      if (picked.has(m)) picked.delete(m); else picked.add(m);
      card.classList.toggle('off', !picked.has(m)); card.querySelector('input').checked = picked.has(m);
      if (e.target.closest('label')) e.preventDefault();
      updateButton();
    }
  });
  root.addEventListener('change', async e => {
    if (e.target.dataset.m) {
      const m = Number(e.target.dataset.m);
      if (e.target.checked) picked.add(m); else picked.delete(m);
      e.target.closest('.pick').classList.toggle('off', !e.target.checked); updateButton();
    }
    if (e.target.id === 'paper') {
      if (!canEdit()) { cal.calendar.paper = e.target.value; drawGrid(); return; } // viewers: just for this printout
      try { cal.calendar = (await api.patch(`/api/calendars/${id}`, { paper: e.target.value })).calendar; drawGrid(); }
      catch (err) { fail(err); }
    }
  });
  $('#pall', root).onclick = () => { for (let m = 1; m <= 12; m++) picked.add(m); drawGrid(); };
  $('#pnone', root).onclick = () => { picked.clear(); drawGrid(); };
  $('#pgo', root).onclick = () => printMonths([...picked].sort((a, b) => a - b), cal, !!cal.calendar.cover_template && includeCover);
  const saveCover = async value => {
    try { cal.calendar = (await api.patch(`/api/calendars/${id}`, { cover_template: value })).calendar; drawGrid(); }
    catch (err) { fail(err); }
  };
  root.addEventListener('change', e => {
    if (e.target.id !== 'pcover') return;
    includeCover = e.target.checked;
    if (canEdit()) saveCover(e.target.checked ? coverTemplate() : null);
    else drawGrid();
  });

  // Download PDF: makes the file here in the browser, then offers it to open, save or share.
  let making = false;
  if (isPhone()) $('#pgo', root).hidden = true;
  $('#pdl', root).onclick = async () => {
    const months = [...picked].sort((a, b) => a - b);
    const withCover = !!cal.calendar.cover_template && includeCover;
    if (!months.length && !withCover) return toast('Pick at least one month.', true);
    const btn = $('#pdl', root), ready = $('#pready', root);
    making = true; btn.disabled = true; ready.hidden = true;
    try {
      const pdf = await createPdf(months, (done, total) => {
        btn.textContent = done < total ? `Making PDF… ${done + 1} of ${total}` : 'Finishing…';
      }, withCover);
      ready.innerHTML = pdfReadyHtml(pdf);
      wirePdfReady(ready, pdf);
      ready.hidden = false;
      // On a computer, start the download straight away as well.
      if (!isPhone()) ready.querySelector('[data-pdf-open]').click();
      ready.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      fail(err);
    } finally {
      making = false; updateButton();
    }
  };
  drawGrid();
}

// ------------------------------------------------------------------ settings tab

function tabSettings(root) {
  const c = cal.calendar;
  root.innerHTML = `
  <div class="stack" style="max-width:640px">
    <div class="card edit-only"><h2>Calendar settings</h2>
      <form id="sf">
        <div class="field"><label for="st">Calendar name</label><input id="st" value="${esc(c.title)}"></div>
        <div class="row">
          <div class="field"><label for="sw">Weeks start on</label><select id="sw"><option value="sunday">Sunday</option><option value="monday" ${c.week_start === 'monday' ? 'selected' : ''}>Monday</option></select></div>
          <div class="field"><label for="sp">Paper size</label><select id="sp">${Object.entries(PAPER).map(([k, p]) => `<option value="${k}" ${k === c.paper ? 'selected' : ''}>${p.label}</option>`).join('')}</select></div>
        </div>
        <div class="row" style="margin-top:1rem"><button class="primary">Save</button></div>
      </form></div>
    ${isOwner() ? `<div class="card" id="sharecard"><h2>Share with family</h2><div id="sharebox"><p class="muted">Loading…</p></div></div>` : ''}
    <div class="card" id="phonecal"><h2>Add to your phone's calendar</h2><div id="feedbox"></div></div>
    <div class="card"><h2>${isOwner() ? 'Copy or back up' : 'Make your own copy'}</h2>
      <p class="muted small">${isOwner()
        ? 'Make a copy to start a calendar for another part of the family, or download your events as a spreadsheet file (CSV) to keep a backup.'
        : `Make a copy of this calendar that's yours to change. Changes ${sharedBy()} makes later won't appear in your copy.`}</p>
      <div class="row"><button id="scopy">${isOwner() ? 'Duplicate this calendar' : 'Make my own copy'}</button><a class="btn" href="/api/calendars/${c.id}/export.csv">Download events (CSV)</a></div></div>
    ${isOwner()
      ? `<div class="card"><h2>Delete calendar</h2><p class="muted small">This removes the calendar, its events, themes and notes, for you and everyone you've shared it with. It can't be undone.</p>
      <button class="danger" id="sdel">Delete this calendar</button></div>`
      : `<div class="card"><h2>Leave this calendar</h2><p class="muted small">Removes it from your list. ${sharedBy()} would need to invite you again to get it back.</p>
      <button class="danger" id="sleave">Leave this calendar</button></div>`}
  </div>`;
  $('#sf', root).addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const r = await api.patch(`/api/calendars/${c.id}`, { title: $('#st', root).value, week_start: $('#sw', root).value, paper: $('#sp', root).value });
      cal.calendar = r.calendar; toast('Saved.'); render();
    } catch (err) { fail(err); }
  });
  // ---- phone calendar link
  function drawFeed() {
    const box = $('#feedbox', root), token = cal.calendar.feed_token;
    const download = `<a class="btn" href="/api/calendars/${c.id}/birthdays.ics">Download a calendar file</a>`;
    if (!isOwner()) {
      box.innerHTML = `<p class="muted small">Download everyone's birthdays and anniversaries as a file your phone or computer's calendar app
        can open, with the right age each year. It's a one-time copy; only ${sharedBy()} can set up a link that updates by itself.</p>
        <div class="row">${download}</div>`;
      return;
    }
    if (!token) {
      box.innerHTML = `<p class="muted small">Put everyone's birthdays and anniversaries in the calendar app on your phone or computer,
        with the right age each year. Holidays aren't included, since phones already have them.</p>
        <div class="row"><button class="primary" id="feedon">Set up my calendar link</button>${download}</div>
        <p class="hint">The link keeps your phone up to date when you add or change events here. The file is a one-time copy.</p>`;
      $('#feedon', root).onclick = makeFeed;
      return;
    }
    const https = `${location.origin}/feed/${token}.ics`, webcal = https.replace(/^https?:/, 'webcal:');
    box.innerHTML = `<p class="muted small">Tap the one for your calendar app. Your phone then keeps these birthdays up to date by itself:
      changes you make here show up within about a day.</p>
      <div class="row"><a class="btn btn-primary" href="${esc(webcal)}">Add to iPhone or Mac Calendar</a>
        <a class="btn" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}" target="_blank" rel="noopener">Add to Google Calendar</a>
        <button id="feedcopy">Copy link</button></div>
      <p class="hint">For Outlook or other apps, use <strong>Copy link</strong> and add it as a calendar "from the internet" or "by URL".
        Anyone with this link can see the birthdays in it, so only share it with family.</p>
      <div class="row" style="margin-top:.5rem">${download}<button class="link danger" id="feedreset">Replace link</button><button class="link danger" id="feedoff">Turn link off</button></div>`;
    $('#feedcopy', root).onclick = async () => {
      try { await navigator.clipboard.writeText(https); toast('Link copied.'); } catch { prompt('Copy this link:', https); }
    };
    $('#feedreset', root).onclick = async () => {
      if (await confirmBox('Make a new link? Phones using the old link will stop getting updates until they add the new one.', 'Replace link')) makeFeed();
    };
    $('#feedoff', root).onclick = async () => {
      if (!await confirmBox('Turn the link off? Phones that added it will stop getting updates.', 'Turn off', true)) return;
      try { await api.del(`/api/calendars/${c.id}/feed`); cal.calendar.feed_token = null; drawFeed(); } catch (err) { fail(err); }
    };
  }
  async function makeFeed() {
    try { cal.calendar.feed_token = (await api.post(`/api/calendars/${c.id}/feed`)).feed_token; drawFeed(); }
    catch (err) { fail(err); }
  }
  drawFeed();

  $('#scopy', root).onclick = async () => {
    try { const { id } = await api.post(`/api/calendars/${c.id}/copy`); cal = null; toast('Copied. You\'re now editing the copy.'); go(`#/c/${id}/settings`); }
    catch (err) { fail(err); }
  };
  $('#sleave', root)?.addEventListener('click', async () => {
    if (!await confirmBox(`Leave <strong>${esc(c.title)}</strong>? It will disappear from your list.`, 'Leave', true)) return;
    try { await api.del(`/api/calendars/${c.id}/members/me`); cal = null; toast('You left the calendar.'); go('#/calendars'); }
    catch (err) { fail(err); }
  });
  if (isOwner()) drawSharing();

  // ---- sharing (owner only)
  async function drawSharing() {
    const box = $('#sharebox', root);
    let data;
    try { data = await api.get(`/api/calendars/${c.id}/sharing`); } catch (err) { box.innerHTML = `<p class="error">${esc(err.message)}</p>`; return; }
    const roleSelect = (name, role) => `<select data-${name} aria-label="What they can do">
      <option value="editor" ${role === 'editor' ? 'selected' : ''}>Can edit</option><option value="viewer" ${role === 'viewer' ? 'selected' : ''}>Can view</option></select>`;
    box.innerHTML = `<p class="muted small">Invite family by email. <strong>Can edit</strong> lets them add and change events, themes and notes.
      <strong>Can view</strong> lets them look, print and download the PDF. Only you can share it or delete it.</p>
      ${data.members.length ? `<h3 class="small muted">People with access</h3><ul class="member-list">${data.members.map(m => `<li>
        <span class="who"><strong>${esc(m.name || m.email)}</strong>${m.name ? `<br><span class="muted small">${esc(m.email)}</span>` : ''}</span>
        ${roleSelect(`role="${m.user_id}"`, m.role)}<button class="link" data-owner="${m.user_id}" data-owner-name="${esc(m.name || m.email)}">Make owner</button>
        <button class="link danger" data-remove="${m.user_id}">Remove</button></li>`).join('')}</ul>
      <p class="hint">“Make owner” hands this calendar to someone you trust, so they can keep it going and share it.
        You'll still be able to edit it.</p>` : ''}
      ${data.invites.length ? `<h3 class="small muted">Invited, not joined yet</h3><ul class="member-list">${data.invites.map(i => `<li>
        <span class="who">${esc(i.email)}<br><span class="muted small">${i.role === 'editor' ? 'Can edit' : 'Can view'}</span></span>
        <button class="link" data-resend="${esc(i.email)}" data-resend-role="${i.role}">Send again</button>
        <button class="link danger" data-cancel="${i.id}">Cancel</button></li>`).join('')}</ul>` : ''}
      <form id="invf" class="row" autocomplete="off">
        <div class="field" style="flex:2 1 220px"><label for="invemail">Their email</label><input id="invemail" type="email" required placeholder="dad@example.com"></div>
        <div class="field" style="flex:0 0 auto"><label for="invrole">They</label>${roleSelect('x id="invrole"', 'editor')}</div>
        <div class="field" style="flex:0 0 auto"><button class="primary">Send invite</button></div>
      </form>
      <div class="error" id="inverr"></div><div id="invdone"></div>`;
    const showLink = (email, res) => {
      $('#invdone', root).innerHTML = `<div class="pdf-ready">${res.emailed
        ? `<strong>Invite sent to ${esc(email)}.</strong> If it doesn't arrive (check spam), copy the link and text it to them.`
        : `<strong>The email to ${esc(email)} couldn't be sent.</strong> Copy the link and send it to them yourself.`}
        <div class="row" style="margin-top:.5rem"><button id="invcopy">Copy invite link</button></div>
        <p class="hint">The link works once, for 30 days. Anyone who opens it can join, so only send it to them.</p></div>`;
      $('#invcopy', root).onclick = async () => {
        try { await navigator.clipboard.writeText(res.link); toast('Link copied.'); } catch { prompt('Copy this link:', res.link); }
      };
    };
    const invite = async (email, role) => {
      $('#inverr', root).textContent = '';
      try {
        const res = await api.post(`/api/calendars/${c.id}/invites`, { email, role });
        await drawSharing();
        showLink(email, res);
      } catch (err) { $('#inverr', root).textContent = err.message; }
    };
    $('#invf', root).addEventListener('submit', e => {
      e.preventDefault();
      invite($('#invemail', root).value.trim(), $('#invrole', root).value);
    });
    box.onchange = async e => {
      const uid = e.target.dataset?.role;
      if (!uid) return;
      try { await api.patch(`/api/calendars/${c.id}/members/${uid}`, { role: e.target.value }); toast('Updated.'); }
      catch (err) { fail(err); }
    };
    box.onclick = async e => {
      const own = e.target.closest('[data-owner]');
      if (own) {
        const who = esc(own.dataset.ownerName);
        if (!await confirmBox(`Make <strong>${who}</strong> the owner of <strong>${esc(c.title)}</strong>?
          <br><br>They'll be able to share it, change who can edit it, and delete it. You'll stay on it with <strong>Can edit</strong>,
          and only ${who} could make you the owner again.`, 'Make them the owner', true)) return;
        try {
          await api.post(`/api/calendars/${c.id}/transfer`, { userId: Number(own.dataset.owner) });
          toast(`${own.dataset.ownerName} is now the owner.`);
          cal = null; render();
        } catch (err) { fail(err); }
        return;
      }
      const rem = e.target.closest('[data-remove]'), can = e.target.closest('[data-cancel]'), again = e.target.closest('[data-resend]');
      if (rem) {
        if (!await confirmBox('Remove this person? The calendar will disappear from their list.', 'Remove', true)) return;
        try { await api.del(`/api/calendars/${c.id}/members/${rem.dataset.remove}`); drawSharing(); } catch (err) { fail(err); }
      }
      if (can) {
        try { await api.del(`/api/calendars/${c.id}/invites/${can.dataset.cancel}`); drawSharing(); } catch (err) { fail(err); }
      }
      if (again) invite(again.dataset.resend, again.dataset.resendRole);
    };
  }

  $('#sdel', root)?.addEventListener('click', async () => {
    if (!await confirmBox(`Delete <strong>${esc(c.title)}</strong> and everything in it?`, 'Delete calendar', true)) return;
    try { await api.del(`/api/calendars/${c.id}`); cal = null; toast('Calendar deleted.'); go('#/calendars'); }
    catch (err) { fail(err); }
  });
}

// ------------------------------------------------------------------ account

function viewAccount() {
  app.innerHTML = `
  <div class="stack" style="max-width:560px;margin:0 auto">
    <div class="card"><h1>Your account</h1><p>${esc(user.name || '')}<br><span class="muted">${esc(user.email)}</span></p>
      <button id="logout">Log out</button></div>
    <div class="card"><h2>Name and email</h2><form id="ef2">
      <div class="field"><label for="an">Your name</label><input id="an" autocomplete="name" value="${esc(user.name || '')}"></div>
      <div class="field"><label for="ae">Email</label><input id="ae" type="email" autocomplete="email" value="${esc(user.email)}"></div>
      <div class="field" id="aepw" hidden><label for="ap">Current password</label><input id="ap" type="password" autocomplete="current-password">
        <div class="hint">Needed to change your email. We'll also let your old address know about the change.</div></div>
      <div class="error" id="aerr"></div><button class="primary">Save</button></form></div>
    <div class="card"><h2>Change password</h2><form id="pf">
      <div class="field"><label for="pc">Current password</label><input id="pc" type="password" autocomplete="current-password"></div>
      <div class="field"><label for="pn">New password</label><input id="pn" type="password" autocomplete="new-password" minlength="8"></div>
      <div class="error" id="perr"></div><button class="primary">Change password</button></form></div>
    <div class="card"><h2>Delete account</h2><p class="small muted">Deletes your account and all of your calendars and events, including for anyone you've shared them with.</p>
      <button class="danger" id="delacct">Delete my account…</button></div>
  </div>`;
  $('#logout').onclick = async () => { await api.post('/api/auth/logout'); user = null; cal = null; siteConfig.owner = false; go('#/'); };
  $('#ae').addEventListener('input', () => {
    $('#aepw').hidden = $('#ae').value.trim().toLowerCase() === user.email.toLowerCase();
  });
  $('#ef2').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      ({ user } = await api.post('/api/auth/change-details', { name: $('#an').value, email: $('#ae').value, password: $('#ap').value }));
      await loadConfig();
      toast('Saved.'); render();
    } catch (err) { $('#aerr').textContent = err.message; }
  });
  $('#pf').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api.post('/api/auth/change-password', { current: $('#pc').value, password: $('#pn').value });
      e.target.reset(); $('#perr').textContent = ''; toast('Password changed.');
    } catch (err) { $('#perr').textContent = err.message; }
  });
  $('#delacct').onclick = () => dialog(`<h2>Delete your account?</h2><p>All of your calendars and events will be permanently deleted.</p>
    <form id="df"><div class="field"><label for="dp">Type your password to confirm</label><input id="dp" type="password" autocomplete="current-password"></div>
    <div class="error" id="derr"></div><div class="buttons"><button type="button" data-close="cancel">Cancel</button><button class="danger solid">Delete everything</button></div></form>`,
  (d, done) => d.querySelector('#df').addEventListener('submit', async e => {
    e.preventDefault();
    try { await api.del('/api/auth/account', { password: d.querySelector('#dp').value }); user = null; cal = null; done(true); go('#/'); }
    catch (err) { d.querySelector('#derr').textContent = err.message; }
  }));
}


// ------------------------------------------------------------------ invite links

// Remember an invite while someone logs in or signs up, so they come back to it afterwards.
function pendingInvite(token) {
  try {
    if (token === undefined) return sessionStorage.getItem('fcm_invite');
    if (token) sessionStorage.setItem('fcm_invite', token); else sessionStorage.removeItem('fcm_invite');
  } catch { /* private browsing: they'll just need to open the link again */ }
  return null;
}

async function viewInvite(token) {
  let inv;
  try { inv = await api.get(`/api/invites/${token}`); } catch (err) {
    pendingInvite(null);
    app.innerHTML = `<div class="auth card"><h1>Invite link</h1><p>${esc(err.message)}</p><a class="btn" href="#/">Go to the home page</a></div>`;
    return;
  }
  const what = inv.role === 'editor' ? 'see it and help keep it up to date' : 'see it, print it and save it as a PDF';
  app.innerHTML = `<div class="auth card">
    <h1>You're invited</h1>
    <p><strong>${esc(inv.from)}</strong> shared <strong>${esc(inv.title)}</strong> with you. You'll be able to ${what}.</p>
    ${user
      ? `<p class="muted small">You're logged in as ${esc(user.email)}.</p><button class="primary big" id="accept" style="width:100%">Add it to my calendars</button>
         <div class="error" id="aerr"></div>`
      : `<p class="muted small">To open it, create a free account or log in.</p>
         <div class="row"><a class="btn btn-primary big" href="#/signup">Create a free account</a><a class="btn big" href="#/login">Log in</a></div>`}
  </div>`;
  if (!user) { pendingInvite(token); return; }
  $('#accept').onclick = async () => {
    try {
      const res = await api.post(`/api/invites/${token}/accept`);
      pendingInvite(null);
      cal = null;
      toast(res.note || `${inv.title} has been added to your calendars.`);
      go(`#/c/${res.calendarId}/events`);
    } catch (err) { $('#aerr').textContent = err.message; }
  };
}

// ------------------------------------------------------------------ privacy policy

function viewPrivacy() {
  const contact = siteConfig.contactEmail
    ? `<a href="mailto:${esc(siteConfig.contactEmail)}">${esc(siteConfig.contactEmail)}</a>`
    : 'the email address of the person who runs this site';
  app.innerHTML = `
  <article class="card prose" style="max-width:760px;margin:0 auto">
    <h1>Privacy Policy</h1>
    <p class="muted">Last updated: December 11, 2026</p>
    <p>Family Calendar Maker is a small, free website for making printable family calendars. It's run by one person,
      not a company. This page explains, in plain language, what information the site keeps and what happens to it.</p>

    <h2>The short version</h2>
    <ul>
      <li>We only keep what you type in, so the site can show your calendars to you.</li>
      <li>Only you can see your calendars, plus anyone you choose to share one with.</li>
      <li>No ads, no tracking, and we never sell or share your information.</li>
      <li>You can delete your account, and everything in it, at any time.</li>
    </ul>

    <h2>What we keep</h2>
    <ul>
      <li><strong>Your account:</strong> your email address, your name if you give one, and your password. Passwords are
        scrambled (hashed) before they're saved, so nobody, including us, can read them.</li>
      <li><strong>Your calendars:</strong> what you add to them, such as people's names, dates, birth or wedding years,
        notes, holiday choices and themes.</li>
      <li><strong>A sign-in cookie:</strong> one small cookie that keeps you logged in on your device. We don't use
        cookies for tracking or advertising.</li>
    </ul>
    <p>When you import a spreadsheet, the site reads it to pull out your events and then discards the file. It isn't stored.</p>

    <h2>What we don't do</h2>
    <ul>
      <li>We don't show ads or use advertising or tracking tools.</li>
      <li>We don't sell, rent or trade your information.</li>
      <li>We don't email you newsletters or marketing. The site only sends emails you need: a password-reset link when you ask
        for one, a heads-up if your account's email address is changed, and invitations when someone shares a calendar with you.</li>
    </ul>

    <h2>Who can see your information</h2>
    <p>Your calendars are visible only to you when you're logged in, and to anyone you invite to share one. People you share
      a calendar with can see everything in it, and if you let them edit, they can change it. When you invite someone, we email
      them your name and the calendar's name. If you set up a link for your phone's calendar app, anyone who has that link can see
      the birthdays and anniversaries in it, so only share it with family. The person who runs the site can see the list of
      accounts (each account's name, email address, when it was created and last used, and how many calendars and events it has),
      so they can remove fake or robot accounts and keep the site running. They don't look inside your calendars${siteConfig.printOrdersPublic
        ? ' unless you order printed copies: then they see the calendars you order, plus the name, phone number, email, ZIP code and address you give, to print and send them' : ''}, and they can technically
      reach the database that stores them, but will only look at it if it's needed to keep the site working or fix
      a problem, or if the law requires it. They may also keep private backup copies of the database, so calendars
      can be brought back if something goes wrong; backups are kept only as long as they're useful.</p>

    <h2>Services that help run the site</h2>
    <p>Your information is handled by these companies, only as needed to run the site:</p>
    <ul>
      <li><strong>Render</strong> runs the website (servers in the United States).</li>
      <li><strong>Turso</strong> stores the database (servers in the United States).</li>
      <li><strong>Brevo</strong> sends the site's emails. It receives the recipient's email address and the message.</li>
    </ul>

    <h2>Other people's information</h2>
    <p>Family calendars include other people's names and birthdays. Please only add information that the people
      involved would be comfortable with, and remove anyone who asks you to.</p>

    <h2>Keeping it or deleting it</h2>
    <p>Your information stays until you delete it. You can delete a single calendar from its <em>Settings</em> tab,
      or your whole account from the <em>Account</em> page, which removes your account and all of your calendars
      straight away, including for anyone you've shared them with. Backup copies kept by our database provider are cleared within a few days.</p>
    <p>You can also download your events at any time as a spreadsheet file (CSV) from a calendar's <em>Settings</em> tab.</p>

    <h2>Security</h2>
    <p>The site uses a secure (HTTPS) connection, passwords are scrambled before they're stored, and each account can
      only reach its own calendars. No website can promise perfect security, so please use a password you don't use anywhere else.</p>

    <h2>Children</h2>
    <p>Accounts are meant for adults. Children under 13 shouldn't create an account. A parent can of course add a
      child's birthday to the family calendar.</p>

    <h2>Changes</h2>
    <p>If this policy changes, the new version will be posted here with a new "last updated" date.</p>

    <h2>Questions</h2>
    <p>If you have questions, or want help removing your information, contact ${contact}.</p>
  </article>`;
}

// ------------------------------------------------------------------ owner page (numbers only)

async function viewOwner() {
  let stats;
  try { stats = await api.get('/api/owner/stats'); } catch {
    app.innerHTML = '<div class="card empty"><h2>Page not found</h2><a href="#/calendars" class="btn">Back to my calendars</a></div>';
    return;
  }
  const max = Math.max(1, ...stats.byDay.map(d => d.n));
  const tile = (n, label) => `<div class="card stat"><div class="stat-n">${n.toLocaleString()}</div><div class="muted small">${label}</div></div>`;
  app.innerHTML = `
  <div class="page-head"><h1>Owner</h1><span class="muted small">Only you can see this page.</span></div>
  <div class="stats">
    ${tile(stats.users, 'accounts')}${tile(stats.users7, 'new in the last 7 days')}${tile(stats.users30, 'new in the last 30 days')}
    ${tile(stats.calendars, 'calendars')}${tile(stats.events, 'events entered')}${tile(stats.active7, 'calendars edited this week')}
  </div>
  <div class="card" style="margin-top:1rem"><h2>New accounts per day (last 30 days)</h2>
    ${stats.byDay.length ? `<div class="bars">${stats.byDay.map(d => `<div class="bar-row"><span class="small">${esc(d.day)}</span>
      <span class="bar" style="width:${(d.n / max) * 100}%"></span><span class="small">${d.n}</span></div>`).join('')}</div>`
      : '<p class="muted">No new accounts in the last 30 days.</p>'}
  </div>
  <div class="card" style="margin-top:1rem"><h2>Backups</h2>
    <p class="small">A backup is one .zip file with every account, calendar, event, theme and note on the site.
      Keep it somewhere private, since it has everyone's names and emails in it.</p>
    <p class="small muted">${stats.backups === 'off'
      ? 'Backup emails are <strong>off</strong>. To get one by email automatically, set <strong>BACKUP_EMAILS</strong> to <strong>weekly</strong> or <strong>monthly</strong> in Render → Environment.'
      : `Backup emails are <strong>on (${esc(stats.backups)})</strong>; they're sent to the owner email. To stop them, set <strong>BACKUP_EMAILS</strong> to <strong>off</strong> in Render → Environment.`}</p>
    <a class="btn btn-primary" href="/api/owner/backup" download>Download backup now</a>
  </div>
  <div class="card" style="margin-top:1rem" id="orders"><h2>Print orders</h2><p class="muted">Loading…</p></div>
  <div class="card" style="margin-top:1rem" id="accounts"><h2>Accounts</h2><p class="muted">Loading…</p></div>`;
  drawOwnerOrders();
  drawAccounts();
}

// The Owner page's account list, for spotting and removing robot sign-ups.
async function drawAccounts() {
  const box = $('#accounts');
  let users;
  try { ({ users } = await api.get('/api/owner/users')); } catch (err) { box.innerHTML = `<h2>Accounts</h2><p class="error">${esc(err.message)}</p>`; return; }
  let show = 'all';
  const when = s => {
    if (!s) return '—';
    const d = new Date(s.replace(' ', 'T') + 'Z');
    return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  };
  const idle = u => !u.calendars && !u.shared_with_them; // never made or joined a calendar
  const draw = () => {
    const list = users.filter(u => show === 'all' || (show === 'idle' && idle(u)) || (show === 'today' && Date.now() - Date.parse(u.created_at.replace(' ', 'T') + 'Z') < 86400000));
    const idleCount = users.filter(idle).length;
    box.innerHTML = `<h2>Accounts <span class="muted small">(${users.length})</span></h2>
      <p class="small muted">Robots usually sign up and then do nothing: no calendar, no events, never back.
        Odd names or email addresses are another clue. Deleting an account removes it and its calendars for good.</p>
      <div class="toolbar acct-tools">
        <div class="seg" role="group" aria-label="Show">
          <button data-show="all" class="${show === 'all' ? 'active' : ''}">All</button>
          <button data-show="today" class="${show === 'today' ? 'active' : ''}">Last 24 hours</button>
          <button data-show="idle" class="${show === 'idle' ? 'active' : ''}">No calendar (${idleCount})</button>
        </div>
        <span style="flex:1"></span>
        <button id="acsel">Select all shown</button>
        <button class="danger" id="acdel" disabled>Delete selected</button>
      </div>
      <div class="acct-wrap"><table class="acct">
        <thead><tr><th></th><th>Email / name</th><th>Signed up</th><th>Last visit</th><th>Calendars</th><th>Events</th></tr></thead>
        <tbody>${list.map(u => `<tr class="${idle(u) ? 'idle' : ''}">
          <td>${u.email.toLowerCase() === (user?.email || '').toLowerCase() ? '' : `<input type="checkbox" data-uid="${u.id}" aria-label="Select ${esc(u.email)}">`}</td>
          <td><strong>${esc(u.email)}</strong>${u.name ? `<br><span class="muted small">${esc(u.name)}</span>` : ''}</td>
          <td class="small" data-label="Signed up">${when(u.created_at)}</td><td class="small" data-label="Last visit">${when(u.last_seen_at)}</td>
          <td data-label="Calendars">${u.calendars}${u.shared_with_them ? ` <span class="muted small">+${u.shared_with_them} shared</span>` : ''}</td><td data-label="Events">${u.events}</td></tr>`).join('')
          || '<tr><td colspan="6" class="muted">No accounts here.</td></tr>'}</tbody></table></div>`;
    const boxes = () => $$('[data-uid]', box);
    const sync = () => {
      const n = boxes().filter(b => b.checked).length;
      $('#acdel', box).disabled = !n;
      $('#acdel', box).textContent = n ? `Delete selected (${n})` : 'Delete selected';
    };
    box.onchange = sync;
    $$('[data-show]', box).forEach(b => b.onclick = () => { show = b.dataset.show; draw(); });
    $('#acsel', box).onclick = () => { const all = boxes(), on = !all.every(b => b.checked); all.forEach(b => b.checked = on); sync(); };
    $('#acdel', box).onclick = async () => {
      const ids = boxes().filter(b => b.checked).map(b => Number(b.dataset.uid));
      if (!await confirmBox(`Delete <strong>${ids.length}</strong> account${ids.length === 1 ? '' : 's'} and everything in them? This can't be undone.`, 'Delete', true)) return;
      try {
        const { deleted } = await api.post('/api/owner/users/delete', { ids });
        toast(`Deleted ${deleted} account${deleted === 1 ? '' : 's'}.`);
        users = users.filter(u => !ids.includes(u.id));
        draw();
      } catch (err) { fail(err); }
    };
  };
  draw();
}

// ------------------------------------------------------------------ start

window.addEventListener('hashchange', render);
window.addEventListener('resize', debounce(() => {
  if (/^#\/c\/\d+\/(themes|print)/.test(location.hash) || location.hash === '' || location.hash === '#/') render();
}, 300));
async function loadConfig() {
  try { siteConfig = await api.get('/api/config'); } catch { /* keep defaults */ }
  const link = document.getElementById('contact-link');
  if (link && siteConfig.contactEmail) { link.href = `mailto:${siteConfig.contactEmail}`; link.hidden = false; }
}

(async () => {
  try { ({ user } = await api.get('/api/auth/me')); } catch { user = null; }
  await loadConfig();
  render();
})();
