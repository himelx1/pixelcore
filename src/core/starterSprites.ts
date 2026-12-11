import { getIsometricFaceColors, hexToRgba } from './isometric';
import { createBuffer, setPixel } from './pixelBuffer';
import { RGBA, SpriteItem } from './types';

function stampIsoDiamond(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: RGBA
): void {
  const halfH = Math.max(1, Math.floor((x1 - x0) / 4));
  const cx = Math.round((x0 + x1) / 2);
  const cy = Math.round((y0 + y1) / 2);
  for (let dy = -halfH; dy <= halfH; dy++) {
    const span = (halfH - Math.abs(dy)) * 2;
    for (let dx = -span; dx <= span; dx++) {
      setPixel(buf, w, h, cx + dx, cy + dy, color);
    }
  }
}

function stampIsoCube(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: RGBA
): void {
  const spanX = Math.max(4, x1 - x0);
  const halfH = Math.max(1, Math.floor(spanX / 4));
  const halfW = halfH * 2;
  const extrudeH = Math.max(2, Math.round(Math.max(halfW, (y1 - y0) * 0.55)));
  const cx = Math.round((x0 + x1) / 2);
  const topCy = y0 + halfH;
  const faces = getIsometricFaceColors(color, 'top-left', true);

  for (let dx = -halfW; dx <= 0; dx++) {
    const yOffset = Math.round(((halfW + dx) / halfW) * halfH);
    const startY = topCy + yOffset;
    for (let row = 0; row < extrudeH; row++) {
      setPixel(buf, w, h, cx + dx, startY + row, faces.left);
    }
  }
  for (let dx = 1; dx <= halfW; dx++) {
    const yOffset = Math.round(((halfW - dx) / halfW) * halfH);
    const startY = topCy + yOffset;
    for (let row = 0; row < extrudeH; row++) {
      setPixel(buf, w, h, cx + dx, startY + row, faces.right);
    }
  }
  for (let dy = -halfH; dy <= halfH; dy++) {
    const rowSpan = (halfH - Math.abs(dy)) * 2;
    for (let dx = -rowSpan; dx <= rowSpan; dx++) {
      setPixel(buf, w, h, cx + dx, topCy + dy, faces.top);
    }
  }
}

function buildGrassBlock(): SpriteItem {
  const w = 16;
  const h = 16;
  const buf = createBuffer(w, h);
  stampIsoCube(buf, w, h, 1, 2, 14, 14, hexToRgba('#8B5E3C'));
  stampIsoDiamond(buf, w, h, 1, 2, 14, 8, hexToRgba('#84CC16'));
  // Grass rim highlight/lip
  for (let x = 1; x <= 7; x++) {
    const y = 5 + Math.floor((x / 7) * 3);
    setPixel(buf, w, h, x, y + 1, hexToRgba('#65A30D'));
  }
  for (let x = 8; x <= 14; x++) {
    const y = 5 + Math.floor(((14 - x) / 6) * 3);
    setPixel(buf, w, h, x, y + 1, hexToRgba('#4D7C0F'));
  }

  return {
    id: 'builtin-grass-block',
    name: 'Iso Grass Tile',
    width: w,
    height: h,
    data: buf,
    builtIn: true,
    createdAt: 1,
  };
}

function buildStoneBlock(): SpriteItem {
  const w = 16;
  const h = 16;
  const buf = createBuffer(w, h);
  stampIsoCube(buf, w, h, 1, 1, 14, 14, hexToRgba('#64748B'));
  // Subtle brick seam
  setPixel(buf, w, h, 3, 9, hexToRgba('#475569'));
  setPixel(buf, w, h, 4, 9, hexToRgba('#475569'));
  setPixel(buf, w, h, 10, 10, hexToRgba('#334155'));
  setPixel(buf, w, h, 11, 10, hexToRgba('#334155'));

  return {
    id: 'builtin-stone-block',
    name: 'Iso Stone Block',
    width: w,
    height: h,
    data: buf,
    builtIn: true,
    createdAt: 2,
  };
}

function buildPineTree(): SpriteItem {
  const w = 16;
  const h = 22;
  const buf = createBuffer(w, h);
  // Trunk
  for (let y = 15; y <= 19; y++) {
    setPixel(buf, w, h, 7, y, hexToRgba('#78350F'));
    setPixel(buf, w, h, 8, y, hexToRgba('#451A03'));
  }
  // Tiered foliage
  const tiers = [
    { topY: 1, h: 6, halfW: 3 },
    { topY: 5, h: 6, halfW: 5 },
    { topY: 9, h: 7, halfW: 6 },
  ];
  for (const t of tiers) {
    for (let dy = 0; dy < t.h; dy++) {
      const span = Math.max(0, Math.round((dy / (t.h - 1)) * t.halfW));
      for (let dx = -span; dx <= span; dx++) {
        const c =
          dx < 0
            ? hexToRgba('#84CC16')
            : dx === 0
              ? hexToRgba('#65A30D')
              : hexToRgba('#3F6212');
        setPixel(buf, w, h, 7 + dx + (dx > 0 ? 1 : 0), t.topY + dy, c);
        if (dx === 0) setPixel(buf, w, h, 8, t.topY + dy, hexToRgba('#4D7C0F'));
      }
    }
  }
  return {
    id: 'builtin-pine-tree',
    name: 'Iso Pine Tree',
    width: w,
    height: h,
    data: buf,
    builtIn: true,
    createdAt: 3,
  };
}

function buildCrate(): SpriteItem {
  const w = 14;
  const h = 14;
  const buf = createBuffer(w, h);
  stampIsoCube(buf, w, h, 1, 1, 12, 12, hexToRgba('#B45309'));
  // Diagonal brace highlight
  setPixel(buf, w, h, 3, 7, hexToRgba('#F59E0B'));
  setPixel(buf, w, h, 4, 8, hexToRgba('#F59E0B'));
  setPixel(buf, w, h, 5, 9, hexToRgba('#F59E0B'));
  return {
    id: 'builtin-crate',
    name: 'Wood Crate',
    width: w,
    height: h,
    data: buf,
    builtIn: true,
    createdAt: 4,
  };
}

export const BUILTIN_SPRITES: SpriteItem[] = [
  buildGrassBlock(),
  buildStoneBlock(),
  buildPineTree(),
  buildCrate(),
];
