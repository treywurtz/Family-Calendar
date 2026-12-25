// Little cupcakes for birthdays: 8 colorful designs drawn as SVG (viewBox 0 0 100 100).
// Each person always gets the same one (picked from their name), so it doesn't change
// from year to year, and different people get different ones.

const DESIGNS = [
  // wrapper, wrapper stripes, frosting, frosting shade, topper
  { wrap: '#e94b6a', stripe: '#c2334f', frost: '#ffd1dc', shade: '#f4a6ba', top: 'cherry', style: 'swirl' },
  { wrap: '#3b82c4', stripe: '#2b67a1', frost: '#fff4d6', shade: '#f2ddb0', top: 'sprinkles', style: 'swirl' },
  { wrap: '#2fa36b', stripe: '#218154', frost: '#f6d1ff', shade: '#dfa7ef', top: 'candle', style: 'dome' },
  { wrap: '#f29d38', stripe: '#d27f1c', frost: '#7a4a2b', shade: '#5c3519', top: 'sprinkles', style: 'swirl' },
  { wrap: '#8c5bd6', stripe: '#6f40b8', frost: '#c9f1ff', shade: '#9fdcf2', top: 'heart', style: 'dome' },
  { wrap: '#f05a9b', stripe: '#cf3f7e', frost: '#fffbf2', shade: '#efe3cc', top: 'strawberry', style: 'swirl' },
  { wrap: '#19a7a0', stripe: '#108680', frost: '#ffe27a', shade: '#f2c94c', top: 'star', style: 'dome' },
  { wrap: '#d9483b', stripe: '#b53328', frost: '#d6f5c9', shade: '#a9e096', top: 'candle', style: 'swirl' },
];
export const CUPCAKE_COUNT = DESIGNS.length;

const SPRINKLE_COLORS = ['#e94b6a', '#3b82c4', '#2fa36b', '#f2c94c', '#8c5bd6', '#ff8a3d'];

function topper(kind) {
  switch (kind) {
    case 'cherry':
      return '<path d="M50 22 C52 14 57 9 63 6" stroke="#4a7a2a" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
        + '<circle cx="50" cy="25" r="7" fill="#d1182f"/><circle cx="47.5" cy="22.5" r="2" fill="#ff8a96"/>';
    case 'candle':
      return '<rect x="46.5" y="10" width="7" height="18" rx="1.5" fill="#ffffff" stroke="#e3e3ea" stroke-width="1"/>'
        + '<path d="M46.5 14 l7 3 M46.5 20 l7 3" stroke="#e94b6a" stroke-width="2"/>'
        + '<path d="M50 2 C54 6 54 9 50 10.5 C46 9 46 6 50 2 Z" fill="#ffb627"/><path d="M50 5 C51.8 7 51.8 8.5 50 9.4 C48.2 8.5 48.2 7 50 5 Z" fill="#fff3b0"/>';
    case 'heart':
      return '<path d="M50 30 C44 25 38 21 38 15.5 C38 11.5 41 9 44.5 9 C47 9 49 10.5 50 12.5 C51 10.5 53 9 55.5 9 C59 9 62 11.5 62 15.5 C62 21 56 25 50 30 Z" fill="#e94b6a"/>'
        + '<circle cx="44.5" cy="14" r="2" fill="#ffb3c1"/>';
    case 'strawberry':
      return '<path d="M50 31 C42 28 39 21 41 16 C43 12 57 12 59 16 C61 21 58 28 50 31 Z" fill="#e5383b"/>'
        + '<path d="M42 15 L46 10 L50 13 L54 10 L58 15 Z" fill="#3c9a3c"/>'
        + '<g fill="#ffe08a"><circle cx="46" cy="19" r="1"/><circle cx="54" cy="19" r="1"/><circle cx="50" cy="23" r="1"/><circle cx="46.5" cy="25" r="1"/><circle cx="53.5" cy="25" r="1"/></g>';
    case 'star':
      return '<path d="M50 6 L54.4 15.5 L64.7 16.6 L57 23.6 L59.1 33.8 L50 28.6 L40.9 33.8 L43 23.6 L35.3 16.6 L45.6 15.5 Z" fill="#ffb627" stroke="#e08e00" stroke-width="1.2" stroke-linejoin="round"/>';
    default: return '';
  }
}

function sprinkles(seed, top = 34, bottom = 52) {
  let s = seed * 9301 + 49297, out = '';
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 14; i++) {
    const x = 28 + rnd() * 44, y = top + rnd() * (bottom - top), a = Math.round(rnd() * 180);
    out += `<rect x="${(x - 2.6).toFixed(1)}" y="${(y - 0.9).toFixed(1)}" width="5.2" height="1.8" rx="0.9" fill="${SPRINKLE_COLORS[i % SPRINKLE_COLORS.length]}" transform="rotate(${a} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
  }
  return out;
}

/** The SVG for cupcake design `n` (0–7). */
export function cupcakeSvg(n) {
  const d = DESIGNS[((n % DESIGNS.length) + DESIGNS.length) % DESIGNS.length];
  // the paper wrapper: a trapezoid with pleats
  let wrapper = `<path d="M24 58 L76 58 L69 96 L31 96 Z" fill="${d.wrap}"/>`;
  for (let i = 1; i < 7; i++) {
    const xt = 24 + i * (52 / 7), xb = 31 + i * (38 / 7);
    wrapper += `<path d="M${xt.toFixed(1)} 58 L${xb.toFixed(1)} 96" stroke="${d.stripe}" stroke-width="2.2"/>`;
  }
  wrapper += '<path d="M24 58 L76 58" stroke="rgba(0,0,0,.12)" stroke-width="2"/>';
  // the frosting
  const frosting = d.style === 'swirl'
    ? `<path d="M18 60 C14 52 20 45 28 46 C26 38 34 32 42 35 C44 27 56 27 58 35 C66 32 74 38 72 46 C80 45 86 52 82 60 Z" fill="${d.frost}"/>`
      + `<path d="M22 56 C34 52 66 52 78 56 M30 46 C42 43 58 43 70 46 M40 37 C46 35 54 35 60 37" stroke="${d.shade}" stroke-width="3" fill="none" stroke-linecap="round"/>`
    : `<path d="M17 60 C15 40 33 28 50 28 C67 28 85 40 83 60 C80 64 76 58 72 62 C68 66 64 59 60 63 C56 67 52 60 50 63 C48 60 44 67 40 63 C36 59 32 66 28 62 C24 58 20 64 17 60 Z" fill="${d.frost}"/>`
      + `<path d="M30 40 C38 35 46 34 52 34" stroke="#ffffff" stroke-width="3.2" fill="none" stroke-linecap="round" opacity=".7"/>`;
  const extra = d.top === 'sprinkles' ? sprinkles(n + 3) : '';
  const topY = d.top === 'sprinkles' ? '' : topper(d.top);
  return `<svg viewBox="0 0 100 100" width="100" height="100">${wrapper}${frosting}${extra}${topY}</svg>`;
}

/** Which design a person gets: the same one every year, picked from their name. */
export function cupcakeFor(name) {
  let h = 0;
  for (const ch of String(name || '').toLowerCase()) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % DESIGNS.length;
}

/**
 * Designs for one month's birthdays, given the names in date order: each person gets their own
 * design when it's free, otherwise the next unused one, so a month's cupcakes aren't all the same.
 */
export function monthCupcakes(names) {
  const used = new Set(), out = new Map();
  for (const name of names) {
    if (out.has(name)) continue;
    let n = cupcakeFor(name);
    if (used.size < DESIGNS.length) while (used.has(n)) n = (n + 1) % DESIGNS.length;
    used.add(n); out.set(name, n);
  }
  return out;
}
