import { bresenhamLine } from './drawingAlgorithms';
import { clampByte, getIsometricFaceColors } from './isometric';
import {
  CardinalDir,
  CubeEdgeStyle,
  IsoFacing,
  LightDirection,
  LineDirectionMode,
  Point,
  RGBA,
  ShapeKind,
  ShapeOverlayState,
  TriangleStyle,
} from './types';

export interface PixelStamp {
  x: number;
  y: number;
  color: RGBA;
}

export interface TwoPointLineResult {
  stamps: PixelStamp[];
  snappedEnd: Point;
  label: string;
}

function makeMaskOps() {
  const map = new Map<string, RGBA>();
  const put = (x: number, y: number, color: RGBA) => {
    map.set(`${Math.round(x)},${Math.round(y)}`, color);
  };
  const has = (x: number, y: number) => map.has(`${Math.round(x)},${Math.round(y)}`);
  const toArray = (): PixelStamp[] => {
    const out: PixelStamp[] = [];
    map.forEach((color, key) => {
      const [xs, ys] = key.split(',');
      out.push({ x: Number(xs), y: Number(ys), color });
    });
    return out;
  };
  return { map, put, has, toArray };
}

function blendRgba(a: RGBA, b: RGBA, t: number): RGBA {
  return {
    r: clampByte(a.r + (b.r - a.r) * t),
    g: clampByte(a.g + (b.g - a.g) * t),
    b: clampByte(a.b + (b.b - a.b) * t),
    a: a.a,
  };
}

function lightenRgba(c: RGBA, amount: number): RGBA {
  return blendRgba(c, { r: 255, g: 252, b: 238, a: c.a }, amount);
}

/**
 * Generates a 2-Point line (2D Horizontal/Vertical/Free or Iso Horizontal/Vertical/Diagonal)
 * enforcing row/column alignment and selectable isometric horizontal pixel steps.
 */
export function computeTwoPointLine(opts: {
  kind: 'line' | 'isoLine';
  start: Point;
  end: Point;
  lineMode: LineDirectionMode;
  isoStep: number;
  color: RGBA;
}): TwoPointLineResult {
  const { kind, start, end, lineMode, isoStep, color } = opts;
  const { put, toArray } = makeMaskOps();

  const resolvedMode =
    kind === 'line'
      ? lineMode === 'diag'
        ? 'free'
        : lineMode
      : lineMode === 'free'
        ? 'diag'
        : lineMode;

  if (resolvedMode === 'horiz') {
    const snappedEnd: Point = { x: end.x, y: start.y };
    const pts = bresenhamLine(start.x, start.y, snappedEnd.x, start.y);
    for (const p of pts) put(p.x, p.y, color);
    return {
      stamps: toArray(),
      snappedEnd,
      label: `${pts.length}px · Row ${start.y}`,
    };
  }

  if (resolvedMode === 'vert') {
    const snappedEnd: Point = { x: start.x, y: end.y };
    const pts = bresenhamLine(start.x, start.y, start.x, snappedEnd.y);
    for (const p of pts) put(p.x, p.y, color);
    return {
      stamps: toArray(),
      snappedEnd,
      label: `${pts.length}px · Col ${start.x}`,
    };
  }

  if (kind === 'isoLine' && resolvedMode === 'diag') {
    const step = Math.max(1, Math.min(4, Math.round(isoStep)));
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (dx === 0 && dy === 0) {
      put(start.x, start.y, color);
      return {
        stamps: toArray(),
        snappedEnd: start,
        label: `1px · ${step}px/row`,
      };
    }
    const sx = dx >= 0 ? 1 : -1;
    const sy = dy >= 0 ? 1 : -1;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const rows = Math.max(0, Math.round((absDx / step + absDy) / 2));
    for (let r = 0; r <= rows; r++) {
      const ry = start.y + sy * r;
      const rx = start.x + sx * r * step;
      for (let i = 0; i < step; i++) {
        put(rx + sx * i, ry, color);
      }
    }
    const snappedEnd: Point = {
      x: start.x + sx * (rows * step + step - 1),
      y: start.y + sy * rows,
    };
    return {
      stamps: toArray(),
      snappedEnd,
      label: `${step}px/row · ${rows + 1}r · ${(rows + 1) * step}px`,
    };
  }

  // 2D Free line
  const pts = bresenhamLine(start.x, start.y, end.x, end.y);
  for (const p of pts) put(p.x, p.y, color);
  const w = Math.abs(end.x - start.x) + 1;
  const h = Math.abs(end.y - start.y) + 1;
  return {
    stamps: toArray(),
    snappedEnd: end,
    label: `${pts.length}px (${w}×${h})`,
  };
}

function generateBox(x: number, y: number, w: number, h: number, filled: boolean, color: RGBA): PixelStamp[] {
  const { put, toArray } = makeMaskOps();
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      if (filled || px === x || px === x + w - 1 || py === y || py === y + h - 1) {
        put(px, py, color);
      }
    }
  }
  return toArray();
}

function generateRound(x: number, y: number, w: number, h: number, filled: boolean, color: RGBA): PixelStamp[] {
  const { put, toArray } = makeMaskOps();
  if (w <= 1 && h <= 1) {
    put(x, y, color);
    return toArray();
  }
  const cx = x + (w - 1) / 2;
  const cy = y + (h - 1) / 2;
  const rx = Math.max(0.5, (w - 1) / 2);
  const ry = Math.max(0.5, (h - 1) / 2);
  const inside = (px: number, py: number) => {
    const nx = (px - cx) / (rx + 0.35);
    const ny = (py - cy) / (ry + 0.35);
    return nx * nx + ny * ny <= 1;
  };

  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      if (!inside(px, py)) continue;
      if (filled) {
        put(px, py, color);
      } else {
        const isEdge =
          !inside(px - 1, py) ||
          !inside(px + 1, py) ||
          !inside(px, py - 1) ||
          !inside(px, py + 1);
        if (isEdge) put(px, py, color);
      }
    }
  }
  return toArray();
}

function generateTriangle(
  x: number,
  y: number,
  w: number,
  h: number,
  filled: boolean,
  triStyle: TriangleStyle,
  triDir: CardinalDir,
  color: RGBA
): PixelStamp[] {
  const { put, toArray } = makeMaskOps();
  const x0 = x;
  const x1 = x + Math.max(1, w) - 1;
  const y0 = y;
  const y1 = y + Math.max(1, h) - 1;
  const midX = Math.round((x0 + x1) / 2);
  const midY = Math.round((y0 + y1) / 2);

  let pA: Point;
  let pB: Point;
  let pC: Point;

  if (triStyle === 'isosceles') {
    if (triDir === 'up') {
      pA = { x: midX, y: y0 };
      pB = { x: x0, y: y1 };
      pC = { x: x1, y: y1 };
    } else if (triDir === 'down') {
      pA = { x: midX, y: y1 };
      pB = { x: x0, y: y0 };
      pC = { x: x1, y: y0 };
    } else if (triDir === 'left') {
      pA = { x: x0, y: midY };
      pB = { x: x1, y: y0 };
      pC = { x: x1, y: y1 };
    } else {
      pA = { x: x1, y: midY };
      pB = { x: x0, y: y0 };
      pC = { x: x0, y: y1 };
    }
  } else {
    // Right triangle rotated cleanly across 4 orientations
    if (triDir === 'up') {
      pA = { x: x0, y: y0 };
      pB = { x: x0, y: y1 };
      pC = { x: x1, y: y1 };
    } else if (triDir === 'right') {
      pA = { x: x0, y: y0 };
      pB = { x: x1, y: y0 };
      pC = { x: x0, y: y1 };
    } else if (triDir === 'down') {
      pA = { x: x1, y: y0 };
      pB = { x: x1, y: y1 };
      pC = { x: x0, y: y1 };
    } else {
      pA = { x: x0, y: y0 };
      pB = { x: x1, y: y0 };
      pC = { x: x1, y: y1 };
    }
  }

  // Always draw crisp integer outline edges
  const edges = [
    ...bresenhamLine(pA.x, pA.y, pB.x, pB.y),
    ...bresenhamLine(pB.x, pB.y, pC.x, pC.y),
    ...bresenhamLine(pC.x, pC.y, pA.x, pA.y),
  ];

  if (filled) {
    // Fill interior between edge spans per scanline
    const rowBounds = new Map<number, { min: number; max: number }>();
    for (const p of edges) {
      put(p.x, p.y, color);
      const cur = rowBounds.get(p.y);
      if (!cur) rowBounds.set(p.y, { min: p.x, max: p.x });
      else {
        if (p.x < cur.min) cur.min = p.x;
        if (p.x > cur.max) cur.max = p.x;
      }
    }
    rowBounds.forEach((b, py) => {
      for (let px = b.min; px <= b.max; px++) {
        put(px, py, color);
      }
    });
  } else {
    for (const p of edges) put(p.x, p.y, color);
  }

  return toArray();
}

function isoDiamondRowBounds(x: number, w: number, h: number): { row: number; xStart: number; xEnd: number }[] {
  const safeW = Math.max(2, w);
  const safeH = Math.max(2, h);
  const evenH = safeH % 2 === 0;
  const maxD = Math.floor((safeH - 1) / 2);
  const denom = maxD + (evenH ? 1 : 0.5);
  const out: { row: number; xStart: number; xEnd: number }[] = [];

  for (let r = 0; r < safeH; r++) {
    const d = r < safeH / 2 ? r : safeH - 1 - r;
    let rowW =
      maxD === 0
        ? safeW
        : Math.max(1, Math.min(safeW, Math.round(((d + (evenH ? 1 : 0.5)) / denom) * safeW)));
    if (rowW % 2 !== safeW % 2) {
      rowW = Math.min(safeW, rowW + 1);
    }
    const pad = Math.floor((safeW - rowW) / 2);
    out.push({ row: r, xStart: x + pad, xEnd: x + pad + rowW - 1 });
  }
  return out;
}

function generateIsoTile(x: number, y: number, w: number, h: number, filled: boolean, color: RGBA): PixelStamp[] {
  const rows = isoDiamondRowBounds(x, w, h);
  const { put, toArray } = makeMaskOps();
  const maskSet = new Set<string>();
  for (const r of rows) {
    const py = y + r.row;
    for (let px = r.xStart; px <= r.xEnd; px++) {
      maskSet.add(`${px},${py}`);
    }
  }
  for (const r of rows) {
    const py = y + r.row;
    for (let px = r.xStart; px <= r.xEnd; px++) {
      if (filled) {
        put(px, py, color);
      } else {
        const isEdge =
          !maskSet.has(`${px - 1},${py}`) ||
          !maskSet.has(`${px + 1},${py}`) ||
          !maskSet.has(`${px},${py - 1}`) ||
          !maskSet.has(`${px},${py + 1}`);
        if (isEdge) put(px, py, color);
      }
    }
  }
  return toArray();
}

export function getCubeTopHeight(width: number): number {
  return Math.max(4, Math.round(Math.max(4, width) / 2));
}

function generateIsoCube(
  x: number,
  y: number,
  w: number,
  totalH: number,
  filled: boolean,
  edgeStyle: CubeEdgeStyle,
  autoShade: boolean,
  lightDir: LightDirection,
  color: RGBA
): PixelStamp[] {
  const safeW = Math.max(4, w);
  const topH = getCubeTopHeight(safeW);
  const wallH = Math.max(2, totalH - topH);
  const faces = getIsometricFaceColors(color, lightDir, autoShade);
  const { put, toArray } = makeMaskOps();

  const topRows = isoDiamondRowBounds(x, safeW, topH);
  const midRowIdx = Math.floor(topH / 2);
  const centerSplitX = x + safeW / 2;

  // Build occupancy mask for crisp outer-rim / wireframe detection
  const silhouette = new Set<string>();
  const paint = (px: number, py: number, c: RGBA) => {
    silhouette.add(`${px},${py}`);
    put(px, py, c);
  };

  // Bottom half of the top diamond extrudes straight down by wallH pixels
  for (let r = midRowIdx; r < topRows.length; r++) {
    const info = topRows[r];
    const baseY = y + info.row;
    for (let px = info.xStart; px <= info.xEnd; px++) {
      const faceColor = px < centerSplitX ? faces.left : faces.right;
      for (let dz = 1; dz <= wallH; dz++) {
        paint(px, baseY + dz, faceColor);
      }
    }
  }

  // Top face sits over the top diamond
  for (const info of topRows) {
    const py = y + info.row;
    for (let px = info.xStart; px <= info.xEnd; px++) {
      paint(px, py, faces.top);
    }
  }

  if (!filled) {
    // Wireframe: crisp outer silhouette + inner Y-junction
    const { put: putWire, toArray: wireArray } = makeMaskOps();
    silhouette.forEach((key) => {
      const [xs, ys] = key.split(',');
      const px = Number(xs);
      const py = Number(ys);
      const isOuter =
        !silhouette.has(`${px - 1},${py}`) ||
        !silhouette.has(`${px + 1},${py}`) ||
        !silhouette.has(`${px},${py - 1}`) ||
        !silhouette.has(`${px},${py + 1}`);
      if (isOuter) putWire(px, py, color);
    });
    // Lower edge of top face (V-ridge)
    for (let r = midRowIdx; r < topRows.length; r++) {
      const info = topRows[r];
      const py = y + info.row;
      putWire(info.xStart, py, color);
      putWire(info.xEnd, py, color);
      if (r === topRows.length - 1) {
        for (let px = info.xStart; px <= info.xEnd; px++) putWire(px, py, color);
      }
    }
    // Vertical center spine
    const spineY = y + topH - 1;
    const spineX = Math.floor(centerSplitX);
    for (let dz = 0; dz <= wallH; dz++) {
      putWire(spineX, spineY + dz, color);
      if (safeW % 2 === 0) putWire(spineX - 1, spineY + dz, color);
    }
    return wireArray();
  }

  if (edgeStyle === 'inner' || edgeStyle === 'full') {
    const innerCol = edgeStyle === 'inner' ? lightenRgba(faces.top, 0.25) : faces.edge;
    // Lower V-crease of top diamond
    for (let r = midRowIdx; r < topRows.length; r++) {
      const info = topRows[r];
      const py = y + info.row;
      put(info.xStart, py, innerCol);
      put(info.xEnd, py, innerCol);
      if (r === topRows.length - 1) {
        for (let px = info.xStart; px <= info.xEnd; px++) put(px, py, innerCol);
      }
    }
    // Center vertical crease
    const spineY = y + topH - 1;
    const spineX = Math.floor(centerSplitX);
    for (let dz = 0; dz <= wallH; dz++) {
      put(spineX, spineY + dz, innerCol);
    }
  }

  if (edgeStyle === 'full') {
    silhouette.forEach((key) => {
      const [xs, ys] = key.split(',');
      const px = Number(xs);
      const py = Number(ys);
      const isOuter =
        !silhouette.has(`${px - 1},${py}`) ||
        !silhouette.has(`${px + 1},${py}`) ||
        !silhouette.has(`${px},${py - 1}`) ||
        !silhouette.has(`${px},${py + 1}`);
      if (isOuter) put(px, py, faces.edge);
    });
  }

  return toArray();
}

function generateIsoStairs(
  x: number,
  y: number,
  w: number,
  steps: number,
  rise: number,
  facing: IsoFacing,
  filled: boolean,
  autoShade: boolean,
  lightDir: LightDirection,
  color: RGBA
): PixelStamp[] {
  const safeW = Math.max(6, w);
  const safeSteps = Math.max(2, Math.min(8, steps));
  const safeRise = Math.max(1, Math.min(6, rise));
  const topH = getCubeTopHeight(safeW);
  const halfW = (safeW - 1) / 2;
  const halfH = (topH - 1) / 2;
  const cx = x + halfW;
  const totalWallH = safeSteps * safeRise;
  const faces = getIsometricFaceColors(color, lightDir, autoShade);
  const { map, put } = makeMaskOps();

  const density = Math.max(safeW, topH) * 2;

  const paintPoint = (px: number, py: number, c: RGBA) => {
    const rx = Math.round(px);
    const finalX = facing === 'left' ? Math.round(x + safeW - 1 - (rx - x)) : rx;
    put(finalX, Math.round(py), c);
  };

  // Painter's algorithm from back slice (s=0, highest) to front slice (s=steps-1, lowest)
  for (let s = 0; s < safeSteps; s++) {
    const v0 = s / safeSteps;
    const v1 = (s + 1) / safeSteps;
    const drop = s * safeRise;
    const vSamples = Math.max(4, Math.ceil(density / safeSteps));
    const uSamples = Math.max(8, density);

    // 1. Side cheek (at u = 1, right flank)
    const cheekColor = facing === 'right' ? faces.right : faces.left;
    for (let vi = 0; vi <= vSamples; vi++) {
      const v = v0 + (vi / vSamples) * (v1 - v0);
      const px = cx + (1 - v) * halfW;
      const topPy = y + (1 + v) * halfH + drop;
      const botPy = y + (1 + v) * halfH + totalWallH;
      for (let py = Math.round(topPy); py <= Math.round(botPy); py++) {
        paintPoint(px, py, cheekColor);
      }
    }

    // 2. Front riser (at v = v1)
    const riserColor = facing === 'right' ? faces.left : faces.right;
    for (let ui = 0; ui <= uSamples; ui++) {
      const u = ui / uSamples;
      const px = cx + (u - v1) * halfW;
      const topPy = y + (u + v1) * halfH + drop;
      const nextPy = topPy + safeRise;
      for (let py = Math.round(topPy); py <= Math.round(nextPy); py++) {
        paintPoint(px, py, riserColor);
      }
    }

    // 3. Top tread (v in [v0..v1])
    for (let vi = 0; vi <= vSamples; vi++) {
      const v = v0 + (vi / vSamples) * (v1 - v0);
      for (let ui = 0; ui <= uSamples; ui++) {
        const u = ui / uSamples;
        const px = cx + (u - v) * halfW;
        const py = y + (u + v) * halfH + drop;
        paintPoint(px, py, faces.top);
      }
    }
  }

  if (!filled) {
    const { put: putWire, toArray: wireArray } = makeMaskOps();
    map.forEach((_, key) => {
      const [xs, ys] = key.split(',');
      const px = Number(xs);
      const py = Number(ys);
      const isEdge =
        !map.has(`${px - 1},${py}`) ||
        !map.has(`${px + 1},${py}`) ||
        !map.has(`${px},${py - 1}`) ||
        !map.has(`${px},${py + 1}`);
      if (isEdge) putWire(px, py, color);
    });
    return wireArray();
  }

  const out: PixelStamp[] = [];
  map.forEach((c, key) => {
    const [xs, ys] = key.split(',');
    out.push({ x: Number(xs), y: Number(ys), color: c });
  });
  return out;
}

function generateIsoRamp(
  x: number,
  y: number,
  w: number,
  totalH: number,
  facing: IsoFacing,
  filled: boolean,
  autoShade: boolean,
  lightDir: LightDirection,
  color: RGBA
): PixelStamp[] {
  const safeW = Math.max(6, w);
  const topH = getCubeTopHeight(safeW);
  const wallH = Math.max(3, totalH - topH);
  const halfW = (safeW - 1) / 2;
  const halfH = (topH - 1) / 2;
  const cx = x + halfW;
  const faces = getIsometricFaceColors(color, lightDir, autoShade);
  const { map, put } = makeMaskOps();

  const density = Math.max(safeW, topH) * 2;
  const slopeFaceColor =
    autoShade
      ? blendRgba(faces.top, facing === 'right' ? faces.left : faces.right, 0.35)
      : color;
  const cheekColor = facing === 'right' ? faces.right : faces.left;

  const paintPoint = (px: number, py: number, c: RGBA) => {
    const rx = Math.round(px);
    const finalX = facing === 'left' ? Math.round(x + safeW - 1 - (rx - x)) : rx;
    put(finalX, Math.round(py), c);
  };

  // Side triangle wall at u = 1
  for (let vi = 0; vi <= density; vi++) {
    const v = vi / density;
    const px = cx + (1 - v) * halfW;
    const slopeTop = y + (1 + v) * halfH + v * wallH;
    const baseBot = y + (1 + v) * halfH + wallH;
    for (let py = Math.round(slopeTop); py <= Math.round(baseBot); py++) {
      paintPoint(px, py, cheekColor);
    }
  }

  // Sloped ramp plane (u in [0..1], v in [0..1])
  for (let vi = 0; vi <= density; vi++) {
    const v = vi / density;
    const drop = v * wallH;
    for (let ui = 0; ui <= density; ui++) {
      const u = ui / density;
      const px = cx + (u - v) * halfW;
      const py = y + (u + v) * halfH + drop;
      paintPoint(px, py, slopeFaceColor);
    }
  }

  if (!filled) {
    const { put: putWire, toArray: wireArray } = makeMaskOps();
    map.forEach((_, key) => {
      const [xs, ys] = key.split(',');
      const px = Number(xs);
      const py = Number(ys);
      const isEdge =
        !map.has(`${px - 1},${py}`) ||
        !map.has(`${px + 1},${py}`) ||
        !map.has(`${px},${py - 1}`) ||
        !map.has(`${px},${py + 1}`);
      if (isEdge) putWire(px, py, color);
    });
    return wireArray();
  }

  const out: PixelStamp[] = [];
  map.forEach((c, key) => {
    const [xs, ys] = key.split(',');
    out.push({ x: Number(xs), y: Number(ys), color: c });
  });
  return out;
}

function generateIsoCylinder(
  x: number,
  y: number,
  w: number,
  h: number,
  filled: boolean,
  autoShade: boolean,
  lightDir: LightDirection,
  color: RGBA
): PixelStamp[] {
  const safeW = Math.max(4, w);
  const safeH = Math.max(6, h);
  const capH = Math.max(4, Math.min(Math.floor(safeH * 0.55), Math.round(safeW / 2)));
  const wallH = Math.max(2, safeH - capH);
  const cx = x + (safeW - 1) / 2;
  const rx = Math.max(0.5, (safeW - 1) / 2);
  const ry = Math.max(0.5, (capH - 1) / 2);
  const topCy = y + ry;
  const botCy = y + wallH + ry;

  const faces = getIsometricFaceColors(color, lightDir, autoShade);
  const highlightTone = lightenRgba(faces.top, 0.25);
  const midTone = lightenRgba(color, 0.08);
  const lightOnLeft = lightDir === 'top-left' || lightDir === 'bottom-left';
  const lightCenter = lightOnLeft ? -0.4 : 0.4;

  const getBodyShade = (px: number): RGBA => {
    if (!autoShade) return color;
    const nx = (px - cx) / Math.max(1, rx); // -1..1
    const dist = Math.abs(nx - lightCenter);
    if (dist < 0.28) return highlightTone;
    if (dist < 0.65) return midTone;
    if (dist < 1.15) return faces.left;
    return faces.right;
  };

  const { map, put } = makeMaskOps();

  // Body & bottom ellipse
  for (let px = x; px < x + safeW; px++) {
    const nx = (px - cx) / (rx + 0.35);
    if (Math.abs(nx) > 1) continue;
    const dyMax = Math.sqrt(Math.max(0, 1 - nx * nx)) * (ry + 0.35);
    const yStart = Math.round(topCy);
    const yEnd = Math.min(y + safeH - 1, Math.round(botCy + dyMax));
    const col = getBodyShade(px);
    for (let py = yStart; py <= yEnd; py++) {
      put(px, py, col);
    }
  }

  // Top ellipse cap
  for (let py = y; py <= Math.round(topCy + ry + 0.5); py++) {
    for (let px = x; px < x + safeW; px++) {
      const nx = (px - cx) / (rx + 0.35);
      const ny = (py - topCy) / (ry + 0.35);
      if (nx * nx + ny * ny <= 1) {
        put(px, py, faces.top);
      }
    }
  }

  if (!filled) {
    const { put: putWire, toArray: wireArray } = makeMaskOps();
    map.forEach((_, key) => {
      const [xs, ys] = key.split(',');
      const px = Number(xs);
      const py = Number(ys);
      const isEdge =
        !map.has(`${px - 1},${py}`) ||
        !map.has(`${px + 1},${py}`) ||
        !map.has(`${px},${py - 1}`) ||
        !map.has(`${px},${py + 1}`);
      if (isEdge) putWire(px, py, color);
    });
    // Also draw lower rim of top ellipse
    for (let px = x; px < x + safeW; px++) {
      const nx = (px - cx) / (rx + 0.35);
      if (Math.abs(nx) > 1) continue;
      const dyMax = Math.sqrt(Math.max(0, 1 - nx * nx)) * (ry + 0.35);
      putWire(px, Math.round(topCy + dyMax), color);
    }
    return wireArray();
  }

  const out: PixelStamp[] = [];
  map.forEach((c, key) => {
    const [xs, ys] = key.split(',');
    out.push({ x: Number(xs), y: Number(ys), color: c });
  });
  return out;
}

function generateIsoDome(
  x: number,
  y: number,
  w: number,
  h: number,
  filled: boolean,
  autoShade: boolean,
  lightDir: LightDirection,
  color: RGBA
): PixelStamp[] {
  const safeW = Math.max(5, w);
  const safeH = Math.max(5, h);
  const baseRy = Math.max(1.5, Math.min(safeH * 0.32, safeW * 0.16));
  const domeCy = y + safeH - 1 - baseRy;
  const cx = x + (safeW - 1) / 2;
  const rx = Math.max(1, (safeW - 1) / 2);
  const domeRy = Math.max(2, domeCy - y);

  const faces = getIsometricFaceColors(color, lightDir, autoShade);
  const hiTone = lightenRgba(faces.top, 0.25);
  const lx = lightDir === 'top-left' || lightDir === 'bottom-left' ? -0.52 : 0.52;
  const ly = lightDir === 'top-left' || lightDir === 'top-right' ? -0.58 : 0.35;
  const lz = 0.62;

  const { map, put } = makeMaskOps();

  for (let py = y; py < y + safeH; py++) {
    for (let px = x; px < x + safeW; px++) {
      const nx = (px - cx) / (rx + 0.35);
      const ny = py <= domeCy ? (py - domeCy) / (domeRy + 0.35) : (py - domeCy) / (baseRy + 0.35);
      const r2 = nx * nx + ny * ny;
      if (r2 > 1) continue;

      if (!autoShade) {
        put(px, py, color);
        continue;
      }

      const nz = Math.sqrt(Math.max(0, 1 - r2));
      const dot = nx * lx + ny * ly + nz * lz;
      let tone: RGBA;
      if (py > domeCy + baseRy * 0.25) {
        tone = faces.right;
      } else if (dot > 0.68) {
        tone = hiTone;
      } else if (dot > 0.32) {
        tone = faces.top;
      } else if (dot > -0.05) {
        tone = faces.left;
      } else {
        tone = faces.right;
      }
      put(px, py, tone);
    }
  }

  if (!filled) {
    const { put: putWire, toArray: wireArray } = makeMaskOps();
    map.forEach((_, key) => {
      const [xs, ys] = key.split(',');
      const px = Number(xs);
      const py = Number(ys);
      const isEdge =
        !map.has(`${px - 1},${py}`) ||
        !map.has(`${px + 1},${py}`) ||
        !map.has(`${px},${py - 1}`) ||
        !map.has(`${px},${py + 1}`);
      if (isEdge) putWire(px, py, color);
    });
    return wireArray();
  }

  const out: PixelStamp[] = [];
  map.forEach((c, key) => {
    const [xs, ys] = key.split(',');
    out.push({ x: Number(xs), y: Number(ys), color: c });
  });
  return out;
}

/**
 * Computes exact pixel stamps for any ShapeOverlayState without mutating buffers.
 */
export function computeOverlayShapePixels(
  overlay: ShapeOverlayState,
  color: RGBA,
  lightDirection: LightDirection
): PixelStamp[] {
  const { kind, x, y, width, height, filled } = overlay;

  if (kind === 'line' || kind === 'isoLine') {
    const start: Point = { x, y };
    const end: Point = {
      x: overlay.x2 ?? x + Math.max(1, width) - 1,
      y: overlay.y2 ?? y + Math.max(1, height) - 1,
    };
    return computeTwoPointLine({
      kind,
      start,
      end,
      lineMode: overlay.lineMode,
      isoStep: overlay.isoStep,
      color,
    }).stamps;
  }

  if (kind === 'box') {
    return generateBox(x, y, Math.max(1, width), Math.max(1, height), filled, color);
  }
  if (kind === 'round') {
    return generateRound(x, y, Math.max(1, width), Math.max(1, height), filled, color);
  }
  if (kind === 'triangle') {
    return generateTriangle(
      x,
      y,
      Math.max(2, width),
      Math.max(2, height),
      filled,
      overlay.triStyle,
      overlay.triDir,
      color
    );
  }
  if (kind === 'isoTile') {
    return generateIsoTile(x, y, Math.max(2, width), Math.max(2, height), filled, color);
  }
  if (kind === 'isoCube') {
    return generateIsoCube(
      x,
      y,
      Math.max(4, width),
      Math.max(6, height),
      filled,
      overlay.cubeEdgeStyle,
      overlay.autoShade,
      lightDirection,
      color
    );
  }
  if (kind === 'isoStairs') {
    return generateIsoStairs(
      x,
      y,
      Math.max(6, width),
      overlay.stairsSteps,
      overlay.stairsRise,
      overlay.isoFacing,
      filled,
      overlay.autoShade,
      lightDirection,
      color
    );
  }
  if (kind === 'isoRamp') {
    return generateIsoRamp(
      x,
      y,
      Math.max(6, width),
      Math.max(7, height),
      overlay.isoFacing,
      filled,
      overlay.autoShade,
      lightDirection,
      color
    );
  }
  if (kind === 'isoCylinder') {
    return generateIsoCylinder(
      x,
      y,
      Math.max(4, width),
      Math.max(6, height),
      filled,
      overlay.autoShade,
      lightDirection,
      color
    );
  }
  if (kind === 'isoDome') {
    return generateIsoDome(
      x,
      y,
      Math.max(5, width),
      Math.max(5, height),
      filled,
      overlay.autoShade,
      lightDirection,
      color
    );
  }
  return [];
}

/**
 * Returns the exact bounding box covering the active ShapeOverlayState for overlay guides and live readout.
 */
export function getShapeOverlayBounds(overlay: ShapeOverlayState): {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
} {
  if (overlay.kind === 'line' || overlay.kind === 'isoLine') {
    const start = { x: overlay.x, y: overlay.y };
    const end = {
      x: overlay.x2 ?? overlay.x + Math.max(1, overlay.width) - 1,
      y: overlay.y2 ?? overlay.y + Math.max(1, overlay.height) - 1,
    };
    const res = computeTwoPointLine({
      kind: overlay.kind,
      start,
      end,
      lineMode: overlay.lineMode,
      isoStep: overlay.isoStep,
      color: { r: 255, g: 255, b: 255, a: 255 },
    });
    const minX = Math.min(start.x, res.snappedEnd.x);
    const maxX = Math.max(start.x, res.snappedEnd.x);
    const minY = Math.min(start.y, res.snappedEnd.y);
    const maxY = Math.max(start.y, res.snappedEnd.y);
    return {
      x: minX,
      y: minY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
      label: res.label,
    };
  }

  if (overlay.kind === 'isoCube') {
    const w = Math.max(4, overlay.width);
    const topH = getCubeTopHeight(w);
    const h = Math.max(topH + 2, overlay.height);
    const wallH = h - topH;
    return {
      x: overlay.x,
      y: overlay.y,
      width: w,
      height: h,
      label: `W${w} · Wall ${wallH}`,
    };
  }

  if (overlay.kind === 'isoStairs') {
    const w = Math.max(6, overlay.width);
    const topH = getCubeTopHeight(w);
    const totalH = topH + overlay.stairsSteps * overlay.stairsRise;
    return {
      x: overlay.x,
      y: overlay.y,
      width: w,
      height: totalH,
      label: `${overlay.stairsSteps} steps · ${w}×${totalH}`,
    };
  }

  if (overlay.kind === 'isoRamp') {
    const w = Math.max(6, overlay.width);
    const topH = getCubeTopHeight(w);
    const h = Math.max(topH + 3, overlay.height);
    return {
      x: overlay.x,
      y: overlay.y,
      width: w,
      height: h,
      label: `${w}×${h} (Slope ${h - topH})`,
    };
  }

  return {
    x: overlay.x,
    y: overlay.y,
    width: Math.max(1, overlay.width),
    height: Math.max(1, overlay.height),
    label: `${Math.max(1, overlay.width)}×${Math.max(1, overlay.height)}`,
  };
}

export function getDefaultOverlaySize(kind: ShapeKind, canvasW: number, canvasH: number): {
  width: number;
  height: number;
} {
  const base = Math.max(8, Math.min(20, Math.floor(Math.min(canvasW, canvasH) / 3)));
  switch (kind) {
    case 'line':
    case 'isoLine':
      return { width: Math.max(6, Math.min(16, base)), height: Math.max(4, Math.floor(base / 2)) };
    case 'box':
    case 'round':
    case 'triangle':
      return { width: base, height: base };
    case 'isoTile': {
      const w = Math.max(8, base % 2 === 0 ? base : base + 1);
      return { width: w, height: Math.max(4, Math.round(w / 2)) };
    }
    case 'isoCube': {
      const w = Math.max(8, base % 2 === 0 ? base : base + 1);
      const topH = getCubeTopHeight(w);
      return { width: w, height: topH + Math.max(6, Math.round(w * 0.6)) };
    }
    case 'isoStairs': {
      const w = Math.max(12, base % 2 === 0 ? base : base + 1);
      const topH = getCubeTopHeight(w);
      return { width: w, height: topH + 8 };
    }
    case 'isoRamp': {
      const w = Math.max(10, base % 2 === 0 ? base : base + 1);
      const topH = getCubeTopHeight(w);
      return { width: w, height: topH + Math.max(6, Math.round(w * 0.5)) };
    }
    case 'isoCylinder': {
      const w = Math.max(8, base % 2 === 0 ? base : base + 1);
      return { width: w, height: Math.max(12, Math.round(w * 1.25)) };
    }
    case 'isoDome': {
      const w = Math.max(10, base % 2 === 0 ? base : base + 1);
      return { width: w, height: Math.max(8, Math.round(w * 0.75)) };
    }
  }
}
