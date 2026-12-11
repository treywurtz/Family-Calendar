// Bring events in from the original Excel calendar workbook, or from a CSV file.
import ExcelJS from 'exceljs';
import { matchHoliday, isLeapYear } from '../public/js/lib/calendar-core.js';

const EVENT_COLUMNS = [ // [year started, name, event] for Event 1, 2 and 3 on the Inputs tab
  ['F', 'G', 'H'], ['J', 'K', 'L'], ['N', 'O', 'P'],
];

function cellText(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map(t => t.text).join('');
    if ('result' in v) return cellText(v.result);
    if (v.text) return String(v.text);
    if (v instanceof Date) return '';
    return '';
  }
  return String(v).trim();
}

function rowDate(cell, rowNumber) {
  const v = cell.value;
  const formula = v && typeof v === 'object' ? (v.formula || '') : '';
  const m = /DATE\(\s*[^,]+,\s*(\d{1,2})\s*,\s*(\d{1,2})\s*\)/i.exec(formula);
  if (m) return { month: Number(m[1]), day: Number(m[2]) };
  const result = v && typeof v === 'object' && v.result instanceof Date ? v.result : v instanceof Date ? v : null;
  if (result) return { month: result.getUTCMonth() + 1, day: result.getUTCDate() };
  // Fall back to the row's position: row 4 is January 1st, and the tab has a row for Feb 29.
  const idx = rowNumber - 4;
  if (idx < 0 || idx > 365) return null;
  const d = new Date(Date.UTC(2024, 0, 1 + idx));
  return { month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/**
 * Read the "Inputs" tab of the original calendar workbook.
 * Returns { year, weekStart, events: [...], holidays: [ids] }. Entries that are just a
 * holiday name (e.g. "Mother's Day") become built-in holidays, so their dates are
 * worked out correctly every year.
 */
export async function parseCalendarWorkbook(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.getWorksheet('Inputs');
  if (!ws) throw new Error('This workbook has no "Inputs" tab. Is it the calendar spreadsheet?');

  const yearCell = Number(cellText(ws.getCell('B3').value));
  const weekStartCell = cellText(ws.getCell('C3').value).toLowerCase();
  const events = [];
  const holidays = new Set();

  for (let r = 4; r <= ws.rowCount; r++) {
    const date = rowDate(ws.getCell(`E${r}`), r);
    if (!date) continue;
    for (const [yc, nc, ec] of EVENT_COLUMNS) {
      const name = cellText(ws.getCell(`${nc}${r}`).value);
      const type = cellText(ws.getCell(`${ec}${r}`).value);
      if (!name && !type) continue;
      const yearRaw = cellText(ws.getCell(`${yc}${r}`).value);
      const yearStarted = /^\d{4}$/.test(yearRaw) ? Number(yearRaw) : null;
      const holiday = !type && !yearStarted ? matchHoliday(name) : null;
      if (holiday) { holidays.add(holiday.id); continue; }
      events.push({ month: date.month, day: date.day, year_started: yearStarted, name, event_type: type });
    }
  }
  return {
    year: Number.isInteger(yearCell) && yearCell > 1900 ? yearCell : null,
    weekStart: weekStartCell === 'monday' ? 'monday' : weekStartCell === 'sunday' ? 'sunday' : null,
    events,
    holidays: [...holidays],
  };
}

// ---------------------------------------------------------------- CSV

export const CSV_HEADER = ['Month', 'Day', 'Year Started', 'Name', 'Event', 'Only In Year', 'Hide Number', 'In Memory'];

function parseCsv(text) {
  const rows = []; let row = []; let field = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(f => f.trim() !== ''));
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function parseEventsCsv(text) {
  const rows = parseCsv(text.replace(/^﻿/, ''));
  if (!rows.length) return [];
  const header = rows[0].map(h => h.trim().toLowerCase());
  const col = name => header.indexOf(name.toLowerCase());
  const iM = col('Month'), iD = col('Day'), iY = col('Year Started'), iN = col('Name'), iE = col('Event'),
    iO = col('Only In Year'), iH = col('Hide Number'), iM2 = col('In Memory');
  if (iM < 0 || iD < 0 || iN < 0) throw new Error('The CSV needs at least Month, Day and Name columns.');
  const out = [];
  for (const r of rows.slice(1)) {
    const mRaw = (r[iM] || '').trim().toLowerCase();
    const month = /^\d+$/.test(mRaw) ? Number(mRaw) : MONTHS.indexOf(mRaw.slice(0, 3)) + 1;
    const day = Number((r[iD] || '').trim());
    const name = (r[iN] || '').trim();
    if (!(month >= 1 && month <= 12) || !(day >= 1 && day <= 31) || !name) continue;
    const y = iY >= 0 ? (r[iY] || '').trim() : '';
    const o = iO >= 0 ? (r[iO] || '').trim() : '';
    out.push({
      month, day, name,
      event_type: iE >= 0 ? (r[iE] || '').trim() : '',
      year_started: /^\d{4}$/.test(y) ? Number(y) : null,
      only_year: /^\d{4}$/.test(o) ? Number(o) : null,
      hide_number: iH >= 0 && /^(1|y|yes|true|x)$/i.test((r[iH] || '').trim()) ? 1 : 0,
      in_memory: iM2 >= 0 && /^(1|y|yes|true|x)$/i.test((r[iM2] || '').trim()) ? 1 : 0,
    });
  }
  return out;
}

export function eventsToCsv(events) {
  const esc = v => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [CSV_HEADER.join(',')];
  for (const e of events) {
    lines.push([e.month, e.day, e.year_started, e.name, e.event_type, e.only_year, e.hide_number ? 'yes' : '', e.in_memory ? 'yes' : '']
      .map(esc).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

export function validDay(month, day) {
  const max = month === 2 ? 29 : [4, 6, 9, 11].includes(month) ? 30 : 31;
  return day >= 1 && day <= max;
}
export { isLeapYear };
