// Brand themes and reveals. Every company page wears that company's colours, typeface, corners and launch artwork;
// every model page wears its own model's (src/scenes.js draws them). Tools and unknown makers fall back to their logo colour.

// ── colour ────────────────────────────────────────────────
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hex2 = (v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');

function toRgb(c) {
  const hsl = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/.exec(c);
  if (hsl) {
    const [h, s, l] = [+hsl[1], hsl[2] / 100, hsl[3] / 100], a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });
  }
  const h = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(String(c).trim())?.[1];
  if (!h) return [.5, .5, .5];
  return (h.length === 3 ? [...h].map((x) => x + x) : h.match(/../g)).map((x) => parseInt(x, 16) / 255);
}
const lin = (v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const gam = (v) => (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055);

export function toLch(c) {
  const [r, g, b] = toRgb(c).map(lin);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s;
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
}
// Chroma is reduced until the colour fits sRGB, so lightness and hue stay true.
export function fromLch(L, C, H) {
  L = clamp(L, 0, 1);
  for (let c = C; ; c -= .004) {
    const a = Math.max(c, 0) * Math.cos(H * Math.PI / 180), b = Math.max(c, 0) * Math.sin(H * Math.PI / 180);
    const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s].map(gam);
    if (c <= 0 || rgb.every((v) => v > -.002 && v < 1.002)) return `#${rgb.map(hex2).join('')}`;
  }
}
const lum = (c) => { const [r, g, b] = toRgb(c).map(lin); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
export const mix = (a, b, t) => { const A = toRgb(a), B = toRgb(b); return `#${A.map((v, i) => hex2(v + (B[i] - v) * t)).join('')}`; };
// Walks a colour's lightness away from its background until it reads at `min`:1 on every background given.
export function legible(c, bgs, min = 4.5) {
  bgs = [].concat(bgs);
  const [L, C, H] = toLch(c), dir = lum(bgs[0]) > .18 ? -1 : 1;
  for (let l = L; l >= 0 && l <= 1; l += dir * .01) { const x = fromLch(l, C, H); if (bgs.every((b) => contrast(x, b) >= min)) return x; }
  return dir < 0 ? '#000000' : '#ffffff';
}

// ── kits ──────────────────────────────────────────────────
// Each lab the way its own site and launch pages look. brand: accent · field/on: what its reveal sits on, and the text
// colour there · paper/night: page backgrounds · voice: its typeface · r: corner radius (small, large)
// scene, c, place: its reveal (src/scenes.js), that scene's colours, and where the name stands in it.
const KITS = {
  anthropic: { brand: '#d97757', field: '#faf9f5', on: '#141413', paper: '#faf9f5', night: '#141413', voice: 'anthropic', r: [8, 16], scene: 'ink', c: '#faf9f5,#141413', place: 'high' },
  openai: { brand: '#5b9dff', field: '#000000', on: '#ffffff', paper: '#ffffff', night: '#000000', voice: 'openai', r: [10, 14], scene: 'astra', v: 6, place: 'mid' },
  google: { brand: '#4285f4', field: '#560835', on: '#ffffff', paper: '#ffffff', night: '#131314', voice: 'google', r: [18, 28], scene: 'ring', c: '#ffb3dc,#5c0838,#120006' },
  meta: { brand: '#0064e0', field: '#e3eefc', on: '#0a1317', paper: '#ffffff', night: '#101820', voice: 'meta', r: [20, 36], scene: 'haze', c: '#e3eefc,#a9cdf7,#f6faff,#6aa8f5' },
  mistral: { brand: '#fa500f', field: '#111113', on: '#ffffff', paper: '#fffaeb', night: '#111113', voice: 'mistral', r: [3, 3], scene: 'blocks', c: '#111113' },
  deepseek: { brand: '#4d6bfe', field: '#eef1ff', on: '#0b1026', paper: '#ffffff', night: '#10131f', voice: 'deepseek', r: [10, 18], scene: 'haze', c: '#f6f8ff,#cdd8ff,#ffffff,#8ea4ff' },
  qwen: { brand: '#7c6cff', field: '#222224', on: '#ffffff', paper: '#ffffff', night: '#222224', voice: 'system', r: [10, 24], scene: 'haze', c: '#222224,#2c2944,#1c1c1f,#5147b8' },
  'moonshot-ai': { brand: '#9aa7bd', field: '#000000', on: '#f4f4f4', paper: '#f7f7f8', night: '#000000', voice: 'moonshot', r: [14, 26], scene: 'eclipse', place: 'low' },
  tencent: { brand: '#0052d9', field: '#27365f', on: '#ffffff', paper: '#ffffff', night: '#0f1626', voice: 'tencent', r: [6, 12], scene: 'haze', c: '#34426c,#5d6285,#22305a,#7f82a4' },
  minimax: { brand: '#2f6fed', field: '#46618f', on: '#ffffff', paper: '#ffffff', night: '#131a28', voice: 'minimax', r: [12, 18], scene: 'bloom' },
  'z-ai': { brand: '#3b82f6', field: '#ffffff', on: '#0b0b0c', paper: '#ffffff', night: '#131415', voice: 'zai', r: [6, 10], scene: 'loops', c: '#ffffff,#0e1013,#3b82f6' },
  amazon: { brand: '#ff6200', field: '#efede8', on: '#0f1111', paper: '#faf9f7', night: '#161d26', voice: 'amazon', r: [5, 8], scene: 'haze', c: '#f3f1ee,#d6d2c8,#faf9f7,#c4bfb0' },
  stepfun: { brand: '#16a0f0', field: '#f9f9f9', on: '#0d0d0d', paper: '#f9f9f9', night: '#141617', voice: 'stepfun', r: [4, 6], scene: 'collage', c: '#f9f9f9,#16a0f0', place: 'low' },
  xiaomi: { brand: '#ff6900', field: '#faf6f3', on: '#000000', paper: '#faf6f3', night: '#171413', voice: 'xiaomi', r: [0, 0], scene: 'mimo', c: '#faf6f3,#1a1a1a' },
  nvidia: { brand: '#76b900', field: '#000000', on: '#ffffff', paper: '#ffffff', night: '#0a0a0a', voice: 'nvidia', r: [3, 4], scene: 'globe', place: 'high' },
  cohere: { brand: '#39594d', field: '#000000', on: '#ffffff', paper: '#ffffff', night: '#121512', voice: 'cohere', r: [10, 18], scene: 'terrain', c: '#d9b06a,#d98a5a,#8a9434,#4d6b2a', place: 'high' },
  xai: { brand: '#3b6cff', field: '#000000', on: '#ffffff', paper: '#ffffff', night: '#000000', voice: 'xai', r: [0, 0], scene: 'mesh' },
  bytedance: { brand: '#2f6bff', field: '#e8eff7', on: '#1b1b1b', paper: '#f7f7f8', night: '#14171b', voice: 'bytedance', r: [16, 32], scene: 'haze', c: '#e8eff7,#f6f8fa,#d8e5f3,#bcd4ee' },
  microsoft: { brand: '#c08a4a', field: '#59707f', on: '#fffdf5', paper: '#fbf8f0', night: '#1b2226', voice: 'microsoft', r: [12, 18], scene: 'rake' },
  // Tool makers.
  anysphere: { brand: '#e2561b', field: '#0b0b0a', on: '#edecec', paper: '#f7f7f4', night: '#14120b', voice: 'geist', r: [6, 10], scene: 'haze', c: '#0b0b0a,#17140b,#0b0b0a,#3a3018' },
  github: { brand: '#0fbf3e', field: '#0a0d0b', on: '#ffffff', paper: '#ffffff', night: '#0a0d0b', voice: 'github', r: [6, 6], scene: 'grid', c: '#0a0d0b' },
  jetbrains: { brand: '#ff318c', field: '#f0eeea', on: '#19191c', paper: '#f0eeea', night: '#19191c', voice: 'jetbrains', r: [20, 24], scene: 'lines', c: '#f0eeea,#19191c' },
  cognition: { brand: '#3969ca', field: '#eef1f1', on: '#101010', paper: '#fdfdfc', night: '#141516', voice: 'bytedance', r: [10, 14], scene: 'haze', c: '#d3e3ec,#f2e6de,#fdfdfc,#ecc3ae' },
  'zed-industries': { brand: '#4f7cff', field: '#14161b', on: '#f3f5fa', paper: '#f7f7f5', night: '#14161b', voice: 'zed', r: [3, 4], scene: 'ticks', c: '#14161b,#8fa3c9' },
  vercel: { brand: '#0070f3', field: '#000000', on: '#ffffff', paper: '#ffffff', night: '#000000', voice: 'geist', r: [6, 12], scene: 'tri', place: 'low' },
};
// [headings, weight, letter-spacing, body, font file to preload]. Google, DeepSeek, Moonshot, MiniMax, Z.ai, GitHub, Vercel and
// StepFun use open typefaces, so theirs are the real ones. The others' are private: their name goes first, for a reader
// who has it installed, then the closest open face.
const VOICES = {
  archivo: ["'Archivo'", 680, '-.03em', "'Geist'"], geist: ["'Geist'", 600, '-.045em', "'Geist'"],
  anthropic: ["'Anthropic Serif', 'Source Serif 4'", 500, '-.03em', "'Anthropic Sans', 'Instrument Sans'", 'source-serif'],
  openai: ["'OpenAI Sans', 'Instrument Sans'", 600, '-.03em', "'OpenAI Sans', 'Instrument Sans'", 'instrument-sans'],
  google: ["'Google Sans Flex'", 500, '-.03em', "'Google Sans Flex'", 'google-sans-flex'], meta: ["'Optimistic Display', 'Figtree'", 500, '-.02em', "'Optimistic Text', 'Figtree'", 'figtree'],
  mistral: ["'ALTMistral', 'Inter'", 600, '-.045em', "'Inter'", 'inter'], deepseek: ["'Host Grotesk'", 600, '-.035em', "'Host Grotesk'", 'host-grotesk'],
  system: ['system-ui', 600, '-.01em', 'system-ui'], moonshot: ["'M PLUS 1'", 500, '-.01em', "'M PLUS 1'", 'm-plus-1'],
  tencent: ["'Tencent Sans', 'Chakra Petch'", 600, '-.01em', "'Roboto'", 'chakra-italic', 'italic'], minimax: ["'Outfit'", 600, '-.03em', "'DM Sans'", 'outfit'],
  zai: ["'Lexend'", 500, '-.02em', "'Roboto'", 'lexend'], amazon: ["'Amazon Ember Display', 'Barlow'", 600, '-.015em', "'Amazon Ember', 'Barlow'", 'barlow-600'],
  stepfun: ["'Lora'", 500, '-.02em', "'Inter'", 'lora'], xiaomi: ["'MiSans', 'Onest'", 700, '-.01em', "'MiSans', 'Onest'", 'onest'],
  nvidia: ["'NVIDIA Sans', 'Noto Sans'", 700, '-.02em', "'NVIDIA Sans', 'Noto Sans'", 'noto-sans'], cohere: ["'CohereText', 'Space Grotesk'", 400, '-.04em', "'Unica77 Cohere Web', 'Inter'", 'space-grotesk'],
  xai: ["'universalSans', 'Geist'", 500, '-.035em', "'universalSans', 'Geist'"], bytedance: ["'Albert Sans'", 500, '-.035em', "'Albert Sans'", 'albert'],
  microsoft: ["'Source Serif 4'", 400, '-.02em', "'Segoe UI Variable Text', 'Segoe UI'", 'source-serif'], github: ["'Mona Sans'", 500, '-.035em', "'Mona Sans'", 'mona-sans'],
  jetbrains: ["'JetBrains Sans', 'Inter'", 400, '-.03em', "'JetBrains Sans', 'Inter'", 'inter'], zed: ["'IBM Plex Serif'", 400, '-.02em', "'Geist'", 'plex-serif-italic', 'italic'],
};
const ALIAS = { 'google-deepmind': 'google', 'cognition-ai': 'cognition', zed: 'zed-industries', cursor: 'anysphere', aws: 'amazon', 'amazon-web-services': 'amazon' };

const kitFor = (key, color) => {
  const own = KITS[ALIAS[key] || key];
  if (own) return own;
  // No hand-made kit: the logo colour sets everything. Greys become a black-on-white (or reversed) panel.
  const [L, C, H] = toLch(color);
  if (C < .035) return { brand: L > .6 ? '#e2561b' : color, field: L > .6 ? '#e4e8ea' : '#14181b', voice: 'geist', r: [6, 12], plain: true };
  return { brand: color, field: fromLch(clamp(L, .46, .84), Math.min(C, .19), H), voice: 'archivo', r: [8, 14] };
};

// The field always reads: its text is the brand's own choice or whichever of ink and white is clearer,
// and the field itself shifts a little when neither reaches 5:1.
function fieldOf(field, on) {
  const [L, C, H] = toLch(field);
  const ink = fromLch(.17, Math.min(C * .3, .03), H);
  on ||= contrast(field, ink) >= contrast(field, '#ffffff') * .8 ? ink : '#ffffff';
  const dir = lum(on) > .4 ? -1 : 1;
  for (let l = L; contrast(field, on) < 5.6 && l > 0 && l < 1; l += dir * .01) field = fromLch(l, C, H);
  return { field, on };
}

const tokens = (o) => Object.entries(o).map(([k, v]) => `--${k}:${v}`).join(';');

/** → { css, voice, font } for a page. `key` is a lab id or company slug; `field`/`on` override the kit (a model's own colours). */
export function brandTheme(key, color, { field, on, brand } = {}) {
  const kit = kitFor(key, color), base = brand || kit.brand;
  const [, C, H] = toLch(base), c = Math.min(C, .16);
  const mode = (dark) => {
    const bg = dark ? kit.night || fromLch(.185, c * .17, H) : kit.paper || fromLch(.975, c * .06, H);
    const [bL, bC, bH] = toLch(bg), step = (d, k = 1) => fromLch(bL + d, bC * k, bH);
    const bg2 = dark ? step(.045, 1.15) : step(-.028, 1.7), card = dark ? step(.045, 1.15) : mix(bg, '#ffffff', .72), card2 = dark ? step(.09, 1.3) : step(-.035, 1.8);
    const ink = dark ? fromLch(.955, Math.min(bC, .01), bH) : fromLch(.2, Math.min(bC * 2 + .006, .03), bH);
    const accent = legible(base, [bg, card, bg2]);
    const line = (a) => `color-mix(in srgb, ${ink} ${a}%, transparent)`;
    return tokens({
      bg, 'bg-2': bg2, card, 'card-2': card2, line: line(dark ? 12 : 13), 'line-2': line(26), rule: line(26),
      ink, 'ink-2': legible(mix(ink, bg, .26), [bg, card2], 5.2), 'ink-3': legible(mix(ink, bg, .42), [bg, card2]),
      accent, 'accent-ink': accent, 'on-accent': contrast(accent, '#ffffff') > contrast(accent, '#0c0c0c') ? '#ffffff' : '#0c0c0c',
    });
  };
  const f = fieldOf(field || kit.field, field ? on : kit.on);
  const v = VOICES[kit.voice];
  const shared = tokens({
    field: f.field, 'on-field': f.on, 'on-field-2': legible(mix(f.on, f.field, .16), f.field, 4.6), 'field-2': mix(f.field, f.on, .1), 'field-line': `color-mix(in srgb, ${f.on} 26%, transparent)`,
    display: `${v[0]}, 'Geist', ui-sans-serif, system-ui, sans-serif`, 'display-w': v[1], 'display-ls': v[2], 'display-style': v[5] || 'normal', font: `${v[3]}, 'Geist', ui-sans-serif, system-ui, sans-serif`, r: `${kit.r[0]}px`, 'r-lg': `${kit.r[1]}px`,
  });
  return { css: `:root{${shared}}:root,[data-theme='dark']{${mode(true)}}[data-theme='light']{${mode(false)}}`, font: v[4] ? `${v[4]}-latin.woff2` : null, field: f.field, on: f.on };
}
/** A page of our own with its section's colour: only the field changes. */
export function sectionTheme(field, on) {
  const f = fieldOf(field, on);
  return { css: `:root{${tokens({ field: f.field, 'on-field': f.on, 'on-field-2': legible(mix(f.on, f.field, .16), f.field, 4.6), 'field-2': mix(f.field, f.on, .1), 'field-line': `color-mix(in srgb, ${f.on} 26%, transparent)` })}}`, field: f.field, on: f.on };
}

const n1 = (v) => +v.toFixed(1);
const p = (i) => ` class="ap" style="--i:${i}"`;
const polar = (r, deg, cx = 300, cy = 300) => [n1(cx + r * Math.cos((deg - 90) * Math.PI / 180)), n1(cy + r * Math.sin((deg - 90) * Math.PI / 180))];

// A tool's year as a dial: one spoke per week, clockwise from the top, as long as that week was busy.
export function dialSvg(dates, now) {
  const WEEKS = 52, wk = 7 * 864e5, counts = Array(WEEKS).fill(0);
  for (const d of dates) { const i = Math.floor((now - Date.parse(d)) / wk); if (i >= 0 && i < WEEKS) counts[WEEKS - 1 - i]++; }
  const max = Math.max(1, ...counts), total = counts.reduce((a, b) => a + b, 0);
  return `<svg class="art art-dial" viewBox="0 0 600 600" role="img" aria-label="${total} updates in the last 52 weeks, one spoke per week">${counts.map((c, i) => { const deg = (360 / WEEKS) * (i + .5), [x1, y1] = polar(140, deg), [x2, y2] = polar(c ? 158 + Math.sqrt(c / max) * 132 : 146, deg); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-width="${c ? 13 : 5}" stroke-opacity="${c ? 1 : .35}"${p(Math.floor(i / 4))}><title>${c} update${c === 1 ? '' : 's'}, ${WEEKS - 1 - i ? `${WEEKS - 1 - i} week${WEEKS - 1 - i === 1 ? '' : 's'} ago` : 'this week'}</title></line>`; }).join('')}</svg>`;
}

// ── which reveal a page gets ──────────────────────────────
const sceneTag = (k, live) => `<canvas class="scene" aria-hidden="true" data-scene="${k.scene}"${k.v ? ` data-v="${k.v}"` : ''}${k.c ? ` data-c="${k.c}"` : ''}${k.s ? ` data-s="${k.s}"` : ''}${live ? ' data-live' : ''}></canvas>`;
/** → { scene, c, v, s, place, field, on } for a model: its own launch artwork's look, or its lab's. */
export function modelScene(m) {
  const s = m.name.toLowerCase(), has = (...w) => w.some((x) => new RegExp(`(^|[^a-z])${x}([^a-z]|$)`).test(s));
  const v = +(/(\d+(?:\.\d+)?)/.exec(s.replace(/\(.*\)/, ''))?.[1] || 1), kit = kitFor(m.labId, m.color);
  const seed = ([...m.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) / 100).toFixed(2);
  const k = (o) => ({ scene: kit.scene || 'haze', c: kit.c || `${kit.field},${kit.field}`, place: kit.place || 'mid', field: kit.field, on: kit.on, s: seed, ...o });
  const dark = { on: '#ffffff' };
  if (m.labId === 'openai') {
    if (has('cyber')) return k({ scene: 'cyber', place: 'high' });
    if (has('sol')) return k({ scene: 'sol', v, place: 'low' });
    if (has('luna')) return k({ scene: 'luna', place: 'low' });
    if (has('terra')) return k({ scene: 'terra', place: 'split' });
    if (has('astra')) return k({ scene: 'astra', v, place: v < 6.15 ? 'split' : 'low' });
    if (/codex/.test(s)) return k({ scene: 'haze', c: '#0a0c1c,#27357a,#0a0c1c,#6f7dff', field: '#0a0c1c' });
    if (/oss/.test(s)) return k({ scene: 'haze', c: '#1b1b3a,#5a52c9,#20204a,#b79be8', field: '#1b1b3a' });
    return k({ scene: 'haze', c: '#0d2b33,#2f6a76,#10202a,#8f7a5d', field: '#0d2027' });
  }
  if (m.labId === 'google') {
    if (has('hydrogen')) return k({ scene: 'glass', field: '#79b9f7', on: '#04183f' });
    if (has('neon')) return k({ c: '#ff8a5c,#6b1603,#0a0200', field: '#641502' });
    if (has('argon')) return k({ c: '#c3b0ff,#33117d,#07020f', field: '#301075' });
    if (has('carbon')) return k({ c: '#cfd8e4,#2a3038,#050607', field: '#282e36' });
    if (/banana|image/.test(s)) return k({ scene: 'cloth', field: '#14202c' });
    if (has('lyria')) return k({ scene: 'blobs', c: '#5b9be0,#3fae5a,#c9c23a,#16213c', field: '#16213c', place: 'low' });
    if (has('omni')) return k({ scene: 'blobs', c: '#ea4335,#4285f4,#fbbc04,#141a33', field: '#141a33', place: 'low' });
    if (has('gemma')) return k({ scene: 'gemma', c: '#1a1c1f,#4f8ff7', field: '#1a1c1f' });
    if (has('helium')) return k({});
    return k({ scene: 'spark', c: '#4796e3,#9177c7,#ca6673', field: '#04050b', place: 'low' });
  }
  if (m.labId === 'anthropic') {
    if (has('fable', 'mythos')) return k({ scene: 'horizon', field: '#0f0f0d', ...dark, place: 'high' });
    if (has('opus') && v >= 5) return k({ scene: 'shell', field: '#0b140c', ...dark, place: 'high' });
    if (has('sonnet') && v >= 5) return k({ scene: 'leaf', field: '#04365e', ...dark, place: 'high' });
    if (v < 5) { const f = has('opus') ? '#d97757' : has('sonnet') ? '#a9bfd4' : '#c3c8a6'; return k({ c: `${f},#141413`, field: f }); }
    return k({ place: has('haiku') ? 'mid' : 'high' });
  }
  if (m.labId === 'meta') {
    const c = has('ember') ? ['#ffe9db,#ffc09c,#fff6ef,#f58a55', '#ffe9db'] : has('glimmer') ? ['#dff4f4,#a5dfe0,#f4fcfb,#66bfc6', '#dff4f4'] : has('wonder') ? ['#ece6ff,#c8b8fb,#f8f6ff,#9c86f0', '#ece6ff'] : null;
    return k(c ? { c: c[0], field: c[1] } : {});
  }
  return k({ v });
}
export const coverArt = (m) => sceneTag(modelScene(m));
export const revealArt = (k) => sceneTag(k, true);
/** Inline custom properties for a cover card: its field and text colours. */
export const coverVars = (m) => { const k = modelScene(m), f = fieldOf(k.field, k.on); return `--field:${f.field};--on-field:${f.on}`; };
export const modelTheme = (m) => { const k = modelScene(m); return brandTheme(m.labId, m.color, { field: k.field, on: k.on }); };
/** A company's own reveal, or null when it has none here. */
export const houseScene = (key) => { const kit = KITS[ALIAS[key] || key]; return kit?.scene ? { scene: kit.scene, c: kit.c, v: kit.v, place: kit.place || 'mid' } : null; };
