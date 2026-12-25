import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ordinal, eventLabel, monthGrid, holidaysOn, HOLIDAYS, easter, itemsForDate, DEFAULT_HOLIDAYS } from '../public/js/lib/calendar-core.js';
import { parseCalendarWorkbook, parseEventsCsv, eventsToCsv } from '../src/import.js';
import { TEMPLATES, TEMPLATE_IDS, templatesForMonth } from '../public/js/lib/themes.js';
import { ICONS } from '../public/js/lib/icons.js';

test('ordinals match the spreadsheet', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 100, 101, 111, 112].map(ordinal),
    ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '100th', '101st', '111th', '112th']);
});

test('event labels', () => {
  assert.equal(eventLabel({ name: "Sam's", event_type: 'Birthday', year_started: 1999 }, 2027), "Sam's 28th Birthday");
  assert.equal(eventLabel({ name: "Max's", event_type: 'Birthday', year_started: 2027 }, 2027), "Max's Birthday");
  assert.equal(eventLabel({ name: "Nora's", event_type: 'Birthday', year_started: null }, 2027), "Nora's Birthday");
  assert.equal(eventLabel({ name: "Nora's", event_type: 'Birthday', year_started: 1971, hide_number: 1 }, 2027), "Nora's Birthday");
});

test('grid matches the May 2027 page of the spreadsheet', () => {
  const g = monthGrid(2027, 5, 'sunday');
  assert.deepEqual(g[0].map(c => c.day), [25, 26, 27, 28, 29, 30, 1]);
  assert.deepEqual(g[5].slice(0, 2).map(c => c.day), [30, 31]);
  const m = monthGrid(2027, 5, 'monday');
  assert.equal(m[0][0].dow, 1);
});

test('31-day months never spill past the two day cells of the last row', () => {
  for (let y = 2020; y < 2060; y++) for (let mo = 1; mo <= 12; mo++) for (const ws of ['sunday', 'monday']) {
    const g = monthGrid(y, mo, ws);
    const inLastRowAfter2 = g[5].slice(2).filter(c => c.inMonth);
    assert.equal(inLastRowAfter2.length, 0, `${y}-${mo} ${ws}`);
  }
});

test('floating holidays', () => {
  const on = (y, id) => { const h = HOLIDAYS.find(x => x.id === id).date(y); return `${h.month}/${h.day}`; };
  assert.equal(on(2027, 'mothers-day'), '5/9');
  assert.equal(on(2028, 'mothers-day'), '5/14');
  assert.equal(on(2027, 'fathers-day'), '6/20');
  assert.equal(on(2027, 'thanksgiving'), '11/25');
  assert.equal(on(2028, 'thanksgiving'), '11/23');
  assert.equal(on(2027, 'memorial-day'), '5/31');
  assert.equal(on(2027, 'labor-day'), '9/6');
  assert.equal(on(2027, 'grandparents-day'), '9/12');
  assert.deepEqual(easter(2027), { month: 3, day: 28 });
  assert.deepEqual(easter(2028), { month: 4, day: 16 });
  assert.equal(holidaysOn(2027, 5, 9, DEFAULT_HOLIDAYS)[0].name, "Mother's Day");
});

test('Feb 29 events show on Feb 28 in other years', () => {
  const ev = [{ month: 2, day: 29, name: "Leap's", event_type: 'Birthday', year_started: 2000 }];
  assert.equal(itemsForDate({ year: 2027, month: 2, day: 28 }, ev, []).length, 1);
  assert.equal(itemsForDate({ year: 2028, month: 2, day: 28 }, ev, []).length, 0);
  assert.equal(itemsForDate({ year: 2028, month: 2, day: 29 }, ev, []).length, 1);
});

test('imports the original calendar workbook', async () => {
  const r = await parseCalendarWorkbook(fs.readFileSync(new URL('./fixtures/sample-calendar.xlsx', import.meta.url)));
  assert.equal(r.year, 2027);
  assert.equal(r.weekStart, 'sunday');
  assert.equal(r.events.length + 0, 69);
  assert.ok(r.holidays.includes('mothers-day') && r.holidays.includes('independence-day') && r.holidays.includes('thanksgiving'));
  const pam = r.events.find(e => e.name === "Alex's");
  assert.deepEqual(pam, { month: 1, day: 12, year_started: 1971, name: "Alex's", event_type: 'Birthday' });
});

test('CSV round trip', () => {
  const evs = [{ month: 3, day: 6, year_started: 1997, name: 'Leo, Jr\'s', event_type: 'Birthday', only_year: null, hide_number: 0, in_memory: 0 },
    { month: 7, day: 4, year_started: null, name: 'Reunion "big"', event_type: '', only_year: 2027, hide_number: 1, in_memory: 1 }];
  assert.deepEqual(parseEventsCsv(eventsToCsv(evs)), evs);
});

test('templates are valid and every month has at least four', () => {
  for (const t of TEMPLATES) for (const i of t.icons) assert.ok(ICONS[i], `${t.id} uses unknown icon ${i}`);
  assert.equal(TEMPLATE_IDS.size, TEMPLATES.length);
  for (let m = 1; m <= 12; m++) assert.ok(templatesForMonth(m).suggested.length >= 4, `month ${m}`);
});

test('a wedding turns into an anniversary the year after', () => {
  const w = { month: 6, day: 27, name: "Sam and Jamie's", event_type: 'Wedding', year_started: 2027 };
  assert.equal(eventLabel(w, 2027), "Sam and Jamie's Wedding");
  assert.equal(eventLabel(w, 2028), "Sam and Jamie's 1st Anniversary");
  assert.equal(eventLabel(w, 2052), "Sam and Jamie's 25th Anniversary");
  assert.equal(eventLabel({ ...w, hide_number: 1 }, 2030), "Sam and Jamie's Anniversary");
  assert.equal(itemsForDate({ year: 2026, month: 6, day: 27 }, [w], []).length, 0, 'not shown before the wedding');
  assert.equal(itemsForDate({ year: 2027, month: 6, day: 27 }, [w], [])[0].text, "Sam and Jamie's Wedding");
  assert.equal(eventLabel({ ...w, event_type: ' wedding ' }, 2029), "Sam and Jamie's 2nd Anniversary");
  assert.equal(eventLabel({ ...w, event_type: 'Wedding Shower' }, 2029), "Sam and Jamie's 2nd Wedding Shower", 'only the exact word Wedding converts');
});


test('people remembered with a halo are listed first on their day', () => {
  const evs = [
    { month: 12, day: 9, name: "Leo's", event_type: 'Birthday', year_started: 2016 },
    { month: 12, day: 9, name: "Grandpa Joe's", event_type: 'Birthday', year_started: 1938, in_memory: 1 },
  ];
  const items = itemsForDate({ year: 2027, month: 12, day: 9 }, evs, ['christmas']);
  assert.deepEqual(items.map(i => i.text), ["Grandpa Joe's 89th Birthday", "Leo's 11th Birthday"]);
  assert.equal(items[0].memory, true);
  const withHoliday = itemsForDate({ year: 2027, month: 12, day: 25 },
    [{ month: 12, day: 25, name: "Nan's", event_type: 'Birthday', in_memory: 1 }], ['christmas']);
  assert.deepEqual(withHoliday.map(i => i.kind), ['event', 'holiday']);
});

test('"Hide all ages" removes every number but keeps the event (weddings still say Anniversary)', async () => {
  const { itemsForDate } = await import('../public/js/lib/calendar-core.js');
  const events = [
    { month: 3, day: 4, name: "Sam's", event_type: 'Birthday', year_started: 1990 },
    { month: 3, day: 4, name: 'Ann and Bob\'s', event_type: 'Wedding', year_started: 2000 },
  ];
  const cell = { year: 2027, month: 3, day: 4 };
  assert.deepEqual(itemsForDate(cell, events, []).map(i => i.text), ["Sam's 37th Birthday", "Ann and Bob's 27th Anniversary"]);
  assert.deepEqual(itemsForDate(cell, events, [], { hideNumbers: true }).map(i => i.text), ["Sam's Birthday", "Ann and Bob's Anniversary"]);
});

test('cupcakes: only living people\'s birthdays get one, and each person always gets the same design', async () => {
  const { itemsForDate, cupcakeName } = await import('../public/js/lib/calendar-core.js');
  const { cupcakeFor, cupcakeSvg, CUPCAKE_COUNT } = await import('../public/js/lib/cupcakes.js');
  const cell = { year: 2027, month: 3, day: 4 };
  const ev = (o) => ({ month: 3, day: 4, ...o });
  assert.equal(cupcakeName(itemsForDate(cell, [ev({ name: "Sam's", event_type: 'Birthday', year_started: 1990 })], [])), "Sam's");
  assert.equal(cupcakeName(itemsForDate(cell, [ev({ name: "Ann's", event_type: 'Wedding', year_started: 2000 })], [])), null);
  assert.equal(cupcakeName(itemsForDate(cell, [ev({ name: "Grandpa's", event_type: 'Birthday', in_memory: 1 })], [])), null, 'no cupcake for someone who has passed');
  assert.equal(cupcakeName(itemsForDate(cell, [ev({ name: "Grandpa's", event_type: 'Birthday', in_memory: 1 }), ev({ name: "Kid's", event_type: 'Birthday' })], [])), "Kid's");
  assert.equal(cupcakeFor("Sam's"), cupcakeFor("Sam's"));
  const designs = new Set(["Robert's", "Megan's", "Sam's", "Ann's", "Jo's", "Pam's", "Lee's", "Max's", "Zoe's", "Eli's"].map(cupcakeFor));
  assert.ok(designs.size >= 5, 'different people get different cupcakes');
  for (let n = 0; n < CUPCAKE_COUNT; n++) {
    const svg = cupcakeSvg(n);
    assert.match(svg, /^<svg viewBox="0 0 100 100" width="100" height="100">/);
    assert.equal((svg.match(/xmlns=/g) || []).length, 0, 'the PDF drawer adds xmlns itself');
  }
});

test('cupcakes: a month\'s birthdays get different designs where possible', async () => {
  const { monthCupcakes, cupcakeFor } = await import('../public/js/lib/cupcakes.js');
  const names = ["Morgan's", "Noel's", "Oakley's", "Parker's", "Quinn's", "Reese's", "Sage's", "Uma's"];
  const m = monthCupcakes(names);
  assert.equal(new Set(m.values()).size, 8, 'eight birthdays, eight designs');
  assert.equal(m.get(names[0]), cupcakeFor(names[0]), 'the first person keeps their own design');
  assert.equal(monthCupcakes([...names, "Val's"]).size, 9, 'a ninth birthday still gets one (designs repeat after 8)');
});

test('every built-in holiday has a picture, and holiday items say which holiday they are', async () => {
  const { HOLIDAYS, itemsForDate } = await import('../public/js/lib/calendar-core.js');
  const { holidayIconSvg } = await import('../public/js/lib/holiday-icons.js');
  for (const h of HOLIDAYS) {
    const svg = holidayIconSvg(h.id);
    assert.match(svg, /^<svg viewBox="0 0 100 100" width="100" height="100">/, h.id);
    assert.ok(!svg.includes('xmlns'), 'the PDF drawer adds xmlns itself');
  }
  assert.equal(holidayIconSvg('not-a-holiday'), '');
  const items = itemsForDate({ year: 2027, month: 3, day: 17 }, [], ['st-patricks-day']);
  assert.deepEqual(items.map(i => i.id), ['st-patricks-day']);
});

test('wedding rings go on anniversaries and weddings (not birthdays, not "in loving memory")', async () => {
  const { itemsForDate, hasAnniversary } = await import('../public/js/lib/calendar-core.js');
  const { RING_SVG } = await import('../public/js/lib/holiday-icons.js');
  const cell = { year: 2027, month: 6, day: 1 };
  const ev = o => ({ month: 6, day: 1, ...o });
  assert.equal(hasAnniversary(itemsForDate(cell, [ev({ name: 'Ann and Bob\'s', event_type: 'Wedding', year_started: 2000 })], [])), true);
  assert.equal(hasAnniversary(itemsForDate(cell, [ev({ name: 'Ann and Bob\'s', event_type: 'Wedding', year_started: 2027 })], [])), true, 'the wedding year itself');
  assert.equal(hasAnniversary(itemsForDate(cell, [ev({ name: 'Mom and Dad\'s', event_type: 'Anniversary', year_started: 1990 })], [])), true);
  assert.equal(hasAnniversary(itemsForDate(cell, [ev({ name: 'Sam\'s', event_type: 'Birthday' })], [])), false);
  assert.equal(hasAnniversary(itemsForDate(cell, [ev({ name: 'Gran and Pop\'s', event_type: 'Anniversary', in_memory: 1 })], [])), false);
  assert.match(RING_SVG, /^<svg viewBox="0 0 100 100" width="100" height="100">/);
  assert.ok(!RING_SVG.includes('xmlns'));
});
