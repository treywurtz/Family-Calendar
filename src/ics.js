// Calendar files (.ics) that Apple Calendar, Google Calendar and Outlook understand.
// Each birthday or anniversary is written out once per year, so every year shows the
// right age ("Grandma's 78th Birthday"), weddings turn into anniversaries, and one-time
// events appear only in their year. Holidays are left out: phones already have them.
import { eventFallsOn, eventLabel, isLeapYear } from '../public/js/lib/calendar-core.js';

const pad = n => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}${pad(m)}${pad(d)}`;
function nextDay(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
const escText = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// Lines longer than 75 bytes must be folded (continued on the next line after a space).
function fold(line) {
  const out = [];
  let cur = '';
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > (out.length ? 74 : 75)) { out.push(cur); cur = ch; } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/**
 * @param {{title:string}} calendar
 * @param {Array} events
 * @param {{fromYear:number, toYear:number, siteName?:string}} range
 */
export function buildIcs(calendar, events, { fromYear, toYear }) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Family Calendar Maker//Birthdays//EN', 'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH', `X-WR-CALNAME:${escText(calendar.title)}`, 'X-WR-CALDESC:Birthdays and anniversaries from Family Calendar Maker',
    'REFRESH-INTERVAL;VALUE=DURATION:PT12H', 'X-PUBLISHED-TTL:PT12H',
  ];
  for (const ev of events) {
    for (let y = fromYear; y <= toYear; y++) {
      // Feb 29 events land on Feb 28 in other years (same rule as the printed calendar)
      const day = ev.month === 2 && ev.day === 29 && !isLeapYear(y) ? 28 : ev.day;
      if (!eventFallsOn(ev, y, ev.month, day)) continue;
      lines.push('BEGIN:VEVENT', `UID:fcm-${ev.id}-${y}@family-calendar-maker`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${ymd(y, ev.month, day)}`, `DTEND;VALUE=DATE:${nextDay(y, ev.month, day)}`,
        `SUMMARY:${escText(eventLabel(calendar.hide_numbers ? { ...ev, hide_number: 1 } : ev, y))}`, 'TRANSP:TRANSPARENT');
      if (ev.in_memory) lines.push('DESCRIPTION:In loving memory');
      lines.push('END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
