// Original SVG illustrations used to decorate calendar headers.
// Each icon draws inside a 100x100 box. `c` is the template's art colours [c1, c2, c3, c4].

const G = '#4f9a4a', G2 = '#2f7a3a', BR = '#8a5a35', W = '#ffffff', GOLD = '#f2c14e', DK = '#3b3b45';

const rot = (n, fn) => Array.from({ length: n }, (_, i) => fn((360 / n) * i, i)).join('');
const star = (cx, cy, r1, r2, n = 5) => {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI / n) * i - Math.PI / 2, r = i % 2 ? r2 : r1;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
};
const HEART = 'M50 86C24 66 8 50 12 32 16 16 38 12 50 30 62 12 84 16 88 32 92 50 76 66 50 86Z';
const heart = (fill, t = '') => `<path d="${HEART}" fill="${fill}" ${t}/>`;

export const ICONS = {
  // ---- winter
  snowflake: c => `<g stroke="${c[0]}" stroke-width="5" stroke-linecap="round" fill="none">${rot(6, a =>
    `<g transform="rotate(${a} 50 50)"><line x1="50" y1="50" x2="50" y2="10"/><polyline points="38,22 50,30 62,22"/><polyline points="42,12 50,18 58,12"/></g>`)}</g><circle cx="50" cy="50" r="6" fill="${c[0]}"/>`,
  mitten: c => `<path d="M30 70 L28 38 C27 18 52 12 60 28 L64 36 C70 30 82 34 78 46 L70 62 L70 70Z" fill="${c[0]}"/>
    <rect x="26" y="68" width="48" height="18" rx="5" fill="${c[1]}"/>
    <g fill="${W}" opacity=".85"><circle cx="40" cy="44" r="4"/><circle cx="52" cy="54" r="4"/><circle cx="44" cy="30" r="3"/></g>`,
  snowman: c => `<circle cx="50" cy="72" r="22" fill="${W}" stroke="${c[3] || '#9fb7d0'}" stroke-width="2.5"/>
    <circle cx="50" cy="38" r="16" fill="${W}" stroke="${c[3] || '#9fb7d0'}" stroke-width="2.5"/>
    <rect x="36" y="16" width="28" height="6" rx="2" fill="${DK}"/><rect x="41" y="2" width="18" height="16" rx="2" fill="${DK}"/>
    <path d="M34 50 Q50 58 66 50 L66 56 Q50 64 34 56Z" fill="${c[0]}"/><rect x="58" y="52" width="7" height="16" rx="2" fill="${c[0]}"/>
    <circle cx="44" cy="35" r="2.4" fill="${DK}"/><circle cx="56" cy="35" r="2.4" fill="${DK}"/><path d="M50 40 L62 43 L50 45Z" fill="#f08a24"/>
    <circle cx="50" cy="66" r="2.6" fill="${DK}"/><circle cx="50" cy="77" r="2.6" fill="${DK}"/>`,
  star: c => `<polygon points="${star(50, 52, 44, 19)}" fill="${c[0]}" stroke="${c[1] || c[0]}" stroke-width="3" stroke-linejoin="round"/>`,
  sparkle: c => `<path d="M50 6 C54 38 62 46 94 50 C62 54 54 62 50 94 C46 62 38 54 6 50 C38 46 46 38 50 6Z" fill="${c[0]}"/>`,
  firework: c => `<g stroke-linecap="round" stroke-width="4">${rot(12, (a, i) =>
    `<g transform="rotate(${a} 50 50)"><line x1="50" y1="38" x2="50" y2="${i % 2 ? 14 : 8}" stroke="${c[i % 3]}"/><circle cx="50" cy="${i % 2 ? 8 : 2}" r="3" fill="${c[i % 3]}" stroke="none"/></g>`)}</g>
    <circle cx="50" cy="50" r="5" fill="${c[0]}"/>`,
  mug: c => `<path d="M38 18 q-6 8 0 14 q6 6 0 14 M52 14 q-6 8 0 14 q6 6 0 14" stroke="${c[2] || '#bbb'}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
    <rect x="22" y="46" width="48" height="44" rx="8" fill="${c[0]}"/><path d="M70 56 q16 0 16 13 q0 13 -16 13" stroke="${c[0]}" stroke-width="7" fill="none"/>
    <rect x="22" y="46" width="48" height="8" rx="4" fill="${c[1]}"/>${heart(W, 'transform="translate(35 60) scale(.22)"')}`,
  // ---- love
  heart: c => heart(c[0]) + `<path d="M28 30 q4 -8 12 -6" stroke="${W}" stroke-width="4" fill="none" opacity=".6" stroke-linecap="round"/>`,
  arrowheart: c => `<line x1="8" y1="78" x2="92" y2="20" stroke="${c[2] || BR}" stroke-width="4"/>${heart(c[0], 'transform="translate(12 8) scale(.76)"')}
    <polygon points="92,20 80,22 87,30" fill="${c[2] || BR}"/><path d="M8 78 l-2 -10 M8 78 l10 0 M14 74 l-2 -10 M14 74 l10 0" stroke="${c[1]}" stroke-width="3"/>`,
  envelope: c => `<rect x="10" y="26" width="80" height="54" rx="5" fill="${c[1]}"/><polyline points="10,28 50,58 90,28" fill="none" stroke="${c[0]}" stroke-width="4"/>
    ${heart(c[0], 'transform="translate(38 46) scale(.24)"')}`,
  candyheart: c => heart(c[0]) + `<text x="50" y="57" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="20" fill="${c[1]}">XO</text>`,
  rose: c => `<path d="M50 58 L50 94" stroke="${G}" stroke-width="5"/><path d="M50 80 q-18 -10 -22 2 q14 6 22 -2Z" fill="${G}"/>
    <circle cx="50" cy="36" r="24" fill="${c[0]}"/><path d="M38 34 q12 -14 24 0 q-6 14 -16 8 q-4 -6 4 -8" stroke="${c[1]}" stroke-width="3.5" fill="none"/>`,
  // ---- spring
  shamrock: c => `<path d="M50 52 Q56 76 44 96" stroke="${c[1] || G2}" stroke-width="6" fill="none" stroke-linecap="round"/>
    ${[0, 120, 240].map(a => heart(c[0], `transform="rotate(${a} 50 50) translate(29 8) scale(.42)"`)).join('')}`,
  rainbow: c => [c[0], '#f7a541', GOLD, '#6cc070', c[1] || '#4aa3df'].map((col, i) =>
    `<path d="M${8 + i * 7} 78 A${42 - i * 7} ${42 - i * 7} 0 0 1 ${92 - i * 7} 78" stroke="${col}" stroke-width="7" fill="none"/>`).join('')
    + `<ellipse cx="18" cy="80" rx="16" ry="9" fill="${W}"/><ellipse cx="82" cy="80" rx="16" ry="9" fill="${W}"/>`,
  coin: () => `<circle cx="50" cy="50" r="36" fill="${GOLD}" stroke="#c9952c" stroke-width="5"/><circle cx="50" cy="50" r="24" fill="none" stroke="#c9952c" stroke-width="3"/>`,
  kite: c => `<polygon points="50,6 82,40 50,74 18,40" fill="${c[0]}"/><polygon points="50,6 50,74 18,40" fill="${c[1]}"/>
    <path d="M50 74 q-8 10 2 16 q10 6 0 12" stroke="${DK}" stroke-width="2" fill="none"/><path d="M44 84 l12 -4 l-2 8Z" fill="${c[2] || GOLD}"/>`,
  sprout: c => `<path d="M50 90 L50 46" stroke="${G}" stroke-width="5"/><path d="M50 56 C36 56 22 46 20 30 C36 30 48 40 50 56Z" fill="${G}"/>
    <path d="M50 48 C62 46 76 36 78 20 C62 22 52 32 50 48Z" fill="#79bf5b"/><ellipse cx="50" cy="90" rx="26" ry="7" fill="${c[1] || BR}"/>`,
  umbrella: c => `<path d="M10 50 A40 40 0 0 1 90 50 Q80 42 70 50 Q60 42 50 50 Q40 42 30 50 Q20 42 10 50Z" fill="${c[0]}"/>
    <path d="M50 10 A40 40 0 0 1 70 50 Q60 42 50 50Z" fill="${c[1]}"/><path d="M50 50 L50 84 q0 8 -8 8 q-8 0 -8 -8" stroke="${DK}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  raindrop: c => `<path d="M50 8 C50 8 22 46 22 64 A28 28 0 0 0 78 64 C78 46 50 8 50 8Z" fill="${c[1] || '#5aa9e6'}"/><path d="M36 62 q0 -10 8 -18" stroke="${W}" stroke-width="4" fill="none" opacity=".7" stroke-linecap="round"/>`,
  egg: c => `<ellipse cx="50" cy="54" rx="30" ry="38" fill="${c[0]}"/><path d="M21 50 L30 42 L40 50 L50 42 L60 50 L70 42 L79 50" stroke="${c[1]}" stroke-width="5" fill="none"/>
    <g fill="${c[2] || W}"><circle cx="40" cy="70" r="4"/><circle cx="56" cy="74" r="4"/><circle cx="50" cy="28" r="4"/></g>`,
  bunny: c => `<ellipse cx="38" cy="26" rx="9" ry="24" fill="${c[0]}"/><ellipse cx="62" cy="26" rx="9" ry="24" fill="${c[0]}"/>
    <ellipse cx="38" cy="28" rx="4" ry="16" fill="${c[1]}"/><ellipse cx="62" cy="28" rx="4" ry="16" fill="${c[1]}"/>
    <circle cx="50" cy="64" r="28" fill="${c[0]}"/><circle cx="40" cy="60" r="3.5" fill="${DK}"/><circle cx="60" cy="60" r="3.5" fill="${DK}"/>
    <ellipse cx="50" cy="70" rx="5" ry="3.5" fill="${c[1]}"/><circle cx="32" cy="72" r="5" fill="${c[1]}" opacity=".5"/><circle cx="68" cy="72" r="5" fill="${c[1]}" opacity=".5"/>`,
  tulip: c => `<path d="M50 52 L50 94" stroke="${G}" stroke-width="5"/><path d="M50 84 C34 82 26 70 24 58 C38 60 48 70 50 84Z" fill="${G}"/>
    <path d="M30 22 L40 32 L50 16 L60 32 L70 22 L70 42 A20 18 0 0 1 30 42Z" fill="${c[0]}"/>`,
  daisy: c => `<path d="M50 50 L50 96" stroke="${G}" stroke-width="5"/>${rot(10, a =>
    `<ellipse cx="50" cy="20" rx="8" ry="16" fill="${c[0]}" transform="rotate(${a} 50 38)"/>`)}<circle cx="50" cy="38" r="11" fill="${c[1] || GOLD}"/>`,
  flower: c => `${rot(5, a => `<circle cx="50" cy="26" r="17" fill="${c[0]}" transform="rotate(${a} 50 50)"/>`)}<circle cx="50" cy="50" r="13" fill="${c[1] || GOLD}"/>`,
  bee: c => `<ellipse cx="38" cy="30" rx="14" ry="18" fill="#dff1ff" opacity=".9" transform="rotate(-25 38 30)"/><ellipse cx="62" cy="30" rx="14" ry="18" fill="#dff1ff" opacity=".9" transform="rotate(25 62 30)"/>
    <ellipse cx="50" cy="60" rx="30" ry="22" fill="${GOLD}"/><path d="M38 40 L38 80 M52 38 L52 82" stroke="${DK}" stroke-width="7"/>
    <circle cx="74" cy="56" r="3" fill="${DK}"/><path d="M20 60 L10 60" stroke="${DK}" stroke-width="4"/>`,
  butterfly: c => `<ellipse cx="30" cy="34" rx="20" ry="22" fill="${c[0]}"/><ellipse cx="70" cy="34" rx="20" ry="22" fill="${c[0]}"/>
    <ellipse cx="34" cy="68" rx="14" ry="16" fill="${c[1]}"/><ellipse cx="66" cy="68" rx="14" ry="16" fill="${c[1]}"/>
    <circle cx="30" cy="34" r="7" fill="${W}" opacity=".7"/><circle cx="70" cy="34" r="7" fill="${W}" opacity=".7"/>
    <rect x="46" y="24" width="8" height="58" rx="4" fill="${DK}"/><path d="M48 24 q-6 -14 -12 -16 M52 24 q6 -14 12 -16" stroke="${DK}" stroke-width="2.5" fill="none"/>`,
  // ---- summer
  sun: c => `<g stroke="${c[1] || '#f7a541'}" stroke-width="6" stroke-linecap="round">${rot(12, a =>
    `<line x1="50" y1="12" x2="50" y2="4" transform="rotate(${a} 50 50)"/>`)}</g><circle cx="50" cy="50" r="28" fill="${c[0]}"/>
    <path d="M38 56 q12 10 24 0" stroke="${DK}" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="40" cy="44" r="3" fill="${DK}"/><circle cx="60" cy="44" r="3" fill="${DK}"/>`,
  watermelon: c => `<path d="M8 36 A42 42 0 0 0 92 36Z" fill="${G2}"/><path d="M14 36 A36 36 0 0 0 86 36Z" fill="${W}"/><path d="M18 36 A32 32 0 0 0 82 36Z" fill="${c[0]}"/>
    <g fill="${DK}"><ellipse cx="36" cy="48" rx="2.5" ry="4"/><ellipse cx="50" cy="56" rx="2.5" ry="4"/><ellipse cx="64" cy="48" rx="2.5" ry="4"/><ellipse cx="44" cy="42" rx="2" ry="3.5"/><ellipse cx="57" cy="42" rx="2" ry="3.5"/></g>`,
  necktie: c => `<polygon points="40,10 60,10 56,22 44,22" fill="${c[1]}"/><polygon points="44,22 56,22 66,80 50,94 34,80" fill="${c[0]}"/>
    <path d="M40 40 L62 52 M38 58 L64 72" stroke="${c[1]}" stroke-width="5"/>`,
  wave: c => `<path d="M4 64 C14 30 44 26 52 46 C40 42 34 54 44 62 C56 70 72 56 96 64 L96 92 L4 92Z" fill="${c[0]}"/>
    <path d="M4 76 C24 66 40 84 60 74 C76 66 86 78 96 74 L96 92 L4 92Z" fill="${c[1]}"/>`,
  shell: c => `<path d="M50 88 L14 46 A40 40 0 0 1 86 46Z" fill="${c[0]}"/><g stroke="${c[1]}" stroke-width="3" fill="none">
    <path d="M50 88 L30 22 M50 88 L50 12 M50 88 L70 22 M50 88 L18 40 M50 88 L82 40"/></g><rect x="40" y="84" width="20" height="8" rx="3" fill="${c[1]}"/>`,
  popsicle: c => `<rect x="44" y="64" width="12" height="30" rx="6" fill="#e0b885"/><path d="M28 30 A22 22 0 0 1 72 30 L72 70 L28 70Z" fill="${c[0]}"/>
    <path d="M28 46 L72 40 L72 54 L28 60Z" fill="${c[1]}"/><path d="M36 26 L36 40" stroke="${W}" stroke-width="5" opacity=".6" stroke-linecap="round"/>`,
  beachumbrella: c => `<path d="M50 30 L66 94" stroke="${DK}" stroke-width="4"/><path d="M6 44 A46 34 0 0 1 94 22 Z" fill="${c[0]}" transform="rotate(10 50 30)"/>
    <path d="M38 26 A46 34 0 0 1 64 18 L58 40Z" fill="${c[1]}" transform="rotate(10 50 30)"/><ellipse cx="50" cy="94" rx="40" ry="5" fill="#f2d49b"/>`,
  sunflower: c => `<path d="M50 54 L50 96" stroke="${G}" stroke-width="5"/><path d="M50 80 C66 78 74 68 76 58 C62 60 52 68 50 80Z" fill="${G}"/>
    ${rot(14, a => `<ellipse cx="50" cy="14" rx="7" ry="13" fill="${GOLD}" transform="rotate(${a} 50 38)"/>`)}<circle cx="50" cy="38" r="15" fill="${BR}"/>
    <g fill="#5a3a20">${[0, 1, 2, 3, 4, 5].map(i => `<circle cx="${44 + (i % 3) * 6}" cy="${33 + Math.floor(i / 3) * 8}" r="2"/>`).join('')}</g>`,
  lemon: c => `<ellipse cx="50" cy="54" rx="36" ry="28" fill="${c[0] || '#f5d33d'}"/><path d="M14 54 l-6 -2 M86 54 l6 2" stroke="${c[0] || '#f5d33d'}" stroke-width="8" stroke-linecap="round"/>
    <path d="M52 26 C58 10 78 8 84 14 C78 26 62 30 52 26Z" fill="${G}"/><path d="M34 46 q8 -8 18 -8" stroke="${W}" stroke-width="4" fill="none" opacity=".6" stroke-linecap="round"/>`,
  tent: c => `<polygon points="50,12 92,88 8,88" fill="${c[0]}"/><polygon points="50,12 66,88 34,88" fill="${c[1]}"/><polygon points="50,40 60,88 40,88" fill="${DK}" opacity=".75"/>
    <line x1="2" y1="88" x2="98" y2="88" stroke="${BR}" stroke-width="4"/>`,
  pine: () => `<rect x="45" y="78" width="10" height="16" fill="${BR}"/><polygon points="50,6 78,44 22,44" fill="${G2}"/><polygon points="50,26 84,66 16,66" fill="${G2}"/><polygon points="50,44 90,84 10,84" fill="${G2}"/>`,
  // ---- fall / school
  apple: c => `<path d="M50 30 C34 16 10 26 14 52 C18 80 36 94 50 86 C64 94 82 80 86 52 C90 26 66 16 50 30Z" fill="${c[0]}"/>
    <path d="M50 30 Q50 18 56 8" stroke="${BR}" stroke-width="4.5" fill="none" stroke-linecap="round"/><path d="M54 20 C60 8 76 8 80 12 C74 24 62 24 54 20Z" fill="${G}"/>
    <path d="M28 44 q4 -10 14 -10" stroke="${W}" stroke-width="4" fill="none" opacity=".5" stroke-linecap="round"/>`,
  pencil: c => `<g transform="rotate(45 50 50)"><rect x="40" y="2" width="20" height="14" rx="3" fill="#f3a1b6"/><rect x="40" y="14" width="20" height="6" fill="#bfc5cc"/>
    <rect x="40" y="20" width="20" height="56" fill="${c[1] || GOLD}"/><path d="M47 20 L47 76 M53 20 L53 76" stroke="${DK}" stroke-width="1" opacity=".25"/>
    <polygon points="40,76 60,76 50,98" fill="#f0d2a8"/><polygon points="46,90 54,90 50,98" fill="${DK}"/></g>`,
  book: c => `<path d="M8 24 Q30 16 50 26 L50 88 Q30 78 8 86Z" fill="${c[0]}"/><path d="M92 24 Q70 16 50 26 L50 88 Q70 78 92 86Z" fill="${c[1]}"/>
    <path d="M16 36 Q30 32 42 38 M16 48 Q30 44 42 50 M58 38 Q70 32 84 36 M58 50 Q70 44 84 48" stroke="${W}" stroke-width="2.5" fill="none" opacity=".7"/>`,
  football: () => `<ellipse cx="50" cy="50" rx="42" ry="26" fill="#8b4a26" transform="rotate(-30 50 50)"/>
    <g transform="rotate(-30 50 50)" stroke="${W}" stroke-width="3.5" stroke-linecap="round"><line x1="34" y1="50" x2="66" y2="50"/>${[38, 46, 54, 62].map(x => `<line x1="${x}" y1="44" x2="${x}" y2="56"/>`).join('')}
    <path d="M14 40 q2 10 0 20 M86 40 q-2 10 0 20" fill="none"/></g>`,
  leaf: c => `<path d="M50 94 L50 70" stroke="${BR}" stroke-width="4"/><path d="M50 72 C20 66 8 40 18 10 C40 14 64 20 74 40 C82 56 70 72 50 72Z" fill="${c[0]}" transform="rotate(20 50 50)"/>
    <path d="M50 72 C44 50 36 32 22 16" stroke="${c[1] || BR}" stroke-width="3" fill="none" transform="rotate(20 50 50)"/>`,
  maple: c => `<path d="M50 6 L58 26 L74 18 L70 38 L90 36 L80 52 L92 60 L66 66 L68 80 L52 72 L52 96 L48 96 L48 72 L32 80 L34 66 L8 60 L20 52 L10 36 L30 38 L26 18 L42 26Z" fill="${c[0]}" stroke="${c[1] || c[0]}" stroke-width="2" stroke-linejoin="round"/>`,
  acorn: c => `<path d="M30 46 L70 46 C70 72 60 88 50 94 C40 88 30 72 30 46Z" fill="${c[0] || '#c08a4e'}"/>
    <path d="M22 46 C22 26 78 26 78 46 Z" fill="${c[1] || '#7a5230'}"/><path d="M50 30 Q52 18 60 12" stroke="${c[1] || '#7a5230'}" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M30 40 L70 40 M34 34 L66 34" stroke="#5e3f24" stroke-width="2" opacity=".5"/>`,
  pumpkin: c => `<path d="M50 24 Q52 12 60 8" stroke="${G2}" stroke-width="6" fill="none" stroke-linecap="round"/>
    <ellipse cx="32" cy="58" rx="22" ry="30" fill="${c[0]}"/><ellipse cx="68" cy="58" rx="22" ry="30" fill="${c[0]}"/><ellipse cx="50" cy="58" rx="20" ry="32" fill="${c[1] || '#f59a3a'}"/>
    <path d="M60 14 C70 8 80 14 76 20" stroke="${G}" stroke-width="3" fill="none"/>`,
  jackolantern: c => ICONS.pumpkin(c) + `<g fill="${DK}"><polygon points="34,48 44,48 39,40"/><polygon points="56,48 66,48 61,40"/><path d="M30 66 L38 72 L44 66 L50 72 L56 66 L62 72 L70 66 Q50 84 30 66Z"/></g>`,
  bat: c => `<path d="M50 40 C44 40 42 46 42 50 C30 40 18 42 6 52 C16 52 20 58 20 64 C28 58 36 60 40 66 C44 62 46 60 50 62 C54 60 56 62 60 66 C64 60 72 58 80 64 C80 58 84 52 94 52 C82 42 70 40 58 50 C58 46 56 40 50 40Z" fill="${c[0] || DK}"/>
    <path d="M44 42 L42 34 L48 40 M56 42 L58 34 L52 40" fill="${c[0] || DK}" stroke="${c[0] || DK}" stroke-width="3"/>`,
  ghost: () => `<path d="M20 90 L20 44 A30 30 0 0 1 80 44 L80 90 L70 82 L60 90 L50 82 L40 90 L30 82Z" fill="${W}" stroke="#c9c9d6" stroke-width="2.5"/>
    <ellipse cx="40" cy="46" rx="4.5" ry="7" fill="${DK}"/><ellipse cx="60" cy="46" rx="4.5" ry="7" fill="${DK}"/><ellipse cx="50" cy="64" rx="6" ry="8" fill="${DK}"/>`,
  moon: c => `<path d="M64 10 A40 40 0 1 0 90 66 A32 32 0 1 1 64 10Z" fill="${c[0] || '#f6e7a6'}"/>`,
  candycorn: () => `<path d="M50 8 L80 84 Q50 96 20 84Z" fill="${W}"/><path d="M38 38 L62 38 L74 70 Q50 78 26 70Z" fill="#f59a3a"/><path d="M26 70 Q50 78 74 70 L80 84 Q50 96 20 84Z" fill="#f5cd3a"/>`,
  turkey: c => `${[c[0], c[1], c[2] || GOLD, c[1], c[0]].map((col, i) =>
    `<ellipse cx="50" cy="26" rx="10" ry="26" fill="${col}" transform="rotate(${-60 + i * 30} 50 58)"/>`).join('')}
    <circle cx="50" cy="62" r="22" fill="${BR}"/><circle cx="50" cy="40" r="12" fill="#a0693f"/><polygon points="50,42 58,46 50,50" fill="${GOLD}"/>
    <path d="M48 48 q-4 6 0 10" stroke="#d9453a" stroke-width="4" fill="none"/><circle cx="46" cy="38" r="2" fill="${DK}"/><circle cx="54" cy="38" r="2" fill="${DK}"/>
    <path d="M42 84 L40 94 M58 84 L60 94" stroke="${GOLD}" stroke-width="3"/>`,
  pie: c => `<path d="M6 54 L94 54 L84 80 L16 80Z" fill="#d7a46c"/><path d="M8 54 C8 34 92 34 92 54Z" fill="${c[0] || '#e0924a'}"/>
    <path d="M24 44 L44 52 M40 40 L60 52 M58 40 L76 50 M28 52 L44 40 M46 52 L62 40 M62 52 L76 44" stroke="#f3d3a3" stroke-width="3.5"/>
    <path d="M6 54 Q14 60 22 54 Q30 60 38 54 Q46 60 54 54 Q62 60 70 54 Q78 60 86 54 Q90 58 94 54" stroke="#f3d3a3" stroke-width="4" fill="none"/>`,
  wheat: c => `<path d="M50 96 Q50 50 52 10" stroke="${c[0] || '#d8a64a'}" stroke-width="3.5" fill="none"/>
    ${[18, 30, 42, 54, 66].map(y => `<ellipse cx="42" cy="${y}" rx="5" ry="10" fill="${c[0] || '#d8a64a'}" transform="rotate(-30 42 ${y})"/><ellipse cx="60" cy="${y}" rx="5" ry="10" fill="${c[1] || '#e7bd5f'}" transform="rotate(30 60 ${y})"/>`).join('')}
    <ellipse cx="51" cy="8" rx="4.5" ry="9" fill="${c[0] || '#d8a64a'}"/>`,
  // ---- winter holidays
  tree: c => `<rect x="44" y="80" width="12" height="14" fill="${BR}"/><polygon points="50,12 74,42 26,42" fill="${G2}"/><polygon points="50,28 82,62 18,62" fill="${G2}"/><polygon points="50,46 88,84 12,84" fill="${G2}"/>
    <polygon points="${star(50, 12, 10, 4.5)}" fill="${GOLD}"/><g>${[[40, 38, 0], [60, 52, 1], [36, 66, 2], [58, 74, 0], [72, 74, 1], [46, 56, 2]].map(([x, y, k]) =>
    `<circle cx="${x}" cy="${y}" r="4" fill="${c[k] || c[0]}"/>`).join('')}</g>`,
  ornament: c => `<path d="M50 4 q-8 0 -8 8 q0 8 8 8" stroke="#b9a15a" stroke-width="2.5" fill="none"/><rect x="42" y="16" width="16" height="10" rx="2" fill="#c8b06a"/>
    <circle cx="50" cy="60" r="34" fill="${c[0]}"/><path d="M17 54 Q50 66 83 54 L84 64 Q50 76 16 64Z" fill="${c[1]}"/>
    <path d="M30 42 q6 -12 18 -14" stroke="${W}" stroke-width="5" fill="none" opacity=".5" stroke-linecap="round"/>`,
  candycane: c => `<path d="M60 94 L60 30 A16 16 0 0 0 28 30 L28 38" stroke="${W}" stroke-width="15" fill="none" stroke-linecap="round"/>
    <path d="M60 94 L60 30 A16 16 0 0 0 28 30 L28 38" stroke="${c[0]}" stroke-width="15" fill="none" stroke-linecap="round" stroke-dasharray="9 9"/>`,
  gift: c => `<rect x="14" y="40" width="72" height="52" rx="4" fill="${c[0]}"/><rect x="8" y="28" width="84" height="16" rx="3" fill="${c[0]}"/>
    <rect x="44" y="28" width="12" height="64" fill="${c[1]}"/><path d="M50 28 C36 6 18 16 30 28Z M50 28 C64 6 82 16 70 28Z" fill="${c[1]}"/>`,
  bulb: c => `<rect x="43" y="4" width="14" height="14" rx="3" fill="#7a7f88"/><path d="M50 16 C30 34 30 62 50 74 C70 62 70 34 50 16Z" fill="${c[0]}"/>
    <path d="M42 34 q-4 10 0 20" stroke="${W}" stroke-width="4" fill="none" opacity=".5" stroke-linecap="round"/>`,
  holly: c => `<path d="M50 54 C40 30 18 28 6 40 C14 44 14 52 10 58 C24 54 40 60 50 54Z" fill="${G2}"/><path d="M50 54 C60 30 82 28 94 40 C86 44 86 52 90 58 C76 54 60 60 50 54Z" fill="${G2}"/>
    <circle cx="42" cy="60" r="9" fill="${c[0]}"/><circle cx="58" cy="60" r="9" fill="${c[0]}"/><circle cx="50" cy="72" r="9" fill="${c[0]}"/>`,
  dreidel: c => `<rect x="44" y="4" width="12" height="18" rx="3" fill="${c[1]}"/><path d="M22 22 L78 22 L78 60 L50 94 L22 60Z" fill="${c[0]}"/><path d="M50 22 L50 94 L22 60 L22 22Z" fill="${c[1]}" opacity=".55"/>
    <polygon points="${star(64, 44, 11, 6, 6)}" fill="${W}" opacity=".85"/>`,
  candle: c => `<rect x="38" y="38" width="24" height="56" rx="3" fill="${c[0]}"/><path d="M38 52 L62 46 M38 68 L62 62 M38 84 L62 78" stroke="${c[1]}" stroke-width="4"/>
    <path d="M50 10 C58 20 58 30 50 34 C42 30 42 20 50 10Z" fill="${GOLD}"/><path d="M50 20 C54 26 54 30 50 32 C46 30 46 26 50 20Z" fill="#f7a541"/>`,
  // ---- celebrations / year-round
  balloon: c => `<path d="M50 72 Q44 86 54 96" stroke="#888" stroke-width="2" fill="none"/><ellipse cx="50" cy="38" rx="26" ry="32" fill="${c[0]}"/>
    <polygon points="46,72 54,72 50,66" fill="${c[0]}"/><path d="M36 22 q4 -8 12 -8" stroke="${W}" stroke-width="5" fill="none" opacity=".55" stroke-linecap="round"/>`,
  cupcake: c => `<path d="M24 54 L76 54 L68 92 L32 92Z" fill="${c[1]}"/><path d="M34 54 L38 92 M50 54 L50 92 M66 54 L62 92" stroke="${W}" stroke-width="2.5" opacity=".6"/>
    <path d="M20 56 C14 44 26 34 34 38 C34 26 48 22 52 30 C58 22 72 26 70 38 C80 36 86 48 80 56Z" fill="${c[0]}"/><circle cx="52" cy="22" r="7" fill="#d9453a"/>
    <g fill="${GOLD}"><rect x="34" y="44" width="6" height="3" rx="1.5"/><rect x="56" y="40" width="6" height="3" rx="1.5" transform="rotate(40 59 41)"/><rect x="66" y="48" width="6" height="3" rx="1.5"/></g>`,
  confetti: c => [[14, 20, 0, 20], [70, 14, 1, -30], [40, 40, 2, 50], [84, 50, 0, 10], [20, 70, 1, -40], [56, 78, 2, 30], [76, 86, 0, -10], [34, 90, 1, 70]].map(([x, y, k, a]) =>
    `<rect x="${x}" y="${y}" width="10" height="5" rx="2" fill="${c[k] || c[0]}" transform="rotate(${a} ${x + 5} ${y + 2})"/>`).join('')
    + `<circle cx="52" cy="20" r="4" fill="${c[2] || c[0]}"/><circle cx="12" cy="46" r="4" fill="${c[0]}"/><circle cx="88" cy="30" r="4" fill="${c[1] || c[0]}"/>`,
  gradcap: c => `<polygon points="50,18 94,38 50,58 6,38" fill="${c[0] || DK}"/><path d="M26 48 L26 70 Q50 84 74 70 L74 48 L50 58Z" fill="${c[0] || DK}"/>
    <path d="M50 38 L84 46 L84 72" stroke="${c[1] || GOLD}" stroke-width="3" fill="none"/><rect x="80" y="70" width="8" height="14" rx="2" fill="${c[1] || GOLD}"/>`,
  dot: c => `<circle cx="50" cy="50" r="40" fill="${c[0]}"/>`,
  bird: c => `<ellipse cx="46" cy="58" rx="30" ry="24" fill="${c[0]}"/><circle cx="70" cy="40" r="16" fill="${c[0]}"/><polygon points="84,38 96,42 84,46" fill="${GOLD}"/>
    <circle cx="73" cy="37" r="3" fill="${DK}"/><path d="M30 52 C40 46 54 50 58 62 C46 66 36 62 30 52Z" fill="${c[1]}"/><path d="M16 56 L2 46 L6 62Z" fill="${c[0]}"/>`,
};

export function iconSvg(id, colors, attrs = '') {
  const fn = ICONS[id] || ICONS.dot;
  return `<svg viewBox="0 0 100 100" ${attrs} aria-hidden="true">${fn(colors)}</svg>`;
}
