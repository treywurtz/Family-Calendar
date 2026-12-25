// Core calendar logic, ported from the original Excel workbook.
// Pure functions with no browser or server dependencies, shared by both.

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function daysInMonth(year, month) { // month 1-12
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}
export function isLeapYear(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
function weekday(year, month, day) { return new Date(Date.UTC(year, month - 1, day)).getUTCDay(); }

/** 1 -> "1st", 22 -> "22nd", 13 -> "13th" (same rules as the spreadsheet's AA/AB/AC columns). */
export function ordinal(n) {
  const mod100 = n % 100, mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return n + (['th', 'st', 'nd', 'rd'][mod10] || 'th');
}

/**
 * The number shown for an event in a given calendar year.
 * Matches the spreadsheet: blank Year Started -> no number; started this year -> no number.
 */
export function eventNumber(event, calendarYear) {
  if (event.hide_number) return null;
  if (event.year_started === null || event.year_started === undefined || event.year_started === '') return null;
  const n = calendarYear - Number(event.year_started);
  return n > 0 ? n : null;
}

/** Any event typed as "Wedding" turns into an anniversary in the years after. */
export function isWedding(event) {
  return /^wedding$/i.test((event.event_type || '').trim());
}

/** "Sam's 28th Birthday", "Max's Birthday", "Family Reunion". */
export function eventLabel(event, calendarYear) {
  const n = eventNumber(event, calendarYear);
  // A wedding shows as "Wedding" in its own year, then "1st Anniversary", "2nd Anniversary"...
  const type = isWedding(event) && event.year_started && calendarYear > Number(event.year_started)
    ? 'Anniversary' : event.event_type;
  return [event.name, n ? ordinal(n) : '', type].map(s => (s || '').trim()).filter(Boolean).join(' ');
}

/** Does a recurring event fall on this date? Feb 29 events show on Feb 28 in non-leap years. */
export function eventFallsOn(event, year, month, day) {
  if (event.only_year && Number(event.only_year) !== year) return false;
  if (isWedding(event) && event.year_started && year < Number(event.year_started)) return false; // not yet
  if (event.month !== month) return false;
  if (event.day === day) return true;
  if (event.month === 2 && event.day === 29 && day === 28 && !isLeapYear(year)) return true;
  return false;
}

// ---------------------------------------------------------------- holidays
// Holidays are calculated for each year, so floating ones (Mother's Day,
// Thanksgiving...) always land on the right date. The spreadsheet typed these
// in as fixed dates, which only worked for one year.

function nthWeekday(year, month, dow, n) { // n-th (1-based) weekday of month
  const first = weekday(year, month, 1);
  return 1 + ((dow - first + 7) % 7) + (n - 1) * 7;
}
function lastWeekday(year, month, dow) {
  const last = daysInMonth(year, month);
  return last - ((weekday(year, month, last) - dow + 7) % 7);
}
export function easter(year) { // Anonymous Gregorian algorithm
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}
const fixed = (month, day) => () => ({ month, day });
const nth = (month, dow, n) => y => ({ month, day: nthWeekday(y, month, dow, n) });
const last = (month, dow) => y => ({ month, day: lastWeekday(y, month, dow) });
const fromEaster = offset => y => {
  const e = easter(y); const d = new Date(Date.UTC(y, e.month - 1, e.day + offset));
  return { month: d.getUTCMonth() + 1, day: d.getUTCDate() };
};

// `aliases` lets the spreadsheet import recognise holidays typed in by hand.
export const HOLIDAYS = [
  { id: 'new-years-day', name: "New Year's Day", date: fixed(1, 1), def: true },
  { id: 'mlk-day', name: 'Martin Luther King Jr. Day', date: nth(1, 1, 3) },
  { id: 'groundhog-day', name: 'Groundhog Day', date: fixed(2, 2) },
  { id: 'valentines-day', name: "Valentine's Day", date: fixed(2, 14), def: true },
  { id: 'presidents-day', name: "Presidents' Day", date: nth(2, 1, 3) },
  { id: 'dst-start', name: 'Daylight Saving Time Begins', date: nth(3, 0, 2) },
  { id: 'st-patricks-day', name: "St. Patrick's Day", date: fixed(3, 17), def: true },
  { id: 'april-fools-day', name: "April Fools' Day", date: fixed(4, 1), def: true, aliases: ["april fool's day"] },
  { id: 'good-friday', name: 'Good Friday', date: fromEaster(-2) },
  { id: 'easter', name: 'Easter', date: fromEaster(0), def: true, aliases: ['easter sunday'] },
  { id: 'earth-day', name: 'Earth Day', date: fixed(4, 22) },
  { id: 'cinco-de-mayo', name: 'Cinco de Mayo', date: fixed(5, 5) },
  { id: 'mothers-day', name: "Mother's Day", date: nth(5, 0, 2), def: true },
  { id: 'memorial-day', name: 'Memorial Day', date: last(5, 1) },
  { id: 'flag-day', name: 'Flag Day', date: fixed(6, 14) },
  { id: 'fathers-day', name: "Father's Day", date: nth(6, 0, 3), def: true },
  { id: 'juneteenth', name: 'Juneteenth', date: fixed(6, 19) },
  { id: 'independence-day', name: 'Independence Day', date: fixed(7, 4), def: true, aliases: ['july 4th', 'fourth of july', '4th of july'] },
  { id: 'labor-day', name: 'Labor Day', date: nth(9, 1, 1) },
  { id: 'grandparents-day', name: 'Grandparents Day', date: y => ({ month: 9, day: nthWeekday(y, 9, 1, 1) + 6 }) },
  { id: 'columbus-day', name: "Columbus Day / Indigenous Peoples' Day", date: nth(10, 1, 2) },
  { id: 'halloween', name: 'Halloween', date: fixed(10, 31), def: true },
  { id: 'dst-end', name: 'Daylight Saving Time Ends', date: nth(11, 0, 1) },
  { id: 'veterans-day', name: 'Veterans Day', date: fixed(11, 11) },
  { id: 'thanksgiving', name: 'Thanksgiving', date: nth(11, 4, 4), def: true, aliases: ['thanksgiving day'] },
  { id: 'christmas-eve', name: 'Christmas Eve', date: fixed(12, 24), def: true },
  { id: 'christmas', name: 'Christmas Day', date: fixed(12, 25), def: true, aliases: ['christmas'] },
  { id: 'new-years-eve', name: "New Year's Eve", date: fixed(12, 31), def: true },
];
export const DEFAULT_HOLIDAYS = HOLIDAYS.filter(h => h.def).map(h => h.id);
const HOLIDAY_IDS = new Set(HOLIDAYS.map(h => h.id));
export const isHolidayId = id => HOLIDAY_IDS.has(id);

/** Find a built-in holiday by name, e.g. "Mother's Day" or "July 4th" (curly quotes and case ignored). */
export function matchHoliday(text) {
  const norm = s => s.toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim();
  const t = norm(text || '');
  if (!t) return null;
  return HOLIDAYS.find(h => norm(h.name) === t || (h.aliases || []).includes(t)) || null;
}

export function holidaysOn(year, month, day, enabledIds) {
  const enabled = new Set(enabledIds);
  return HOLIDAYS.filter(h => {
    if (!enabled.has(h.id)) return false;
    const d = h.date(year);
    return d.month === month && d.day === day;
  });
}

/** Long titles (e.g. a family name on the cover) are drawn smaller so they fit. */
export const titleScale = text => Math.max(0.5, Math.min(1, 16 / Math.max(1, String(text).length)));

// ---------------------------------------------------------------- month grid

/**
 * Six weeks of dates for a month page, the same as the spreadsheet's
 * DaysAndWeeks formula. Days from the neighbouring months are included and marked.
 */
export function monthGrid(year, month, weekStart = 'sunday') {
  const startDow = weekStart === 'monday' ? 1 : 0;
  const offset = (weekday(year, month, 1) - startDow + 7) % 7;
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.UTC(year, month - 1, 1 - offset + w * 7 + i));
      week.push({
        year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(),
        dow: d.getUTCDay(), inMonth: d.getUTCMonth() + 1 === month,
      });
    }
    weeks.push(week);
  }
  return weeks;
}

export function weekdayHeaders(weekStart = 'sunday') {
  return weekStart === 'monday' ? [...DAY_NAMES.slice(1), DAY_NAMES[0]] : DAY_NAMES.slice();
}

/**
 * Everything to print in one day cell. People remembered with a halo come first, so their
 * halo sits at the top of the box, clearly above their own name; then holidays, then
 * everyone else.
 */
/** The person whose birthday gets a cupcake in this day's box (a living person's birthday), or null. */
export function cupcakeName(items) {
  const b = items.find(it => it.kind === 'event' && !it.memory && /^birthday$/i.test((it.type || '').trim()));
  return b ? b.name || b.text : null;
}

/** Does this day's box get wedding rings? (an anniversary or wedding, not one marked "in loving memory") */
export function hasAnniversary(items) {
  return items.some(it => it.kind === 'event' && !it.memory && /^(anniversary|wedding)$/i.test((it.type || '').trim()));
}

export function itemsForDate(cell, events, enabledHolidays, { hideNumbers = false } = {}) {
  const memorial = [], others = [];
  for (const ev of events) {
    if (eventFallsOn(ev, cell.year, cell.month, cell.day)) {
      const text = eventLabel(hideNumbers ? { ...ev, hide_number: 1 } : ev, cell.year);
      const item = { kind: 'event', type: (ev.event_type || '').toLowerCase(), text, memory: !!ev.in_memory, name: ev.name || '' };
      (item.memory ? memorial : others).push(item);
    }
  }
  const holidays = holidaysOn(cell.year, cell.month, cell.day, enabledHolidays).map(h => ({ kind: 'holiday', text: h.name, id: h.id }));
  return [...memorial, ...holidays, ...others];
}
