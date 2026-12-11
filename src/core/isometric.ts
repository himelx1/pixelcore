import { LightDirection, RGBA } from './types';

export function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Normalizes a hex color string (#RGB, #RGBA, #RRGGBB, #RRGGBBAA) into #RRGGBB (if opaque) or #RRGGBBAA.
 * Returns null if invalid.
 */
export function normalizeHex(input: string): string | null {
  const cleaned = input.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) return null;

  let r = 0;
  let g = 0;
  let b = 0;
  let a = 255;

  if (cleaned.length === 3) {
    r = parseInt(cleaned[0] + cleaned[0], 16);
    g = parseInt(cleaned[1] + cleaned[1], 16);
    b = parseInt(cleaned[2] + cleaned[2], 16);
  } else if (cleaned.length === 4) {
    r = parseInt(cleaned[0] + cleaned[0], 16);
    g = parseInt(cleaned[1] + cleaned[1], 16);
    b = parseInt(cleaned[2] + cleaned[2], 16);
    a = parseInt(cleaned[3] + cleaned[3], 16);
  } else if (cleaned.length === 6) {
    r = parseInt(cleaned.slice(0, 2), 16);
    g = parseInt(cleaned.slice(2, 4), 16);
    b = parseInt(cleaned.slice(4, 6), 16);
  } else if (cleaned.length === 8) {
    r = parseInt(cleaned.slice(0, 2), 16);
    g = parseInt(cleaned.slice(2, 4), 16);
    b = parseInt(cleaned.slice(4, 6), 16);
    a = parseInt(cleaned.slice(6, 8), 16);
  } else {
    return null;
  }

  return rgbaToHex({ r, g, b, a });
}

export function hexToRgba(hex: string): RGBA {
  const norm = normalizeHex(hex) ?? '#000000';
  const clean = norm.slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const a = clean.length === 8 ? parseInt(clean.slice(6, 8), 16) : 255;
  return { r, g, b, a };
}

export function rgbaToHex({ r, g, b, a }: RGBA): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0').toUpperCase();
  const base = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  return a < 255 ? `${base}${toHex(a)}` : base;
}

/**
 * Computes perceived luminance L = 0.299R + 0.587G + 0.114B.
 * Returns '#111114' when bright (L > 140) and '#FFFFFF' when dark (L <= 140).
 */
export function getContrastDotColor(hex: string): string {
  const { r, g, b, a } = hexToRgba(hex);
  if (a < 90) return '#FFFFFF';
  const L = 0.299 * r + 0.587 * g + 0.114 * b;
  return L > 140 ? '#111114' : '#FFFFFF';
}

/**
 * Generates lighter tonal steps (left), base (center), and darker tonal steps (right)
 * for double-tap swatch shade dropdowns.
 */
export function getSwatchShades(baseHex: string, stepsEachSide = 3): string[] {
  const rgba = hexToRgba(baseHex);
  const { h, s, v } = rgbToHsv(rgba.r, rgba.g, rgba.b);
  const out: string[] = [];

  for (let i = stepsEachSide; i >= 1; i--) {
    const dv = i * 11;
    const ds = -i * 6;
    const dh = -i * 4;
    const rgb = hsvToRgb(
      h + dh,
      Math.max(4, Math.min(100, s + ds)),
      Math.min(100, v + dv)
    );
    out.push(rgbaToHex({ ...rgb, a: rgba.a }));
  }

  out.push(normalizeHex(baseHex) ?? baseHex);

  for (let i = 1; i <= stepsEachSide; i++) {
    const dv = -i * 12;
    const ds = i * 5;
    const dh = i * 5;
    const rgb = hsvToRgb(
      h + dh,
      Math.max(0, Math.min(100, s + ds)),
      Math.max(4, v + dv)
    );
    out.push(rgbaToHex({ ...rgb, a: rgba.a }));
  }

  return out;
}

/**
 * Parses bulk hex strings separated by newlines, spaces, commas, or semicolons.
 * Example: "#727627, #626261 #727272"
 */
export function parseHexPalette(raw: string): string[] {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const token of tokens) {
    const match = token.match(/^#?[0-9a-fA-F]{3,8}$/);
    if (!match) continue;
    const norm = normalizeHex(token);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      result.push(norm);
    }
  }
  return result;
}

export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;

  if (d !== 0) {
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, v: v * 100 };
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const vn = Math.max(0, Math.min(100, v)) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;

  if (hn < 60) {
    rp = c; gp = x; bp = 0;
  } else if (hn < 120) {
    rp = x; gp = c; bp = 0;
  } else if (hn < 180) {
    rp = 0; gp = c; bp = x;
  } else if (hn < 240) {
    rp = 0; gp = x; bp = c;
  } else if (hn < 300) {
    rp = x; gp = 0; bp = c;
  } else {
    rp = c; gp = 0; bp = x;
  }

  return {
    r: clampByte((rp + m) * 255),
    g: clampByte((gp + m) * 255),
    b: clampByte((bp + m) * 255),
  };
}

/**
 * Generates shaded RGBA tones for top, left, and right faces of a 2:1 isometric block
 * using subtle hue-shifting for authentic pixel art contrast.
 */
export function getIsometricFaceColors(
  baseRgba: RGBA,
  lightDir: LightDirection,
  autoShade: boolean
): { top: RGBA; left: RGBA; right: RGBA; edge: RGBA; shadow: RGBA } {
  const shadow: RGBA = {
    r: Math.max(12, Math.round(baseRgba.r * 0.2)),
    g: Math.max(14, Math.round(baseRgba.g * 0.2)),
    b: Math.max(20, Math.round(baseRgba.b * 0.26)),
    a: Math.round(baseRgba.a * 0.48),
  };

  const edge: RGBA = {
    r: Math.max(8, Math.round(baseRgba.r * 0.35)),
    g: Math.max(8, Math.round(baseRgba.g * 0.35)),
    b: Math.max(12, Math.round(baseRgba.b * 0.42)),
    a: baseRgba.a,
  };

  if (!autoShade) {
    return { top: baseRgba, left: baseRgba, right: baseRgba, edge, shadow };
  }

  const { h, s, v } = rgbToHsv(baseRgba.r, baseRgba.g, baseRgba.b);

  const shiftTone = (deltaV: number, deltaH: number, deltaS: number): RGBA => {
    const rgb = hsvToRgb(
      h + deltaH,
      Math.max(0, Math.min(100, s + deltaS)),
      Math.max(4, Math.min(100, v + deltaV))
    );
    return { ...rgb, a: baseRgba.a };
  };

  const isTopLit = lightDir === 'top-left' || lightDir === 'top-right';
  const isLeftLit = lightDir === 'top-left' || lightDir === 'bottom-left';

  const top = isTopLit ? shiftTone(+16, -6, -6) : shiftTone(-6, +4, +4);
  const left = isLeftLit ? shiftTone(+2, -2, 0) : shiftTone(-22, +10, +8);
  const right = isLeftLit ? shiftTone(-22, +10, +8) : shiftTone(+2, -2, 0);

  return { top, left, right, edge, shadow };
}

/**
 * Scales tonal shift intensity with stepSize (1..4):
 * reliably lightens (even bright colors) and darkens (all the way down to deep shadow)
 * while keeping neutral grays/whites/blacks free of unintended hue tints.
 */
export function adjustPixelBrightness(rgba: RGBA, direction: 1 | -1, stepSize = 1): RGBA {
  if (rgba.a === 0) return rgba;
  const clampedStep = Math.max(1, Math.min(4, stepSize));
  const mixRates = [0, 0.14, 0.25, 0.38, 0.52];
  const t = mixRates[clampedStep];

  const { s } = rgbToHsv(rgba.r, rgba.g, rgba.b);
  const isNeutral = s < 4;

  // Neutral grayscale: lighten toward white (255,255,255) or darken toward black (0,0,0)
  if (isNeutral) {
    const target = direction > 0 ? 255 : 0;
    return {
      r: clampByte(rgba.r + (target - rgba.r) * t),
      g: clampByte(rgba.g + (target - rgba.g) * t),
      b: clampByte(rgba.b + (target - rgba.b) * t),
      a: rgba.a,
    };
  }

  // Chromatic pixel-art tonal shift: warm highlight on lighten, cool deep shadow on darken
  const target =
    direction > 0 ? { r: 255, g: 252, b: 236 } : { r: 10, g: 12, b: 24 };
  let nr = clampByte(rgba.r + (target.r - rgba.r) * t);
  let ng = clampByte(rgba.g + (target.g - rgba.g) * t);
  let nb = clampByte(rgba.b + (target.b - rgba.b) * t);

  // Guarantee at least 1 byte change unless already at extreme
  if (nr === rgba.r && ng === rgba.g && nb === rgba.b) {
    const step = direction * Math.max(1, clampedStep * 2);
    nr = clampByte(rgba.r + step);
    ng = clampByte(rgba.g + step);
    nb = clampByte(rgba.b + step);
  }

  return { r: nr, g: ng, b: nb, a: rgba.a };
}

export function getShadowOffset(lightDir: LightDirection): { dx: number; dy: number } {
  switch (lightDir) {
    case 'top-left':
      return { dx: 2, dy: 1 };
    case 'top-right':
      return { dx: -2, dy: 1 };
    case 'bottom-left':
      return { dx: 2, dy: -1 };
    case 'bottom-right':
      return { dx: -2, dy: -1 };
  }
}

export const DEFAULT_PALETTE: string[] = [
  '#FFFFFF',
  '#CBD5E1',
  '#64748B',
  '#334155',
  '#0F172A',
  '#A3E635',
  '#65A30D',
  '#3F6212',
  '#22C55E',
  '#15803D',
  '#38BDF8',
  '#0284C7',
  '#1E3A8A',
  '#FACC15',
  '#EA580C',
  '#DC2626',
  '#991B1B',
  '#A855F7',
  '#EC4899',
  '#92400E',
  '#78350F',
  '#451A03',
];

export const PALETTE_PRESETS: { id: string; name: string; colors: string[] }[] = [
  {
    id: 'isometric-studio',
    name: 'Isometric Studio',
    colors: DEFAULT_PALETTE,
  },
  {
    id: 'earth-foliage',
    name: 'Earth & Foliage',
    colors: [
      '#727627', '#8D9332', '#A8B145', '#4D5119',
      '#626261', '#727272', '#949492', '#3F3F3E',
      '#8B5E3C', '#6F4528', '#52301A', '#A87851',
      '#3B82F6', '#60A5FA', '#1D4ED8', '#F8FAFC',
    ],
  },
  {
    id: 'pico-8',
    name: 'PICO-16',
    colors: [
      '#000000', '#1D2B53', '#7E2553', '#008751',
      '#AB5236', '#5F574F', '#C2C3C7', '#FFF1E8',
      '#FF004D', '#FFA300', '#FFEC27', '#00E436',
      '#29ADFF', '#83769C', '#FF77A8', '#FFCCAA',
    ],
  },
  {
    id: 'monochrome',
    name: 'Mono Slate',
    colors: [
      '#FFFFFF', '#E2E8F0', '#CBD5E1', '#94A3B8',
      '#64748B', '#475569', '#334155', '#1E293B',
      '#0F172A', '#020617',
    ],
  },
];
