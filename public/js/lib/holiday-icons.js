// A small picture for each built-in holiday, drawn like the birthday cupcakes (viewBox 0 0 100 100)
// and shown at the same size in the same corner of the day's box.

const FLAG = `<rect x="18" y="14" width="5" height="80" rx="2" fill="#8a6a45"/>
  <path d="M23 18 H86 V60 H23 Z" fill="#ffffff"/>
  <g fill="#c8102e"><rect x="23" y="18" width="63" height="6"/><rect x="23" y="30" width="63" height="6"/><rect x="23" y="42" width="63" height="6"/><rect x="23" y="54" width="63" height="6"/></g>
  <rect x="23" y="18" width="28" height="24" fill="#1f3c88"/>
  <g fill="#fff"><circle cx="29" cy="24" r="1.8"/><circle cx="37" cy="24" r="1.8"/><circle cx="45" cy="24" r="1.8"/><circle cx="33" cy="30" r="1.8"/><circle cx="41" cy="30" r="1.8"/><circle cx="29" cy="36" r="1.8"/><circle cx="37" cy="36" r="1.8"/><circle cx="45" cy="36" r="1.8"/></g>`;

const clock = forward => `<circle cx="50" cy="54" r="32" fill="#ffffff" stroke="#3b82c4" stroke-width="6"/>
  <g stroke="#3b82c4" stroke-width="3" stroke-linecap="round"><path d="M50 27 v5 M50 76 v5 M23 54 h5 M72 54 h5"/></g>
  <path d="M50 54 V37 M50 54 L62 61" stroke="#1d2b4f" stroke-width="5" stroke-linecap="round"/>
  <circle cx="50" cy="54" r="3.5" fill="#1d2b4f"/>
  ${forward
    ? '<path d="M66 14 C80 18 89 28 91 40" stroke="#2fa36b" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M84 38 L91 46 L97 36 Z" fill="#2fa36b"/>'
    : '<path d="M34 14 C20 18 11 28 9 40" stroke="#f29d38" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M16 38 L9 46 L3 36 Z" fill="#f29d38"/>'}`;

const ICONS = {
  'new-years-day': `<path d="M20 90 L44 34 L66 56 Z" fill="#8c5bd6"/><path d="M27 74 L52 47 M34 58 L60 52" stroke="#f2c94c" stroke-width="5"/>
    <g fill="#e94b6a"><circle cx="70" cy="22" r="4"/><circle cx="84" cy="40" r="3.5"/></g><g fill="#3b82c4"><circle cx="56" cy="14" r="3"/><circle cx="88" cy="20" r="3"/></g>
    <g fill="#2fa36b"><rect x="72" y="52" width="9" height="4" rx="2" transform="rotate(30 76 54)"/><rect x="64" y="34" width="9" height="4" rx="2" transform="rotate(-25 68 36)"/></g>
    <path d="M78 28 C84 24 90 28 92 32" stroke="#f29d38" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
  'mlk-day': `<path d="M18 58 C30 40 48 36 60 42 C66 30 78 26 88 30 C80 34 76 40 76 46 C84 50 86 60 80 66 C66 76 40 78 24 70 L10 74 L18 64 Z" fill="#ffffff" stroke="#9aa6b8" stroke-width="3" stroke-linejoin="round"/>
    <path d="M40 54 C48 48 58 48 66 54" stroke="#9aa6b8" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="80" cy="36" r="2.4" fill="#1d2b4f"/>
    <path d="M88 32 L96 30 L89 36 Z" fill="#f29d38"/><path d="M58 76 C60 84 66 88 72 86" stroke="#2fa36b" stroke-width="3.5" fill="none" stroke-linecap="round"/><ellipse cx="74" cy="84" rx="5" ry="3" fill="#2fa36b"/>`,
  'groundhog-day': `<ellipse cx="50" cy="86" rx="40" ry="10" fill="#6b4a2b"/><path d="M26 86 C24 50 36 32 50 32 C64 32 76 50 74 86 Z" fill="#a57548"/>
    <ellipse cx="50" cy="60" rx="15" ry="16" fill="#d9b48a"/><circle cx="34" cy="36" r="6" fill="#a57548"/><circle cx="66" cy="36" r="6" fill="#a57548"/>
    <circle cx="42" cy="46" r="3.4" fill="#1d2b4f"/><circle cx="58" cy="46" r="3.4" fill="#1d2b4f"/><ellipse cx="50" cy="54" rx="4.5" ry="3.2" fill="#4a2f1a"/>
    <rect x="46" y="58" width="8" height="7" rx="1.5" fill="#ffffff"/>`,
  'valentines-day': `<path d="M50 88 C30 72 12 58 12 38 C12 24 22 14 34 14 C42 14 47 19 50 25 C53 19 58 14 66 14 C78 14 88 24 88 38 C88 58 70 72 50 88 Z" fill="#e5383b"/>
    <path d="M26 32 C28 26 32 24 36 24" stroke="#ff9aa2" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  'presidents-day': `<rect x="30" y="12" width="40" height="56" rx="3" fill="#1d2b4f"/><rect x="30" y="52" width="40" height="9" fill="#c8102e"/>
    <ellipse cx="50" cy="72" rx="40" ry="9" fill="#1d2b4f"/><path d="M42 22 L44.6 27.4 L50.5 28 L46 31.8 L47.4 37.6 L42 34.6 L36.6 37.6 L38 31.8 L33.5 28 L39.4 27.4 Z" fill="#f2c94c"/>`,
  'dst-start': clock(true),
  'st-patricks-day': `<path d="M50 50 C54 64 58 78 70 92" stroke="#2e7d32" stroke-width="6" fill="none" stroke-linecap="round"/>
    <g transform="translate(50 47)"><g transform="rotate(-45)"><path d="M0 0 C-5 -5 -21 -12 -21 -26 C-21 -36 -9 -40 0 -30 C9 -40 21 -36 21 -26 C21 -12 5 -5 0 0 Z" fill="#43b04a"/><path d="M0 -3 L0 -27" stroke="#a8e6a1" stroke-width="2.2" stroke-linecap="round" opacity=".85"/></g><g transform="rotate(45)"><path d="M0 0 C-5 -5 -21 -12 -21 -26 C-21 -36 -9 -40 0 -30 C9 -40 21 -36 21 -26 C21 -12 5 -5 0 0 Z" fill="#3aa142"/><path d="M0 -3 L0 -27" stroke="#a8e6a1" stroke-width="2.2" stroke-linecap="round" opacity=".85"/></g><g transform="rotate(135)"><path d="M0 0 C-5 -5 -21 -12 -21 -26 C-21 -36 -9 -40 0 -30 C9 -40 21 -36 21 -26 C21 -12 5 -5 0 0 Z" fill="#43b04a"/><path d="M0 -3 L0 -27" stroke="#a8e6a1" stroke-width="2.2" stroke-linecap="round" opacity=".85"/></g><g transform="rotate(225)"><path d="M0 0 C-5 -5 -21 -12 -21 -26 C-21 -36 -9 -40 0 -30 C9 -40 21 -36 21 -26 C21 -12 5 -5 0 0 Z" fill="#3aa142"/><path d="M0 -3 L0 -27" stroke="#a8e6a1" stroke-width="2.2" stroke-linecap="round" opacity=".85"/></g><circle r="4.5" fill="#2e7d32"/></g>`,
  'april-fools-day': `<path d="M50 40 C40 20 22 14 10 22 C24 26 30 36 30 48 Z" fill="#e94b6a"/><path d="M50 40 C60 20 78 14 90 22 C76 26 70 36 70 48 Z" fill="#3b82c4"/>
    <path d="M50 40 C46 22 50 10 56 6 C58 20 58 30 52 42 Z" fill="#f2c94c"/><circle cx="10" cy="22" r="6" fill="#f2c94c"/><circle cx="90" cy="22" r="6" fill="#f2c94c"/><circle cx="57" cy="6" r="5" fill="#e94b6a"/>
    <path d="M26 46 Q50 40 74 46 L72 56 Q50 50 28 56 Z" fill="#8c5bd6"/><circle cx="50" cy="72" r="20" fill="#ffd9b0"/>
    <circle cx="43" cy="68" r="2.6" fill="#1d2b4f"/><circle cx="57" cy="68" r="2.6" fill="#1d2b4f"/><path d="M40 76 Q50 86 60 76" stroke="#1d2b4f" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  'good-friday': `<rect x="44" y="10" width="12" height="82" rx="2" fill="#8a5a33"/><rect x="24" y="30" width="52" height="12" rx="2" fill="#8a5a33"/>
    <path d="M48 14 V88 M28 34 H72" stroke="#a8784f" stroke-width="2"/><path d="M30 92 C40 84 60 84 70 92 Z" fill="#7fbf6a"/>`,
  'easter': `<path d="M50 8 C72 8 86 40 86 60 C86 80 70 94 50 94 C30 94 14 80 14 60 C14 40 28 8 50 8 Z" fill="#c9f1ff"/>
    <path d="M17 50 Q33 40 50 50 Q67 60 83 50 L85 60 Q67 70 50 60 Q33 50 15 60 Z" fill="#f05a9b"/>
    <path d="M18 74 L28 66 L38 74 L50 66 L62 74 L72 66 L82 74" stroke="#8c5bd6" stroke-width="5" fill="none" stroke-linejoin="round"/>
    <g fill="#f2c94c"><circle cx="38" cy="28" r="4"/><circle cx="56" cy="22" r="4"/><circle cx="64" cy="36" r="4"/><circle cx="44" cy="40" r="3"/></g>`,
  'earth-day': `<circle cx="50" cy="50" r="40" fill="#3b82c4"/>
    <path d="M24 30 C34 26 40 30 38 38 C36 46 44 48 42 56 C40 64 30 62 28 54 C26 46 18 42 24 30 Z" fill="#3cae4a"/>
    <path d="M58 16 C68 18 80 26 84 38 C76 40 70 36 64 40 C58 44 52 38 54 30 C56 24 52 20 58 16 Z" fill="#3cae4a"/>
    <path d="M56 62 C64 58 74 62 74 70 C72 78 62 84 56 80 C50 76 50 66 56 62 Z" fill="#3cae4a"/>
    <path d="M28 24 C34 18 42 14 50 14" stroke="#9fd0ff" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  'cinco-de-mayo': `<g transform="rotate(-25 34 50)"><ellipse cx="34" cy="34" rx="16" ry="20" fill="#e94b6a"/><path d="M20 30 Q34 24 48 30 M19 40 Q34 34 49 40" stroke="#f2c94c" stroke-width="4" fill="none"/><rect x="31" y="52" width="6" height="36" rx="3" fill="#8a5a33"/></g>
    <g transform="rotate(25 66 50)"><ellipse cx="66" cy="34" rx="16" ry="20" fill="#2fa36b"/><path d="M52 30 Q66 24 80 30 M51 40 Q66 34 81 40" stroke="#ffffff" stroke-width="4" fill="none"/><rect x="63" y="52" width="6" height="36" rx="3" fill="#8a5a33"/></g>`,
  'mothers-day': `<path d="M50 92 V56 M50 72 C40 66 32 66 26 70 M50 66 C60 60 68 60 74 64" stroke="#3c9a3c" stroke-width="4" fill="none" stroke-linecap="round"/>
    <ellipse cx="30" cy="70" rx="7" ry="4" fill="#3c9a3c" transform="rotate(-20 30 70)"/><ellipse cx="70" cy="64" rx="7" ry="4" fill="#3c9a3c" transform="rotate(20 70 64)"/>
    <g fill="#f05a9b"><circle cx="50" cy="22" r="10"/><circle cx="64" cy="32" r="10"/><circle cx="59" cy="48" r="10"/><circle cx="41" cy="48" r="10"/><circle cx="36" cy="32" r="10"/></g>
    <circle cx="50" cy="37" r="9" fill="#ffd166"/>`,
  'memorial-day': FLAG + '<path d="M60 70 C56 76 56 84 62 88 C68 84 68 76 64 70 Z" fill="#e5383b"/><circle cx="62" cy="78" r="2.4" fill="#1d2b4f"/>',
  'flag-day': FLAG,
  'fathers-day': `<path d="M40 12 H60 L56 24 H44 Z" fill="#1f3c88"/><path d="M44 24 H56 L66 74 L50 92 L34 74 Z" fill="#3b82c4"/>
    <path d="M47 32 L60 46 M44 46 L63 64 M40 62 L54 78" stroke="#f2c94c" stroke-width="5" stroke-linecap="round"/>
    <path d="M30 12 L40 12 L44 24 M70 12 L60 12 L56 24" stroke="#d6dbe5" stroke-width="3" fill="none"/>`,
  'juneteenth': `<path d="M50 10 L56 34 L80 22 L66 44 L92 50 L66 56 L80 78 L56 66 L50 90 L44 66 L20 78 L34 56 L8 50 L34 44 L20 22 L44 34 Z" fill="#c8102e"/>
    <path d="M50 30 L54.7 41.6 L67 42.6 L57.6 50.6 L60.5 62.6 L50 56 L39.5 62.6 L42.4 50.6 L33 42.6 L45.3 41.6 Z" fill="#ffffff"/>
    <circle cx="50" cy="50" r="38" fill="none" stroke="#1f3c88" stroke-width="3" stroke-dasharray="6 6"/>`,
  'independence-day': `<g stroke-linecap="round" stroke-width="5">
    <path d="M50 50 L50 14 M50 50 L75 25 M50 50 L86 50 M50 50 L75 75 M50 50 L50 86 M50 50 L25 75 M50 50 L14 50 M50 50 L25 25" stroke="#c8102e"/>
    <path d="M50 50 L64 18 M50 50 L82 36 M50 50 L82 64 M50 50 L64 82 M50 50 L36 82 M50 50 L18 64 M50 50 L18 36 M50 50 L36 18" stroke="#1f3c88" stroke-width="4"/></g>
    <g fill="#f2c94c"><circle cx="50" cy="10" r="4"/><circle cx="78" cy="22" r="4"/><circle cx="90" cy="50" r="4"/><circle cx="78" cy="78" r="4"/><circle cx="50" cy="90" r="4"/><circle cx="22" cy="78" r="4"/><circle cx="10" cy="50" r="4"/><circle cx="22" cy="22" r="4"/></g>
    <circle cx="50" cy="50" r="7" fill="#ffffff" stroke="#f2c94c" stroke-width="3"/>`,
  'labor-day': `<path d="M14 66 C14 38 30 24 50 24 C70 24 86 38 86 66 Z" fill="#f2c94c"/><rect x="8" y="64" width="84" height="12" rx="6" fill="#e0a800"/>
    <path d="M44 26 H56 V64 H44 Z" fill="#e0a800"/><path d="M26 44 C30 36 36 32 42 30" stroke="#fff3b0" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  'grandparents-day': `<circle cx="28" cy="56" r="18" fill="#c9f1ff" stroke="#6b4a2b" stroke-width="6"/><circle cx="72" cy="56" r="18" fill="#c9f1ff" stroke="#6b4a2b" stroke-width="6"/>
    <path d="M46 54 Q50 48 54 54" stroke="#6b4a2b" stroke-width="6" fill="none"/><path d="M10 52 L4 42 M90 52 L96 42" stroke="#6b4a2b" stroke-width="6" stroke-linecap="round"/>
    <path d="M20 50 L26 46 M64 50 L70 46" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>
    <path d="M50 16 C46 10 38 12 40 18 C41 22 50 28 50 28 C50 28 59 22 60 18 C62 12 54 10 50 16 Z" fill="#e94b6a"/>`,
  'columbus-day': `<path d="M16 64 H84 L74 82 H26 Z" fill="#8a5a33"/><rect x="48" y="12" width="4" height="54" fill="#6b4a2b"/>
    <path d="M52 16 C70 22 74 40 70 56 H52 Z" fill="#ffffff" stroke="#d6dbe5" stroke-width="2"/><path d="M48 22 C34 28 30 44 34 56 H48 Z" fill="#ffffff" stroke="#d6dbe5" stroke-width="2"/>
    <path d="M52 12 L64 8 L52 4 Z" fill="#c8102e"/><path d="M8 88 Q20 82 32 88 T56 88 T80 88 T96 88" stroke="#3b82c4" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  'halloween': `<path d="M52 20 C52 12 58 8 64 8" stroke="#3c7a2a" stroke-width="6" fill="none" stroke-linecap="round"/>
    <ellipse cx="50" cy="58" rx="40" ry="34" fill="#f28c28"/><path d="M50 24 C40 34 40 82 50 92 M50 24 C60 34 60 82 50 92 M30 30 C20 44 20 74 30 88 M70 30 C80 44 80 74 70 88" stroke="#d9711a" stroke-width="3" fill="none"/>
    <path d="M30 48 L40 40 L44 52 Z M70 48 L60 40 L56 52 Z" fill="#3b2a1a"/><path d="M28 66 Q50 80 72 66 L66 74 L58 70 L50 78 L42 70 L34 74 Z" fill="#3b2a1a"/>`,
  'dst-end': clock(false),
  'veterans-day': `<path d="M34 8 H66 L58 44 H42 Z" fill="#c8102e"/><path d="M42 8 H58 L54 44 H46 Z" fill="#ffffff"/><path d="M47 8 H53 L51.5 44 H48.5 Z" fill="#1f3c88"/>
    <circle cx="50" cy="66" r="24" fill="#f2c94c" stroke="#d29b00" stroke-width="4"/>
    <path d="M50 50 L54.7 61.6 L67 62.6 L57.6 70.6 L60.5 82.6 L50 76 L39.5 82.6 L42.4 70.6 L33 62.6 L45.3 61.6 Z" fill="#d29b00"/>`,
  'thanksgiving': `<g><path d="M50 60 C20 60 8 40 14 22 C24 30 30 40 50 52 Z" fill="#c8102e"/><path d="M50 60 C24 50 22 24 34 10 C40 22 42 36 50 52 Z" fill="#f29d38"/>
    <path d="M50 60 C40 40 44 16 50 6 C56 16 60 40 50 60 Z" fill="#f2c94c"/><path d="M50 60 C76 50 78 24 66 10 C60 22 58 36 50 52 Z" fill="#f29d38"/><path d="M50 60 C80 60 92 40 86 22 C76 30 70 40 50 52 Z" fill="#c8102e"/></g>
    <ellipse cx="50" cy="68" rx="22" ry="22" fill="#8a5a33"/><circle cx="50" cy="44" r="12" fill="#a57548"/>
    <circle cx="46" cy="42" r="2.2" fill="#1d2b4f"/><circle cx="54" cy="42" r="2.2" fill="#1d2b4f"/><path d="M47 47 L53 47 L50 53 Z" fill="#f2c94c"/><path d="M53 49 C56 52 56 56 53 58" stroke="#e5383b" stroke-width="3.5" fill="none" stroke-linecap="round"/>
    <path d="M40 90 V96 M60 90 V96" stroke="#f29d38" stroke-width="4" stroke-linecap="round"/>`,
  'christmas-eve': `<path d="M34 10 H66 V58 C66 58 70 74 58 84 C46 94 22 92 18 80 C14 68 30 66 34 60 Z" fill="#c8102e"/>
    <rect x="30" y="8" width="40" height="16" rx="4" fill="#ffffff"/><path d="M34 60 L66 58" stroke="#ffffff" stroke-width="0"/>
    <g fill="#ffffff"><circle cx="44" cy="38" r="3"/><circle cx="56" cy="46" r="3"/><circle cx="44" cy="54" r="3"/></g>
    <path d="M18 80 C24 74 32 76 34 82" stroke="#2fa36b" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  'christmas': `<path d="M50 10 L72 40 H60 L80 64 H64 L84 86 H16 L36 64 H20 L40 40 H28 Z" fill="#2f7d32"/>
    <rect x="44" y="86" width="12" height="10" fill="#8a5a33"/>
    <path d="M50 4 L52.6 9.4 L58.5 10 L54 13.8 L55.4 19.6 L50 16.6 L44.6 19.6 L46 13.8 L41.5 10 L47.4 9.4 Z" fill="#f2c94c"/>
    <g><circle cx="44" cy="38" r="3.5" fill="#e5383b"/><circle cx="58" cy="54" r="3.5" fill="#f2c94c"/><circle cx="40" cy="62" r="3.5" fill="#3b82c4"/><circle cx="62" cy="76" r="3.5" fill="#e5383b"/><circle cx="34" cy="80" r="3.5" fill="#f2c94c"/><circle cx="52" cy="70" r="3.5" fill="#8c5bd6"/></g>`,
  'new-years-eve': `<g transform="rotate(-14 34 54)"><path d="M22 14 H46 L44 40 C42 50 26 50 24 40 Z" fill="#fff3b0" stroke="#c9a227" stroke-width="3"/><path d="M24 26 H44 L43 40 C41 47 27 47 25 40 Z" fill="#f2c94c"/><rect x="32" y="48" width="4" height="30" fill="#c9a227"/><rect x="24" y="78" width="20" height="5" rx="2.5" fill="#c9a227"/></g>
    <g transform="rotate(14 66 54)"><path d="M54 14 H78 L76 40 C74 50 58 50 56 40 Z" fill="#fff3b0" stroke="#c9a227" stroke-width="3"/><path d="M56 26 H76 L75 40 C73 47 59 47 57 40 Z" fill="#f2c94c"/><rect x="64" y="48" width="4" height="30" fill="#c9a227"/><rect x="56" y="78" width="20" height="5" rx="2.5" fill="#c9a227"/></g>
    <g fill="#8c5bd6"><circle cx="50" cy="8" r="3"/></g><g fill="#e94b6a"><circle cx="40" cy="4" r="2.4"/><circle cx="60" cy="5" r="2.4"/></g>`,
};

/** The picture for a holiday, or '' if it has none. */
export function holidayIconSvg(id) {
  const body = ICONS[id];
  return body ? `<svg viewBox="0 0 100 100" width="100" height="100">${body}</svg>` : '';
}
export const HOLIDAY_ICON_IDS = Object.keys(ICONS);

/** Two gold wedding rings, one with a diamond: shown on anniversaries (and weddings) like the birthday cupcakes. */
export const RING_SVG = `<svg viewBox="0 0 100 100" width="100" height="100">
  <circle cx="38" cy="60" r="22" fill="none" stroke="#c9961a" stroke-width="9"/>
  <circle cx="38" cy="60" r="22" fill="none" stroke="#f2c94c" stroke-width="5"/>
  <circle cx="62" cy="58" r="22" fill="none" stroke="#c9961a" stroke-width="9"/>
  <circle cx="62" cy="58" r="22" fill="none" stroke="#f2c94c" stroke-width="5"/>
  <path d="M20 48 A22 22 0 0 1 38 38" stroke="#c9961a" stroke-width="9" fill="none"/>
  <path d="M20 48 A22 22 0 0 1 38 38" stroke="#f2c94c" stroke-width="5" fill="none"/>
  <path d="M50 70 A22 22 0 0 1 44 80" stroke="#fff6d6" stroke-width="2" fill="none" opacity=".8"/>
  <path d="M30 44 A18 18 0 0 1 40 40" stroke="#fff6d6" stroke-width="2" fill="none" opacity=".8"/>
  <path d="M62 36 L52 26 L56 18 H68 L72 26 Z" fill="#bfe9ff" stroke="#6fb6d9" stroke-width="2" stroke-linejoin="round"/>
  <path d="M52 26 H72 M56 18 L62 36 L68 18" stroke="#6fb6d9" stroke-width="1.5" fill="none"/>
  <path d="M58 21 L60 23" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
  <g fill="#ffd166"><path d="M84 18 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z"/><path d="M80 40 l1.2 3 l3 1.2 l-3 1.2 l-1.2 3 l-1.2 -3 l-3 -1.2 l3 -1.2 Z"/></g>
</svg>`.replace(/\n\s*/g, '');
