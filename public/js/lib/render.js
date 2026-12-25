// Builds the HTML for one printable month page. The same markup is used for the
// on-screen preview and for printing / saving as PDF.
import { MONTH_NAMES, monthGrid, weekdayHeaders, itemsForDate, titleScale, cupcakeName, hasAnniversary } from './calendar-core.js';
import { cupcakeSvg, monthCupcakes } from './cupcakes.js';
import { holidayIconSvg, RING_SVG } from './holiday-icons.js';
import { templateById, FONTS } from './themes.js';
import { iconSvg } from './icons.js';

export const PAPER = { // landscape page size in inches
  letter: { w: 11, h: 8.5, css: 'letter landscape', label: 'US Letter (11 × 8.5 in)' },
  legal: { w: 14, h: 8.5, css: 'legal landscape', label: 'US Legal (14 × 8.5 in)' },
  a4: { w: 11.69, h: 8.27, css: 'A4 landscape', label: 'A4 (297 × 210 mm)' },
};
export const PAGE_MARGIN = 0.35; // inches

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Small deterministic random so a month's scattered art is the same every time.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function cluster(t, side) {
  const icons = side === 'left' ? t.icons : [...t.icons].reverse();
  const sizes = [0.78, 1, 0.86];
  const lifts = [10, 0, 6];
  return icons.map((id, i) =>
    `<span class="cal-art" style="--s:${sizes[i]};--lift:${lifts[i]}%">${iconSvg(id, t.art, 'class="cal-art-svg"')}</span>`).join('');
}

function sideContent(t, side) {
  if (t.layout === 'flank' || t.layout === 'scatter') return cluster(t, side);
  return '';
}

export function backgroundArt(t, month) {
  const W = 1000, H = 140;
  if (t.layout === 'scatter') {
    const r = rng(month * 97 + t.id.length * 13);
    let out = '';
    for (let i = 0; i < 18; i++) {
      const size = 22 + r() * 22;
      const x = (i / 18) * W + r() * 30, y = r() * (H - size);
      const id = t.icons[i % t.icons.length];
      out += `<svg x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${size.toFixed(0)}" height="${size.toFixed(0)}" viewBox="0 0 100 100">${iconSvg(id, t.art).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`;
    }
    return `<svg class="cal-bg scatter" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${out}</svg>`;
  }
  if (t.layout === 'garland') {
    // Two swoops of string with the template's pictures hanging from them.
    const swoop = (x0, x1) => `M${x0} 4 Q${(x0 + x1) / 2} 64 ${x1} 4`;
    const pt = (x0, x1, tt) => {
      const cx = (x0 + x1) / 2, cy = 64;
      return { x: (1 - tt) ** 2 * x0 + 2 * (1 - tt) * tt * cx + tt ** 2 * x1, y: (1 - tt) ** 2 * 4 + 2 * (1 - tt) * tt * cy + tt ** 2 * 4 };
    };
    let out = `<path d="${swoop(0, 500)} ${swoop(500, 1000)}" stroke="#6b6b75" stroke-width="2.5" fill="none"/>`;
    let k = 0;
    for (const [x0, x1] of [[0, 500], [500, 1000]]) {
      for (const tt of [0.1, 0.26, 0.42, 0.58, 0.74, 0.9]) {
        const p = pt(x0, x1, tt), size = 40;
        const colors = [t.art[k % t.art.length], ...t.art.filter((_, j) => j !== k % t.art.length)];
        out += `<svg x="${(p.x - size / 2).toFixed(0)}" y="${(p.y - 4).toFixed(0)}" width="${size}" height="${size}" viewBox="0 0 100 100">${iconSvg(t.icons[k % t.icons.length], colors).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`;
        k++;
      }
    }
    return `<svg class="cal-bg garland" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin meet" aria-hidden="true">${out}</svg>`;
  }
  if (t.layout === 'border') {
    let out = '';
    const n = 13, size = 50;
    for (let i = 0; i < n; i++) {
      const x = 8 + i * ((W - 16 - size) / (n - 1));
      out += `<svg x="${x.toFixed(0)}" y="${H - size - 2}" width="${size}" height="${size}" viewBox="0 0 100 100">${iconSvg(t.icons[i % t.icons.length], t.art).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`;
    }
    return `<svg class="cal-bg border" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${out}</svg>`;
  }
  return '';
}

/**
 * @param {object} o
 * @param {number} o.year, o.month (1-12)
 * @param {object} o.calendar   { week_start, holidays: [ids], paper }
 * @param {Array}  o.events
 * @param {object} o.theme      { template_id }
 * @param {string} o.notes
 */
export function renderMonthPage({ year, month, calendar, events, theme, notes = '' }) {
  const t = templateById(theme?.template_id);
  const c = t.colors;
  const style = [
    `--ink:${c.ink}`, `--accent:${c.accent}`, `--accent-text:${c.accentText}`, `--band:${c.band}`,
    `--line:${c.line}`, `--holiday:${c.holiday}`, `--title-font:${FONTS[t.font]}`,
  ].join(';');
  const left = sideContent(t, 'left');
  const right = sideContent(t, 'right');

  const weeks = monthGrid(year, month, calendar.week_start);
  const head = weekdayHeaders(calendar.week_start).map(d => `<div class="cal-dow">${d}</div>`).join('');

  // each birthday this month gets its own cupcake design where possible
  const cakeOf = calendar.cupcakes === 0 ? new Map() : monthCupcakes(weeks.flat()
    .map(cell => cupcakeName(itemsForDate(cell, events, calendar.holidays))).filter(n => n !== null));
  let cells = '';
  weeks.forEach((week, w) => {
    week.forEach((cell, i) => {
      if (w === 5 && i >= 2) return; // the notes box takes the rest of the last row
      const items = itemsForDate(cell, events, calendar.holidays, { hideNumbers: !!calendar.hide_numbers });
      const cls = ['cal-day', cell.inMonth ? '' : 'other', w % 2 ? 'band' : ''].filter(Boolean).join(' ');
      const who = calendar.cupcakes === 0 ? null : cupcakeName(items);
      const hol = calendar.holiday_icons === 0 ? '' : holidayIconSvg(items.find(it => it.kind === 'holiday' && holidayIconSvg(it.id))?.id);
      const pics = (hol ? `<span class="cal-cupcake" aria-hidden="true">${hol}</span>` : '')
        + (who !== null ? `<span class="cal-cupcake" aria-hidden="true">${cupcakeSvg(cakeOf.get(who))}</span>` : '')
        + (calendar.rings !== 0 && hasAnniversary(items) ? `<span class="cal-cupcake" aria-hidden="true">${RING_SVG}</span>` : '');
      cells += `<div class="${cls}"><div class="cal-top"><div class="cal-num">${cell.day}</div>${pics ? `<div class="cal-pics">${pics}</div>` : ''}</div><div class="cal-items">${items.map(it =>
        `<div class="cal-item ${it.kind}${it.memory ? ' memory' : ''}${it.type ? ` t-${esc(it.type.replace(/[^a-z]/g, ''))}` : ''}">${it.memory ? '<span class="halo" role="img" aria-label="In loving memory"></span>' : ''}${esc(it.text)}</div>`).join('')}</div></div>`;
    });
  });
  cells += `<div class="cal-notes band"><div class="cal-notes-label">Notes</div><div class="cal-notes-text">${esc(notes)}</div></div>`;

  return `<section class="cal-page layout-${t.layout}" style="${style}" data-month="${month}">
  <header class="cal-head" style="background:${c.headerBg}">
    ${backgroundArt(t, month)}
    <div class="cal-side left">${left}</div>
    <h2 class="cal-title">${MONTH_NAMES[month - 1]} ${year}</h2>
    <div class="cal-side right">${right}</div>
  </header>
  <div class="cal-grid">${head}${cells}</div>
</section>`;
}

// ------------------------------------------------------------------ cover page
// The optional first page: the calendar's name and the year, big, with the theme's pictures.
// The art is one SVG (used as-is on screen and drawn onto the PDF canvas); the two lines of
// text are placed from coverLayout() so the web page and the PDF match.

const inner = svg => svg.replace(/^<svg[^>]*>|<\/svg>$/g, '');

/** A theme's colour for the year and frame; pale accents (meant as a background) fall back to the ink colour. */
export function coverAccent(t) {
  const hex = /^#([0-9a-f]{6})$/i.exec(t.colors.accent);
  if (!hex) return t.colors.accent;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16) / 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.62 ? t.colors.ink : t.colors.accent;
}

/** Where things go on the cover, in inches from the top-left of the printable area. */
export function coverLayout(t, title, wIn, hIn) {
  const hasIcons = t.icons.length > 0;
  return {
    frame: 0.12,
    titleY: hIn * (hasIcons ? 0.52 : 0.42),
    titleSize: 0.9 * titleScale(title),
    yearY: hIn * (hasIcons ? 0.68 : 0.6),
    yearSize: 1.15,
    maxTextW: wIn - 1.2,
  };
}

/** The cover's frame and pictures as one SVG, drawn in hundredths of an inch. */
export function coverArt(t, wIn, hIn) {
  const S = 100, W = Math.round(wIn * S), H = Math.round(hIn * S);
  const L = coverLayout(t, '', wIn, hIn), f = L.frame * S, c = t.colors;
  const icon = (id, x, y, size, colors = t.art) =>
    `<svg x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" viewBox="0 0 100 100">${inner(iconSvg(id, colors))}</svg>`;
  let out = `<rect x="${f}" y="${f}" width="${W - 2 * f}" height="${H - 2 * f}" rx="${0.16 * S}" fill="${c.band}" stroke="${coverAccent(t)}" stroke-width="${0.05 * S}"/>`;
  out += `<rect x="${f + 0.13 * S}" y="${f + 0.13 * S}" width="${W - 2 * f - 0.26 * S}" height="${H - 2 * f - 0.26 * S}" rx="${0.1 * S}" fill="none" stroke="${coverAccent(t)}" stroke-width="${0.012 * S}" opacity="0.55"/>`;
  const inW = W - 2 * f - 0.4 * S, inX = f + 0.2 * S;
  if (t.layout === 'scatter') {
    const r = rng(t.id.length * 31 + 7);
    let dots = '';
    for (let i = 0; i < 46; i++) {
      const size = 0.28 * S + r() * 0.32 * S;
      dots += icon(t.icons[i % t.icons.length], inX + r() * (inW - size), f + 0.25 * S + r() * (H - 2 * f - 0.5 * S - size), size);
    }
    out += `<g opacity="0.16">${dots}</g>`;
  }
  if (t.layout === 'garland' || t.layout === 'border') {
    const h = inW * 140 / 1000;
    const y = t.layout === 'garland' ? f + 0.18 * S : H - f - 0.16 * S - h;
    out += `<svg x="${inX}" y="${y.toFixed(1)}" width="${inW}" height="${h.toFixed(1)}" viewBox="0 0 1000 140">${inner(backgroundArt(t, 1))}</svg>`;
  }
  if (t.layout === 'flank') { // small clusters in the bottom corners
    const sizes = [0.55, 0.7, 0.6].map(k => k * S), gap = 0.05 * S, bottom = H - f - 0.3 * S;
    const total = sizes.reduce((a, b) => a + b, 0) + 2 * gap;
    for (const [x0, order] of [[f + 0.35 * S, [0, 1, 2]], [W - f - 0.35 * S - total, [2, 1, 0]]]) {
      let x = x0;
      order.forEach(i => { out += icon(t.icons[i], x, bottom - sizes[i], sizes[i]); x += sizes[i] + gap; });
    }
  }
  if (t.icons.length) { // the three pictures together above the title
    const sizes = [0.85, 1.15, 0.95].map(k => k * S), gap = 0.1 * S;
    const total = sizes.reduce((a, b) => a + b, 0) + 2 * gap;
    const bottom = (L.titleY - L.titleSize * 0.62) * S;
    let x = (W - total) / 2;
    sizes.forEach((size, i) => { out += icon(t.icons[i], x, bottom - size, size); x += size + gap; });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" class="cover-art" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="none" aria-hidden="true">${out}</svg>`;
}

export function renderCoverPage({ year, calendar, templateId }) {
  const t = templateById(templateId);
  const c = t.colors;
  const paper = PAPER[calendar.paper] || PAPER.letter;
  const wIn = paper.w - 2 * PAGE_MARGIN, hIn = paper.h - 2 * PAGE_MARGIN;
  const L = coverLayout(t, calendar.title, wIn, hIn);
  const style = [`--ink:${c.ink}`, `--accent:${coverAccent(t)}`, `--title-font:${FONTS[t.font]}`].join(';');
  return `<section class="cal-page cover" style="${style}" data-month="0">
  ${coverArt(t, wIn, hIn)}
  <div class="cover-text" style="top:${L.titleY}in;font-size:${L.titleSize.toFixed(3)}in;max-width:${L.maxTextW}in">${esc(calendar.title)}</div>
  <div class="cover-text cover-year" style="top:${L.yearY}in;font-size:${L.yearSize}in">${year}</div>
</section>`;
}

/** Shrink text in any day cell that has more events than fit, so nothing is cut off when printed. */
export function fitCellText(root) {
  for (const el of root.querySelectorAll('.cover-text')) { // a very long name: shrink to one line
    let size = parseFloat(el.style.fontSize) * 96, guard = 0;
    while (el.scrollWidth > el.clientWidth + 1 && guard++ < 40) { size *= 0.95; el.style.fontSize = `${size}px`; }
  }
  for (const box of root.querySelectorAll('.cal-day, .cal-notes')) {
    const inner = box.querySelector('.cal-items, .cal-notes-text');
    if (!inner) continue;
    inner.style.fontSize = '';
    let size = parseFloat(getComputedStyle(inner).fontSize);
    let guard = 0;
    while (box.scrollHeight > box.clientHeight + 1 && size > 6 && guard++ < 30) {
      size -= 0.5;
      inner.style.fontSize = `${size}px`;
    }
  }
}
