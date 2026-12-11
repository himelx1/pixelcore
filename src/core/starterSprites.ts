import { computeShapePixels } from './drawingAlgorithms';
import { hexToRgba } from './isometric';
import { createBuffer, setPixel } from './pixelBuffer';
import { SpriteItem } from './types';

function buildGrassBlock(): SpriteItem {
  const w = 16;
  const h = 16;
  const buf = createBuffer(w, h);
  // Dirt base cube
  const dirt = computeShapePixels({
    kind: 'isoCube',
    x0: 1,
    y0: 2,
    x1: 14,
    y1: 14,
    color: hexToRgba('#8B5E3C'),
    filled: true,
    autoShade: true,
    castShadow: false,
    lightDirection: 'top-left',
  });
  for (const p of dirt) setPixel(buf, w, h, p.x, p.y, p.color);

  // Grass top diamond + 2px grass overhang
  const grass = computeShapePixels({
    kind: 'isoDiamond',
    x0: 1,
    y0: 2,
    x1: 14,
    y1: 8,
    color: hexToRgba('#65A30D'),
    filled: true,
    autoShade: true,
    castShadow: false,
    lightDirection: 'top-left',
  });
  for (const p of grass) {
    setPixel(buf, w, h, p.x, p.y, hexToRgba('#84CC16'));
  }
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
  const cube = computeShapePixels({
    kind: 'isoCube',
    x0: 1,
    y0: 1,
    x1: 14,
    y1: 14,
    color: hexToRgba('#64748B'),
    filled: true,
    autoShade: true,
    castShadow: false,
    lightDirection: 'top-left',
  });
  for (const p of cube) setPixel(buf, w, h, p.x, p.y, p.color);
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
  const cube = computeShapePixels({
    kind: 'isoCube',
    x0: 1,
    y0: 1,
    x1: 12,
    y1: 12,
    color: hexToRgba('#B45309'),
    filled: true,
    autoShade: true,
    castShadow: false,
    lightDirection: 'top-left',
  });
  for (const p of cube) setPixel(buf, w, h, p.x, p.y, p.color);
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
