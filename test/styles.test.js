// Guards against a broken stylesheet: a missing brace silently hides whole sections of styling.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

for (const file of ['app.css', 'calendar.css']) {
  test(`${file} braces are balanced`, () => {
    const css = fs.readFileSync(new URL(`../public/css/${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    let depth = 0;
    for (const ch of css) { depth += (ch === '{') - (ch === '}'); assert.ok(depth >= 0, 'extra closing brace'); }
    assert.equal(depth, 0, 'a block is never closed');
  });
}

test('every page section has its styling', () => {
  const css = fs.readFileSync(new URL('../public/css/app.css', import.meta.url), 'utf8');
  for (const sel of ['.ev-list', '.ev-month', '.toolbar', '.hol-grid', '.month-strip', '.tpl-grid', '.tpl .thumb',
    '.split', '.sticky', '.print-grid', '.paper', 'dialog', '#toast', '.card', '.tabs']) {
    assert.ok(new RegExp(`(^|\\n)${sel.replace(/[.#]/g, '\\$&')}\\s*[{,:]`).test(css), `missing styles for ${sel}`);
  }
});
