// Draws one month page onto a canvas, matching the printed page (calendar.css) as closely
// as possible. Used to make PDFs: drawing directly works the same on every browser,
// including iPhone Safari, where "photographing" the web page lost its layout.
import { MONTH_NAMES, monthGrid, weekdayHeaders, itemsForDate, cupcakeName, hasAnniversary } from './calendar-core.js';
import { cupcakeSvg, monthCupcakes, CUPCAKE_COUNT } from './cupcakes.js';
import { holidayIconSvg, RING_SVG } from './holiday-icons.js';
import { templateById, FONTS } from './themes.js';
import { iconSvg } from './icons.js';
import { backgroundArt, coverArt, coverLayout, coverAccent } from './render.js';

const PX = 1 / 96; // one CSS pixel, in inches
const BODY_FONT = "'Nunito', 'Segoe UI', Arial, sans-serif";

const svgCache = new Map();
function svgImage(markup) {
  let svg = markup.replace(/^<svg /, '<svg xmlns="http://www.w3.org/2000/svg" ');
  if (!svgCache.has(svg)) {
    svgCache.set(svg, new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('A picture on the calendar could not be drawn.'));
      // A blob: address counts as this site's own picture in every browser, so the canvas
      // can still be saved afterwards (some Safari versions refuse after data: pictures).
      img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    }));
  }
  return svgCache.get(svg);
}

/** Makes sure every font the page needs is downloaded before drawing with it. */
export async function loadPageFonts(templateIds) {
  const loads = ['400', '600', '700'].map(w => document.fonts.load(`${w} 20px Nunito`));
  for (const id of new Set(templateIds)) {
    const fam = FONTS[templateById(id).font];
    loads.push(document.fonts.load(`400 40px ${fam}`), document.fonts.load(`700 40px ${fam}`));
  }
  await Promise.all(loads.map(p => p.catch(() => {})));
}

function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth || !line) {
        // a single very long word: break it so it can't run outside the box
        if (!line && ctx.measureText(word).width > maxWidth) {
          let part = '';
          for (const ch of word) {
            if (ctx.measureText(part + ch).width > maxWidth && part) { lines.push(part); part = ch; } else part += ch;
          }
          line = part;
        } else line = test;
      } else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  return lines;
}

/** The coloured header with theme art and the title; returns its height in canvas pixels. */
async function drawHeader(ctx, t, { month, title, scale = 1, W, u }) {
  const c = t.colors;
  const headH = 1.32 * u;
  const radius = 0.08 * u;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(0, 0, W, headH, radius) : ctx.rect(0, 0, W, headH);
  ctx.clip();
  const grad = /linear-gradient\(\s*([^,]+),\s*([^)]+)\)/.exec(c.headerBg || '');
  if (grad) {
    const g = ctx.createLinearGradient(0, 0, 0, headH);
    g.addColorStop(0, grad[1].trim()); g.addColorStop(1, grad[2].trim());
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, headH);
  } else if (c.headerBg && c.headerBg !== 'transparent') {
    ctx.fillStyle = c.headerBg; ctx.fillRect(0, 0, W, headH);
  }
  // background art (same drawing as the web page), placed like the SVG's preserveAspectRatio
  const bg = backgroundArt(t, month);
  if (bg) {
    const img = await svgImage(bg.replace(/ class="[^"]*"/, ''));
    const vbW = 1000, vbH = 140;
    if (t.layout === 'scatter') {
      ctx.globalAlpha = 0.2; ctx.drawImage(img, 0, 0, W, headH); ctx.globalAlpha = 1;
    } else {
      const s = Math.min(W / vbW, headH / vbH), dw = vbW * s, dh = vbH * s;
      const dx = (W - dw) / 2, dy = t.layout === 'border' ? headH - dh : 0;
      ctx.drawImage(img, dx, dy, dw, dh);
    }
  }
  // title
  const titleSize = 0.52 * u * scale;
  ctx.font = `normal ${titleSize}px ${FONTS[t.font]}`;
  ctx.fillStyle = c.ink;
  ctx.textAlign = 'center';
  
  const titleW = ctx.measureText(title).width;
  const m = ctx.measureText('Mg');
  const asc = m.actualBoundingBoxAscent || titleSize * 0.75, desc = m.actualBoundingBoxDescent || titleSize * 0.2;
  const lineH = titleSize * 1.1;
  let titleTop; // top of the title's line box
  if (t.layout === 'garland') titleTop = headH - 0.06 * u - lineH;
  else if (t.layout === 'border') titleTop = 0.12 * u;
  else titleTop = (headH - lineH) / 2;
  const baseline = titleTop + (lineH - (asc + desc)) / 2 + asc;
  ctx.fillText(title, W / 2, baseline);
  // picture clusters either side of the title
  if (t.layout === 'flank' || t.layout === 'scatter') {
    const sideW = (W - titleW - 2 * 0.15 * u) / 2;
    const sizes = [0.78, 1, 0.86], lifts = [0.10, 0, 0.06], gap = 0.06 * u, padB = 0.08 * u;
    const imgs = await Promise.all(t.icons.map(id => svgImage(iconSvg(id, t.art))));
    for (const side of ['left', 'right']) {
      const order = side === 'left' ? [0, 1, 2] : [2, 1, 0];
      const dims = order.map(i => sizes[i] * 0.92 * u);
      const total = dims.reduce((a, b) => a + b, 0) + gap * (dims.length - 1);
      const avail = sideW - 0.2 * u;
      const k = total > avail ? avail / total : 1; // squeeze if the title is very wide
      let x = (side === 'left' ? 0 : W - sideW) + (sideW - total * k) / 2;
      order.forEach((i, n) => {
        const d = dims[n] * k;
        const y = headH - padB - lifts[i] * (sideW - 0.2 * u) - d;
        ctx.drawImage(imgs[i], x, y, d, d);
        x += d + gap * k;
      });
    }
  }
  ctx.restore();

  return headH;
}

/**
 * @param {CanvasRenderingContext2D} ctx  canvas sized wIn×hIn inches at `dpi`
 */
export async function drawMonthPage(ctx, { year, month, calendar, events, theme, notes = '', wIn, hIn, dpi }) {
  const t = templateById(theme?.template_id);
  const c = t.colors;
  const u = dpi; // inches → canvas pixels
  const px = n => n * PX * u; // CSS pixels → canvas pixels
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, wIn * u, hIn * u);
  ctx.textBaseline = 'alphabetic';

  const W = wIn * u;
  const headH = await drawHeader(ctx, t, { month, title: `${MONTH_NAMES[month - 1]} ${year}`, W, u });

  // ---------------- grid
  const gridTop = headH + 0.08 * u, gridH = hIn * u - gridTop;
  const headRowH = 0.27 * u, rowH = (gridH - headRowH) / 6, colW = W / 7;
  const weeks = monthGrid(year, month, calendar.week_start);
  // backgrounds
  ctx.fillStyle = c.accent; ctx.fillRect(0, gridTop, W, headRowH);
  ctx.fillStyle = c.band;
  for (let w = 1; w < 6; w += 2) ctx.fillRect(0, gridTop + headRowH + w * rowH, W, rowH);
  // weekday names
  ctx.fillStyle = c.accentText; ctx.textAlign = 'left';
  ctx.font = `700 ${px(11)}px ${BODY_FONT}`;
  weekdayHeaders(calendar.week_start).forEach((d, i) => {
    ctx.fillText(d, i * colW + 0.07 * u, gridTop + headRowH / 2 + px(11) * 0.36);
  });
  // days
  const padX = 0.05 * u, padTop = 0.03 * u, padBottom = 0.04 * u;
  const cakeSize = 0.4 * u; // matches .cal-cupcake in calendar.css
  const cakes = calendar.cupcakes === 0 ? [] : await Promise.all(Array.from({ length: CUPCAKE_COUNT }, (_, n) => svgImage(cupcakeSvg(n))));
  const ringImg = calendar.rings === 0 ? null : await svgImage(RING_SVG);
  const holImgs = {};
  if (calendar.holiday_icons !== 0) {
    const ids = new Set(weeks.flat().flatMap(cell => itemsForDate(cell, events, calendar.holidays).filter(it => it.kind === 'holiday').map(it => it.id)));
    await Promise.all([...ids].filter(id => holidayIconSvg(id)).map(async id => { holImgs[id] = await svgImage(holidayIconSvg(id)); }));
  }
  const cakeOf = cakes.length ? monthCupcakes(weeks.flat()
    .map(cell => cupcakeName(itemsForDate(cell, events, calendar.holidays))).filter(n => n !== null)) : new Map();
  weeks.forEach((week, w) => week.forEach((cell, i) => {
    if (w === 5 && i >= 2) return;
    const x = i * colW, y = gridTop + headRowH + w * rowH;
    ctx.textAlign = 'left';
    ctx.font = `${cell.inMonth ? 700 : 600} ${px(11.5)}px ${BODY_FONT}`;
    ctx.fillStyle = cell.inMonth ? c.ink : '#a3a3ad';
    let numH = px(11.5) * 1.1;
    ctx.fillText(String(cell.day), x + padX, y + padTop + px(11.5) * 0.9);
    const items = itemsForDate(cell, events, calendar.holidays, { hideNumbers: !!calendar.hide_numbers });
    if (!items.length) return;
    // pictures in the top-right corner: the holiday's, the birthday cupcake, then anniversary rings (matches .cal-pics)
    const pics = [];
    const holId = calendar.holiday_icons === 0 ? null : items.find(it => it.kind === 'holiday' && holidayIconSvg(it.id))?.id;
    if (holId) pics.push(holImgs[holId]);
    const who = cakes.length ? cupcakeName(items) : null;
    if (who !== null) pics.push(cakes[cakeOf.get(who)]);
    if (ringImg && hasAnniversary(items)) pics.push(ringImg);
    if (pics.length) {
      ctx.globalAlpha = cell.inMonth ? 1 : 0.55;
      let px0 = x + colW - padX + 0.02 * u;
      for (const img of pics.reverse()) { px0 -= cakeSize; ctx.drawImage(img, px0, y + padTop - 0.01 * u, cakeSize, cakeSize); px0 -= 0.02 * u; }
      ctx.globalAlpha = 1;
      numH = Math.max(numH, cakeSize - 0.01 * u); // the events start below the pictures
    }
    // fit the events into the space under the number, shrinking the text if needed
    const boxTop = y + padTop + numH, boxH = rowH - padTop - numH - padBottom, boxW = colW - 2 * padX;
    let size = px(11), laid;
    for (let tries = 0; tries < 30; tries++) {
      laid = items.map(it => {
        ctx.font = `${it.kind === 'holiday' ? 700 : 400} ${size}px ${BODY_FONT}`;
        const halo = it.memory ? size * 0.62 : 0; // height of the "in loving memory" halo above the name
        return { it, halo, lines: wrapLines(ctx, it.text, boxW) };
      });
      const total = laid.reduce((a, l, n) => a + l.halo + l.lines.length * size * 1.18 + (n && l.halo ? 0.06 * u : 0), 0) + (laid.length - 1) * 0.03 * u;
      if (total <= boxH || size <= px(6)) break;
      size -= px(0.5);
    }
    const lh = size * 1.18;
    const total = laid.reduce((a, l, n) => a + l.halo + l.lines.length * lh + (n && l.halo ? 0.06 * u : 0), 0) + (laid.length - 1) * 0.03 * u;
    let ty = boxTop + Math.max(0, (boxH - total) / 2);
    ctx.textAlign = 'center';
    ctx.globalAlpha = cell.inMonth ? 1 : 0.55;
    for (const { it, halo, lines } of laid) {
      ctx.font = `${it.kind === 'holiday' ? 700 : 400} ${size}px ${BODY_FONT}`;
      ctx.fillStyle = it.kind === 'holiday' ? c.holiday : c.ink;
      if (halo && ty > boxTop + Math.max(0, (boxH - total) / 2) + 1) ty += 0.06 * u; // keep each halo with its own name
      if (halo) {
        // golden halo centred above the name (matches .cal-item .halo in calendar.css)
        ctx.save();
        ctx.strokeStyle = '#d4a72c'; ctx.lineWidth = size * 0.15;
        ctx.beginPath();
        ctx.ellipse(x + colW / 2, ty + size * 0.25, size * 0.575, size * 0.175, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        ty += halo;
      }
      for (const line of lines) { ctx.fillText(line, x + colW / 2, ty + lh * 0.78); ty += lh; }
      ty += 0.03 * u;
    }
    ctx.globalAlpha = 1;
  }));
  // notes box (last row, columns 3–7)
  {
    const x = 2 * colW, y = gridTop + headRowH + 5 * rowH;
    ctx.textAlign = 'left'; ctx.fillStyle = c.ink;
    ctx.font = `700 ${px(11.5)}px ${BODY_FONT}`;
    ctx.fillText('Notes', x + 0.08 * u, y + 0.04 * u + px(11.5) * 0.9);
    if (notes) {
      const boxW = 5 * colW - 0.16 * u, boxTop = y + 0.04 * u + px(11.5) * 1.3, boxH = rowH - (boxTop - y) - 0.04 * u;
      let size = px(11), lines;
      for (let tries = 0; tries < 30; tries++) {
        ctx.font = `400 ${size}px ${BODY_FONT}`;
        lines = wrapLines(ctx, notes, boxW);
        if (lines.length * size * 1.25 <= boxH || size <= px(6)) break;
        size -= px(0.5);
      }
      lines.forEach((line, n) => ctx.fillText(line, x + 0.08 * u, boxTop + n * size * 1.25 + size * 0.9));
    }
  }
  // grid lines
  ctx.strokeStyle = c.line;
  const line = (x1, y1, x2, y2, wpx) => { ctx.lineWidth = px(wpx); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
  const bottom = gridTop + gridH;
  for (let r = 1; r <= 6; r++) line(0, gridTop + headRowH + (r - 1) * rowH, W, gridTop + headRowH + (r - 1) * rowH, 1);
  for (let i = 1; i < 7; i++) {
    const x = i * colW;
    const stop = i >= 3 ? gridTop + headRowH + 5 * rowH : bottom; // no lines through the notes box
    line(x, gridTop, x, stop, 1);
  }
  const o = px(1.5) / 2;
  ctx.lineWidth = px(1.5);
  ctx.strokeRect(o, gridTop + o, W - 2 * o, gridH - 2 * o);
  ctx.restore();
}

/** The optional cover page (matches renderCoverPage / .cover-* in calendar.css). */
export async function drawCoverPage(ctx, { year, calendar, templateId, wIn, hIn, dpi }) {
  const t = templateById(templateId);
  const c = t.colors;
  const u = dpi, W = wIn * u, H = hIn * u;
  const L = coverLayout(t, calendar.title, wIn, hIn);
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.drawImage(await svgImage(coverArt(t, wIn, hIn).replace(/ class="[^"]*"/, '')), 0, 0, W, H);
  // Each line is centred on its y the way CSS centres a line-height:1 line box.
  const line = (text, centerY, sizeIn, color, maxW) => {
    let size = sizeIn * u;
    ctx.font = `normal ${size}px ${FONTS[t.font]}`;
    const w = ctx.measureText(text).width;
    if (maxW && w > maxW * u) { size *= (maxW * u) / w; ctx.font = `normal ${size}px ${FONTS[t.font]}`; }
    const m = ctx.measureText(text);
    const A = m.fontBoundingBoxAscent ?? size * 0.8, D = m.fontBoundingBoxDescent ?? size * 0.2;
    ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, W / 2, centerY * u + (A - D) / 2);
  };
  line(calendar.title, L.titleY, L.titleSize, c.ink, L.maxTextW);
  line(String(year), L.yearY, L.yearSize, coverAccent(t));
  ctx.restore();
}
