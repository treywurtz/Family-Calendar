import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs } from '../src/ics.js';

const unfold = s => s.replace(/\r\n /g, '');

test('calendar file: right age each year, weddings, one-time and leap-day events', () => {
  const ics = unfold(buildIcs({ title: 'Our Family, 2027' }, [
    { id: 1, month: 1, day: 12, name: "Pam's", event_type: 'Birthday', year_started: 1971 },
    { id: 2, month: 6, day: 27, name: "Sam and Jamie's", event_type: 'Wedding', year_started: 2027 },
    { id: 3, month: 7, day: 20, name: 'Family Reunion', event_type: '', only_year: 2028 },
    { id: 4, month: 2, day: 29, name: "Leap's", event_type: 'Birthday', year_started: 2000 },
    { id: 5, month: 12, day: 9, name: "Grandpa Joe's", event_type: 'Birthday', year_started: 1938, in_memory: 1 },
  ], { fromYear: 2027, toYear: 2029 }));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.trim().endsWith('END:VCALENDAR'));
  assert.match(ics, /X-WR-CALNAME:Our Family\\, 2027/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270112\r\nDTEND;VALUE=DATE:20270113\r\nSUMMARY:Pam's 56th Birthday/);
  assert.match(ics, /SUMMARY:Pam's 58th Birthday/);
  assert.match(ics, /SUMMARY:Sam and Jamie's Wedding/);
  assert.match(ics, /SUMMARY:Sam and Jamie's 1st Anniversary/);
  assert.equal((ics.match(/Family Reunion/g) || []).length, 1, 'one-time event only in its year');
  assert.match(ics, /DTSTART;VALUE=DATE:20270228\r\nDTEND;VALUE=DATE:20270301\r\nSUMMARY:Leap's 27th/);
  assert.match(ics, /DTSTART;VALUE=DATE:20280229/);
  assert.match(ics, /SUMMARY:Grandpa Joe's 89th Birthday\r\nTRANSP:TRANSPARENT\r\nDESCRIPTION:In loving memory/);
  const raw = buildIcs({ title: 'x'.repeat(200) }, [], { fromYear: 2027, toYear: 2027 });
  assert.ok(raw.split('\r\n').every(l => Buffer.byteLength(l) <= 75), 'long lines are folded');
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 3 + 3 + 1 + 3 + 3);
});

test('phone calendar follows "Hide all ages"', () => {
  const ev = [{ month: 3, day: 4, name: "Sam's", event_type: 'Birthday', year_started: 1990 }];
  const shown = buildIcs({ title: 'T' }, ev, { fromYear: 2027, toYear: 2027 });
  const hidden = buildIcs({ title: 'T', hide_numbers: 1 }, ev, { fromYear: 2027, toYear: 2027 });
  assert.match(shown, /SUMMARY:Sam's 37th Birthday/);
  assert.match(hidden, /SUMMARY:Sam's Birthday/);
});
