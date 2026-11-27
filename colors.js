import { shuffled } from './utils.js';

// 12 curated, colorblind-conscious, high-contrast-on-white colors (Okabe-Ito / Tol inspired).
// Ordered so any small prefix (2, 3, 4, 5, 6 colors) has maximal perceptual separation.
export const CURATED_PALETTE = Object.freeze([
  '#0072B2', // vivid blue
  '#D55E00', // vermilion orange
  '#009E73', // emerald teal
  '#CC3377', // magenta rose
  '#7B3294', // deep violet
  '#B87A00', // rich ochre
  '#C82829', // crimson red
  '#0088AA', // cerulean
  '#4B8B3B', // forest green
  '#8C4A27', // warm chestnut
  '#3F51B5', // indigo
  '#2F3E4E', // dark slate
]);

function linearToSrgbByte(c) {
  const clamped = Math.max(0, Math.min(1, c));
  const v = clamped <= 0.0031308
    ? 12.92 * clamped
    : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.round(v * 255);
}

// Converts OKLCH (L in [0,1], C >= 0, H in degrees) to sRGB #RRGGBB.
export function oklchToHex(L, C, H) {
  const rad = (H * Math.PI) / 180;
  const a = C * Math.cos(rad);
  const b = C * Math.sin(rad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

  const hex = (n) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(linearToSrgbByte(rLin))}${hex(linearToSrgbByte(gLin))}${hex(linearToSrgbByte(bLin))}`;
}

// Returns `count` perceptually distinct, high-contrast-on-white hex colors.
export function pickDistinctColors(count, { randomize = true } = {}) {
  if (count <= 0) {
    return [];
  }

  if (count <= CURATED_PALETTE.length) {
    const poolSize = randomize
      ? Math.min(CURATED_PALETTE.length, Math.max(count, 8))
      : count;
    const pool = CURATED_PALETTE.slice(0, poolSize);
    const chosen = randomize ? shuffled(pool) : pool;
    return chosen.slice(0, count);
  }

  const base = [...CURATED_PALETTE];
  const extra = count - base.length;
  const GOLDEN_ANGLE = 137.50776405;
  const startHue = 22;
  for (let i = 0; i < extra; i++) {
    const hue = (startHue + i * GOLDEN_ANGLE) % 360;
    const L = i % 2 === 0 ? 0.50 : 0.57;
    const C = 0.135;
    base.push(oklchToHex(L, C, hue));
  }
  return randomize ? shuffled(base) : base;
}

export const PALETTE = Object.freeze(pickDistinctColors(36, { randomize: false }));
