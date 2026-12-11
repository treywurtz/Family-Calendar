// Calendar templates. Each month has a handful that fit what the month is known for;
// any template can be used for any month. Colours, title font, header layout and art
// all come from the template, so switching templates restyles the whole page.
//
// layout: how the header art is arranged
//   flank   – a cluster of pictures either side of the title (like the original spreadsheet)
//   scatter – pictures sprinkled faintly behind the title, plus the side clusters
//   garland – a string of pictures hanging across the top
//   border  – a row of small pictures along the bottom of the header
//   plain   – no pictures

export const FONTS = {
  fredoka: "'Fredoka', 'Trebuchet MS', sans-serif",
  playfair: "'Playfair Display', Georgia, serif",
  lora: "'Lora', Georgia, serif",
  pacifico: "'Pacifico', 'Brush Script MT', cursive",
  dancing: "'Dancing Script', 'Brush Script MT', cursive",
  lobster: "'Lobster', Georgia, serif",
  amatic: "'Amatic SC', 'Arial Narrow', sans-serif",
  christmas: "'Mountains of Christmas', Georgia, serif",
  creepster: "'Creepster', Impact, sans-serif",
  righteous: "'Righteous', 'Trebuchet MS', sans-serif",
  patrick: "'Patrick Hand', 'Comic Sans MS', cursive",
  baloo: "'Baloo 2', 'Trebuchet MS', sans-serif",
};

const T = (id, name, months, font, layout, icons, art, colors) => ({
  id, name, months, font, layout, icons, art,
  colors: {
    ink: '#2b2b33', accent: art[0], accentText: '#ffffff', band: '#f4f4f6', line: '#2b2b33',
    holiday: art[0], headerBg: 'transparent', ...colors,
  },
});

export const TEMPLATES = [
  // ---------------- January
  T('winter-wonderland', 'Winter Wonderland', [1, 12, 2], 'playfair', 'scatter', ['snowflake', 'snowflake', 'snowflake'],
    ['#5b9bd5', '#a8d0f0', '#3a6ea5', '#cfe3f5'], { ink: '#24476b', band: '#eef5fc', line: '#4d6f91', headerBg: 'linear-gradient(#f3f9ff,#ffffff)' }),
  T('new-year-sparkle', 'New Year Sparkle', [1, 12], 'playfair', 'scatter', ['firework', 'sparkle', 'star'],
    ['#d4a72c', '#e9c46a', '#b58a1b', '#1f2a44'], { ink: '#1f2a44', accent: '#1f2a44', band: '#f7f3e6', line: '#1f2a44', holiday: '#9a7412' }),
  T('cozy-mittens', 'Cozy Mittens', [1, 2, 12], 'patrick', 'flank', ['mitten', 'mug', 'mitten'],
    ['#c0392b', '#f4e3c7', '#9a8478', '#8fb3d1'], { ink: '#7b2a20', band: '#fbf1e4', line: '#7b2a20' }),
  T('snowman-fun', 'Snowman Fun', [1, 2, 12], 'fredoka', 'flank', ['snowman', 'snowflake', 'snowman'],
    ['#e4572e', '#9fd0ef', '#3d7ab8', '#9fb7d0'], { ink: '#2f5f8f', accent: '#3d7ab8', band: '#eef6fc', line: '#3d7ab8', holiday: '#c2451f' }),
  T('winter-birds', 'Winter Birds', [1, 2], 'lora', 'flank', ['bird', 'holly', 'bird'],
    ['#c43c3c', '#7a2b2b', '#3e6e4e', '#cfd8dc'], { ink: '#3e4a52', accent: '#3e6e4e', band: '#f1f5f2', line: '#3e4a52', holiday: '#a52a2a' }),

  // ---------------- February
  T('sweetheart', 'Sweetheart', [2], 'pacifico', 'scatter', ['heart', 'heart', 'heart'],
    ['#e63946', '#ff8fa3', '#c9184a', '#ffd6de'], { ink: '#a4133c', band: '#fff0f3', line: '#a4133c' }),
  T('be-mine', 'Be Mine', [2], 'lobster', 'flank', ['arrowheart', 'heart', 'arrowheart'],
    ['#d62839', '#f7a1b0', '#8c5a3c', '#ffd6de'], { ink: '#8d1b2b', band: '#fdf0f2', line: '#8d1b2b' }),
  T('love-letters', 'Love Letters', [2], 'dancing', 'flank', ['envelope', 'rose', 'envelope'],
    ['#c9184a', '#fde2e4', '#8a5a44', '#fff'], { ink: '#7d1538', accent: '#b5446e', band: '#fbeff3', line: '#7d1538' }),
  T('candy-hearts', 'Candy Hearts', [2], 'fredoka', 'border', ['candyheart', 'candyheart', 'candyheart'],
    ['#ff9ebb', '#ffffff', '#b8e0d2', '#fde68a'], { ink: '#c2185b', accent: '#e86a92', band: '#fff3f7', line: '#c2185b', holiday: '#c2185b' }),

  // ---------------- March
  T('lucky-clover', 'Lucky Clover', [3], 'lobster', 'scatter', ['shamrock', 'shamrock', 'shamrock'],
    ['#2e9e4f', '#1d6b33', '#7cc576', '#e3f4e1'], { ink: '#1d6b33', band: '#e8f5e4', line: '#1d6b33' }),
  T('pot-of-gold', 'Pot of Gold', [3], 'fredoka', 'flank', ['rainbow', 'coin', 'shamrock'],
    ['#e63946', '#4aa3df', '#2e9e4f', '#f2c14e'], { ink: '#1d6b33', accent: '#2e9e4f', band: '#eef8ec', line: '#1d6b33', holiday: '#1d7a3a' }),
  T('kite-day', 'Kite Day', [3, 4], 'patrick', 'flank', ['kite', 'kite', 'kite'],
    ['#ef476f', '#ffd166', '#118ab2', '#06d6a0'], { ink: '#0b5f7d', accent: '#118ab2', band: '#eef8fb', line: '#0b5f7d', holiday: '#d03562' }),
  T('spring-sprouts', 'Spring Sprouts', [3, 4], 'amatic', 'border', ['sprout', 'sprout', 'sprout'],
    ['#6aa84f', '#8a5a35', '#b6d7a8', '#f3e5c0'], { ink: '#38761d', band: '#f1f8ec', line: '#38761d' }),

  // ---------------- April
  T('april-showers', 'April Showers', [4], 'fredoka', 'scatter', ['umbrella', 'raindrop', 'raindrop'],
    ['#7b6cf6', '#5aa9e6', '#ffd166', '#dbe9f6'], { ink: '#3d348b', accent: '#5aa9e6', band: '#eef5fc', line: '#3d348b', holiday: '#5a4fd1' }),
  T('easter-eggs', 'Easter Eggs', [4, 3], 'baloo', 'flank', ['egg', 'bunny', 'egg'],
    ['#b9a5f0', '#ffb3c6', '#fff3b0', '#c1f0d8'], { ink: '#6247aa', accent: '#9c89e3', band: '#f6f2ff', line: '#6247aa', holiday: '#7a5cc7' }),
  T('tulip-garden', 'Tulip Garden', [4, 5], 'dancing', 'border', ['tulip', 'tulip', 'tulip'],
    ['#ef5d8f', '#f6a6c0', '#ffd166', '#6aa84f'], { ink: '#9c2758', accent: '#e05285', band: '#fdf0f5', line: '#9c2758' }),
  T('spring-bunnies', 'Spring Bunnies', [4], 'patrick', 'flank', ['bunny', 'flower', 'bunny'],
    ['#efe6dd', '#f7a8b8', '#ffd166', '#a3d9a5'], { ink: '#6b4e3d', accent: '#8fbf8f', band: '#f4faf2', line: '#6b4e3d', holiday: '#c25b78' }),

  // ---------------- May
  T('flower-garden', 'Flower Garden', [5, 4, 6], 'lora', 'flank', ['daisy', 'tulip', 'daisy'],
    ['#ff8fab', '#ffd166', '#f15bb5', '#9bf6ff'], { ink: '#2b2b33', accent: '#7fb069', band: '#e7f2df', line: '#2b2b33', holiday: '#c7306e' }),
  T('mothers-bouquet', 'Mother\'s Bouquet', [5], 'dancing', 'flank', ['rose', 'tulip', 'rose'],
    ['#e5739b', '#f8c8d8', '#b05f86', '#fff'], { ink: '#8e3b62', accent: '#c96b94', band: '#fcf1f6', line: '#8e3b62' }),
  T('busy-bees', 'Busy Bees', [5, 6], 'fredoka', 'scatter', ['bee', 'flower', 'bee'],
    ['#ffb703', '#fb8500', '#8ecae6', '#fff3c4'], { ink: '#7a4a00', accent: '#f4a300', band: '#fff8e1', line: '#7a4a00', holiday: '#c26a00' }),
  T('butterfly-meadow', 'Butterfly Meadow', [5, 6, 4], 'patrick', 'flank', ['butterfly', 'daisy', 'butterfly'],
    ['#9b5de5', '#00bbf9', '#f15bb5', '#fee440'], { ink: '#4a2c7a', accent: '#7b4fd1', band: '#f4effc', line: '#4a2c7a' }),

  // ---------------- June
  T('sunshine', 'Hello Sunshine', [6, 7], 'baloo', 'flank', ['sun', 'sun', 'sun'],
    ['#ffd23f', '#f7a541', '#ee6c4d', '#fff1b8'], { ink: '#b5501c', accent: '#f7a541', band: '#fff7e0', line: '#b5501c', holiday: '#c2410c' }),
  T('dads-day', 'Hats Off to Dad', [6], 'righteous', 'flank', ['necktie', 'necktie', 'necktie'],
    ['#2a6f97', '#a9d6e5', '#014f86', '#e0f1f7'], { ink: '#013a63', band: '#eaf4f8', line: '#013a63' }),
  T('graduation', 'Graduation Day', [6, 5], 'playfair', 'scatter', ['gradcap', 'star', 'gradcap'],
    ['#1d2d50', '#d4a72c', '#3f5a8a', '#f2e8c9'], { ink: '#1d2d50', band: '#f3f1e8', line: '#1d2d50', holiday: '#a57d12' }),
  T('ocean-waves', 'Ocean Waves', [6, 7, 8], 'pacifico', 'border', ['wave', 'shell', 'wave'],
    ['#1b98e0', '#8fd3f4', '#f4a259', '#e8f6fd'], { ink: '#0b5b8a', band: '#ebf6fc', line: '#0b5b8a', holiday: '#0b6fa8' }),

  // ---------------- July
  T('stars-and-stripes', 'Stars & Stripes', [7], 'righteous', 'scatter', ['star', 'star', 'star'],
    ['#c1121f', '#1d3557', '#ffffff', '#457b9d'], { ink: '#1d3557', accent: '#1d3557', band: '#f1f4f9', line: '#1d3557', holiday: '#c1121f' }),
  T('fireworks-night', 'Fireworks Night', [7, 1], 'lobster', 'scatter', ['firework', 'firework', 'firework'],
    ['#e63946', '#457b9d', '#f4a261', '#1d3557'], { ink: '#1d3557', accent: '#e63946', band: '#f4f6fa', line: '#1d3557' }),
  T('beach-day', 'Beach Day', [7, 8, 6], 'fredoka', 'flank', ['beachumbrella', 'shell', 'beachumbrella'],
    ['#ff6b6b', '#ffe66d', '#4ecdc4', '#f7fff7'], { ink: '#1a7f7a', accent: '#4ecdc4', band: '#effaf9', line: '#1a7f7a', holiday: '#e04848' }),
  T('ice-pops', 'Ice Pops', [7, 8], 'baloo', 'border', ['popsicle', 'popsicle', 'popsicle'],
    ['#ff70a6', '#70d6ff', '#ffd670', '#e9ff70'], { ink: '#d63a7a', accent: '#ff70a6', band: '#fff0f6', line: '#b83269' }),
  T('watermelon', 'Watermelon Picnic', [7, 8, 6], 'patrick', 'flank', ['watermelon', 'watermelon', 'watermelon'],
    ['#ef476f', '#06d6a0', '#118ab2', '#ffd166'], { ink: '#1b6e4a', accent: '#2a9d63', band: '#eef8f2', line: '#1b6e4a', holiday: '#d03562' }),

  // ---------------- August
  T('sunflowers', 'Sunflowers', [8, 9], 'lora', 'flank', ['sunflower', 'sunflower', 'sunflower'],
    ['#f2c14e', '#8a5a35', '#4f9a4a', '#fff4d6'], { ink: '#5a3d1b', accent: '#d9a21b', band: '#fdf6e3', line: '#5a3d1b', holiday: '#a66e00' }),
  T('lemonade', 'Lemonade Stand', [8, 7], 'pacifico', 'scatter', ['lemon', 'lemon', 'lemon'],
    ['#f5d33d', '#4f9a4a', '#f28c28', '#fffbe0'], { ink: '#7a6200', accent: '#e8b923', band: '#fffbe6', line: '#7a6200', holiday: '#b36b00' }),
  T('camping', 'Campfire & Pines', [8, 7, 6], 'amatic', 'border', ['tent', 'pine', 'tent'],
    ['#e76f51', '#f4a261', '#2a9d8f', '#264653'], { ink: '#264653', accent: '#2a9d8f', band: '#edf6f4', line: '#264653', holiday: '#c4553b' }),
  T('back-to-school', 'Back to School', [8, 9], 'patrick', 'flank', ['apple', 'pencil', 'book'],
    ['#d62828', '#f2c14e', '#3a86ff', '#2b2d42'], { ink: '#2b2d42', accent: '#2f5d3a', band: '#eef3ee', line: '#2b2d42', holiday: '#c1121f' }),

  // ---------------- September
  T('apple-orchard', 'Apple Orchard', [9, 10], 'lora', 'scatter', ['apple', 'apple', 'leaf'],
    ['#c1272d', '#e9c46a', '#6a994e', '#fdf0d5'], { ink: '#7f1d1d', accent: '#6a994e', band: '#f2f7ec', line: '#5a2a1a', holiday: '#b02020' }),
  T('school-days', 'School Days', [9, 8], 'fredoka', 'border', ['pencil', 'book', 'apple'],
    ['#3a86ff', '#ffbe0b', '#fb5607', '#ff006e'], { ink: '#1b3a6b', accent: '#3a86ff', band: '#eef4ff', line: '#1b3a6b', holiday: '#d1461a' }),
  T('first-leaves', 'First Leaves', [9, 10, 11], 'dancing', 'scatter', ['leaf', 'maple', 'leaf'],
    ['#e07a1f', '#a0522d', '#c9a227', '#f6e7cf'], { ink: '#7a3b12', accent: '#c8641a', band: '#fbf1e6', line: '#7a3b12' }),
  T('game-day', 'Game Day', [9, 10, 11], 'righteous', 'flank', ['football', 'star', 'football'],
    ['#2d6a4f', '#ffffff', '#8b4a26', '#d8f3dc'], { ink: '#1b4332', accent: '#2d6a4f', band: '#ecf6ef', line: '#1b4332', holiday: '#8b4a26' }),

  // ---------------- October
  T('pumpkin-patch', 'Pumpkin Patch', [10, 11, 9], 'baloo', 'flank', ['pumpkin', 'pumpkin', 'pumpkin'],
    ['#e85d04', '#f48c06', '#6a994e', '#ffe8cc'], { ink: '#7c2d12', accent: '#e85d04', band: '#fff1e6', line: '#7c2d12' }),
  T('spooky-night', 'Spooky Night', [10], 'creepster', 'scatter', ['bat', 'ghost', 'moon'],
    ['#3c1f5c', '#f4a261', '#f6e7a6', '#2b2b33'], { ink: '#3c1f5c', accent: '#3c1f5c', band: '#f3eef8', line: '#3c1f5c', holiday: '#d9480f' }),
  T('jack-o-lanterns', 'Jack-o\'-Lanterns', [10], 'fredoka', 'border', ['jackolantern', 'candycorn', 'jackolantern'],
    ['#f77f00', '#fb9a2b', '#2b2b33', '#fff'], { ink: '#3d2c1e', accent: '#2b2b33', band: '#fff3e6', line: '#3d2c1e', holiday: '#d95d00' }),
  T('fall-leaves', 'Fall Leaves', [10, 11, 9], 'lora', 'scatter', ['maple', 'leaf', 'acorn'],
    ['#bc4b16', '#e09f3e', '#9e2a2b', '#c08a4e'], { ink: '#5c2a0e', accent: '#9e2a2b', band: '#faf0e4', line: '#5c2a0e' }),

  // ---------------- November
  T('thankful-turkey', 'Thankful Turkey', [11], 'patrick', 'flank', ['turkey', 'pumpkin', 'turkey'],
    ['#c0392b', '#e67e22', '#f2c14e', '#fff'], { ink: '#6e2c00', accent: '#a0522d', band: '#fbefe3', line: '#6e2c00', holiday: '#b03a2e' }),
  T('pumpkin-pie', 'Pie & Gather', [11], 'dancing', 'flank', ['pie', 'wheat', 'pie'],
    ['#d9822b', '#e7bd5f', '#8a5a35', '#fff'], { ink: '#6b3a12', accent: '#b5651d', band: '#fbf3e6', line: '#6b3a12' }),
  T('acorns-and-oaks', 'Acorns & Oaks', [11, 10, 9], 'lora', 'scatter', ['acorn', 'leaf', 'acorn'],
    ['#b5793f', '#6b4423', '#b8860b', '#e9dcc5'], { ink: '#4a3220', accent: '#6b4423', band: '#f6efe3', line: '#4a3220', holiday: '#8b4513' }),
  T('harvest-wheat', 'Harvest Wheat', [11, 9, 10], 'amatic', 'border', ['wheat', 'wheat', 'wheat'],
    ['#d8a64a', '#e7bd5f', '#8a5a35', '#fdf3dc'], { ink: '#6b4c12', accent: '#a07722', band: '#fcf6e8', line: '#6b4c12' }),

  // ---------------- December
  T('christmas-tree', 'Christmas Tree', [12], 'christmas', 'flank', ['tree', 'gift', 'tree'],
    ['#c1121f', '#f2c14e', '#3a86ff', '#fff'], { ink: '#14532d', accent: '#1b5e20', band: '#eef6ef', line: '#14532d', holiday: '#b0101c' }),
  T('ornaments', 'Ornaments', [12], 'playfair', 'garland', ['ornament', 'ornament', 'ornament'],
    ['#b5121b', '#f2c14e', '#1b5e20', '#fff'], { ink: '#7a0d14', accent: '#7a0d14', band: '#fbefef', line: '#7a0d14', holiday: '#1b5e20' }),
  T('candy-canes', 'Candy Canes', [12], 'christmas', 'flank', ['candycane', 'holly', 'candycane'],
    ['#d00000', '#ffffff', '#2d6a4f', '#fff'], { ink: '#a00000', accent: '#d00000', band: '#fdeeee', line: '#7a0000', holiday: '#2d6a4f' }),
  T('twinkle-lights', 'Twinkle Lights', [12, 1], 'fredoka', 'garland', ['bulb', 'bulb', 'bulb'],
    ['#ff595e', '#ffca3a', '#8ac926', '#1982c4'], { ink: '#1e3a5f', accent: '#1e3a5f', band: '#f0f4f9', line: '#1e3a5f', holiday: '#c1121f' }),
  T('festival-of-lights', 'Festival of Lights', [12], 'playfair', 'flank', ['dreidel', 'candle', 'dreidel'],
    ['#1f5fae', '#a9c6ea', '#d4a72c', '#fff'], { ink: '#183f73', accent: '#1f5fae', band: '#eef3fb', line: '#183f73', holiday: '#a57d12' }),

  // ---------------- Any month
  T('classic', 'Classic', [], 'lora', 'plain', [],
    ['#7fb069', '#e7f2df', '#2b2b33', '#fff'], { ink: '#2b2b33', accent: '#ffffff', accentText: '#2b2b33', band: '#e3efd9', line: '#2b2b33', holiday: '#2b2b33' }),
  T('simple-elegance', 'Simple Elegance', [], 'playfair', 'plain', [],
    ['#4a4e69', '#c9ada7', '#22223b', '#f2e9e4'], { ink: '#22223b', accent: '#4a4e69', band: '#f6f1ee', line: '#4a4e69', holiday: '#9a6f6a' }),
  T('birthday-party', 'Birthday Party', [], 'fredoka', 'garland', ['balloon', 'balloon', 'balloon'],
    ['#ff5d8f', '#4cc9f0', '#ffd166', '#06d6a0'], { ink: '#3a0ca3', accent: '#7209b7', band: '#f6effc', line: '#3a0ca3', holiday: '#d6336c' }),
  T('cupcakes-confetti', 'Cupcakes & Confetti', [], 'baloo', 'flank', ['cupcake', 'confetti', 'cupcake'],
    ['#ff8fab', '#8ecae6', '#ffd166', '#b5e48c'], { ink: '#b4235a', accent: '#ef6f9a', band: '#fff0f5', line: '#9d1f4f' }),
  T('woodland', 'Woodland', [], 'amatic', 'border', ['pine', 'bird', 'pine'],
    ['#6b8f71', '#a3b18a', '#3a5a40', '#dad7cd'], { ink: '#344e41', accent: '#3a5a40', band: '#eef2ea', line: '#344e41', holiday: '#8a5a35' }),
];

export const TEMPLATE_IDS = new Set(TEMPLATES.map(t => t.id));
export const templateById = id => TEMPLATES.find(t => t.id === id) || TEMPLATES.find(t => t.id === 'classic');

/** Templates that suit a month, best matches first. */
export function templatesForMonth(month) {
  const primary = TEMPLATES.filter(t => t.months[0] === month);
  const secondary = TEMPLATES.filter(t => t.months.includes(month) && t.months[0] !== month);
  return { suggested: [...primary, ...secondary], anyMonth: TEMPLATES.filter(t => t.months.length === 0) };
}

export function defaultTemplateFor(month) {
  return TEMPLATES.find(t => t.months[0] === month)?.id || 'classic';
}
