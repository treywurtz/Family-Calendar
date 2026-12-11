// Builds the HTML for one printable month page. The same markup is used for the
// on-screen preview and for printing / saving as PDF.
import { MONTH_NAMES, monthGrid, weekdayHeaders, itemsForDate, coverEntries, titleScale } from './calendar-core.js';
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

  let cells = '';
  weeks.forEach((week, w) => {
    week.forEach((cell, i) => {
      if (w === 5 && i >= 2) return; // the notes box takes the rest of the last row
      const items = itemsForDate(cell, events, calendar.holidays);
      const cls = ['cal-day', cell.inMonth ? '' : 'other', w % 2 ? 'band' : ''].filter(Boolean).join(' ');
      cells += `<div class="${cls}"><div class="cal-num">${cell.day}</div><div class="cal-items">${items.map(it =>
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

/**
 * Optional first page: the calendar's name and year with theme art, and every birthday and
 * anniversary listed month by month.
 */
export function renderCoverPage({ year, calendar, events, templateId }) {
  const t = templateById(templateId);
  const c = t.colors;
  const style = [
    `--ink:${c.ink}`, `--accent:${c.accent}`, `--accent-text:${c.accentText}`, `--band:${c.band}`,
    `--line:${c.line}`, `--holiday:${c.holiday}`, `--title-font:${FONTS[t.font]}`,
  ].join(';');
  const months = coverEntries(year, events).map(({ month, items }) => `<div class="cover-month">
    <div class="cover-mname">${MONTH_NAMES[month - 1]}</div>
    <div class="cover-list">${items.length ? items.map(it => `<div class="cover-item"><b>${it.day}</b>${it.memory
      ? '<span class="halo" role="img" aria-label="In loving memory"></span>' : ''}${esc(it.text)}</div>`).join('') : '<div class="cover-none">—</div>'}</div>
  </div>`).join('');
  return `<section class="cal-page cover layout-${t.layout}" style="${style}" data-month="0">
  <header class="cal-head" style="background:${c.headerBg}">
    ${backgroundArt(t, 1)}
    <div class="cal-side left">${sideContent(t, 'left')}</div>
    <h2 class="cal-title" style="font-size:${(0.52 * titleScale(calendar.title)).toFixed(3)}in">${esc(calendar.title)}</h2>
    <div class="cal-side right">${sideContent(t, 'right')}</div>
  </header>
  <div class="cover-sub">${year} · Birthdays &amp; Anniversaries</div>
  <div class="cover-grid">${months}</div>
</section>`;
}

/** Shrink text in any day cell that has more events than fit, so nothing is cut off when printed. */
export function fitCellText(root) {
  for (const box of root.querySelectorAll('.cal-day, .cal-notes, .cover-month')) {
    const inner = box.querySelector('.cal-items, .cal-notes-text, .cover-list');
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
