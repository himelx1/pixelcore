import { getIsometricFaceColors, getShadowOffset } from './isometric';
import { getPixel, setPixel } from './pixelBuffer';
import { LightDirection, Point, RGBA, ShapeKind } from './types';

export function bresenhamLine(x0: number, y0: number, x1: number, y1: number): Point[] {
  const points: Point[] = [];
  let cx = Math.round(x0);
  let cy = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);

  const dx = Math.abs(tx - cx);
  const dy = Math.abs(ty - cy);
  const sx = cx < tx ? 1 : -1;
  const sy = cy < ty ? 1 : -1;
  let err = dx - dy;

  while (true) {
    points.push({ x: cx, y: cy });
    if (cx === tx && cy === ty) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
  return points;
}

/**
 * Removes redundant L-shaped corner pixels from a raw stroke point list (Aseprite pixel-perfect).
 */
export function filterPixelPerfect(points: Point[]): Point[] {
  if (points.length <= 2) return points;
  const filtered: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const prev = filtered[filtered.length - 1];
    const curr = points[i];
    if (prev && prev.x === curr.x && prev.y === curr.y) continue;
    filtered.push(curr);
  }

  const out: Point[] = [];
  for (let i = 0; i < filtered.length; i++) {
    if (i > 0 && i < filtered.length - 1) {
      const a = out[out.length - 1];
      const b = filtered[i];
      const c = filtered[i + 1];
      const isLCorner =
        (a.x === b.x && b.y === c.y && Math.abs(a.y - b.y) === 1 && Math.abs(b.x - c.x) === 1) ||
        (a.y === b.y && b.x === c.x && Math.abs(a.x - b.x) === 1 && Math.abs(b.y - c.y) === 1);
      if (isLCorner) {
        continue;
      }
    }
    out.push(filtered[i]);
  }
  return out;
}

export function stampBrush(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  size: number,
  color: RGBA
): void {
  const half = Math.floor((size - 1) / 2);
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      setPixel(buf, width, height, cx - half + dx, cy - half + dy, color);
    }
  }
}

export function floodFill(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  fillColor: RGBA
): boolean {
  if (startX < 0 || startY < 0 || startX >= width || startY >= height) return false;
  const target = getPixel(buf, width, height, startX, startY);
  if (
    target.r === fillColor.r &&
    target.g === fillColor.g &&
    target.b === fillColor.b &&
    target.a === fillColor.a
  ) {
    return false;
  }

  const matchTarget = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    return (
      buf[idx] === target.r &&
      buf[idx + 1] === target.g &&
      buf[idx + 2] === target.b &&
      buf[idx + 3] === target.a
    );
  };

  const visited = new Uint8Array(width * height);
  const stack: number[] = [startX, startY];
  visited[startY * width + startX] = 1;

  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;

    let lx = x;
    while (lx > 0 && !visited[y * width + (lx - 1)] && matchTarget(lx - 1, y)) {
      lx--;
      visited[y * width + lx] = 1;
    }

    let rx = x;
    while (rx < width - 1 && !visited[y * width + (rx + 1)] && matchTarget(rx + 1, y)) {
      rx++;
      visited[y * width + rx] = 1;
    }

    for (let px = lx; px <= rx; px++) {
      setPixel(buf, width, height, px, y, fillColor);
      if (y > 0 && !visited[(y - 1) * width + px] && matchTarget(px, y - 1)) {
        visited[(y - 1) * width + px] = 1;
        stack.push(px, y - 1);
      }
      if (y < height - 1 && !visited[(y + 1) * width + px] && matchTarget(px, y + 1)) {
        visited[(y + 1) * width + px] = 1;
        stack.push(px, y + 1);
      }
    }
  }
  return true;
}

export interface ShapeOptions {
  kind: ShapeKind;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: RGBA;
  filled: boolean;
  autoShade: boolean;
  castShadow: boolean;
  lightDirection: LightDirection;
}

/**
 * Generates pixel stamps { x, y, color } for any shape without mutating the source buffer directly,
 * making live preview and final commit identical.
 */
export function computeShapePixels(opts: ShapeOptions): { x: number; y: number; color: RGBA }[] {
  const { kind, x0, y0, x1, y1, color, filled, autoShade, castShadow, lightDirection } = opts;
  const out: { x: number; y: number; color: RGBA }[] = [];
  const seen = new Map<string, RGBA>();

  const put = (x: number, y: number, c: RGBA) => {
    seen.set(`${x},${y}`, c);
  };

  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);

  if (kind === 'line') {
    for (const p of bresenhamLine(x0, y0, x1, y1)) {
      put(p.x, p.y, color);
    }
  } else if (kind === 'rect') {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (filled || x === minX || x === maxX || y === minY || y === maxY) {
          put(x, y, color);
        }
      }
    }
  } else if (kind === 'ellipse') {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = Math.max(0.5, (maxX - minX) / 2);
    const ry = Math.max(0.5, (maxY - minY) / 2);

    if (filled) {
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const nx = (x - cx) / (rx + 0.35);
          const ny = (y - cy) / (ry + 0.35);
          if (nx * nx + ny * ny <= 1) {
            put(x, y, color);
          }
        }
      }
    } else {
      const steps = Math.max(16, Math.ceil((rx + ry) * 6));
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const px = Math.round(cx + Math.cos(angle) * rx);
        const py = Math.round(cy + Math.sin(angle) * ry);
        put(px, py, color);
      }
    }
  } else if (kind === 'isoDiamond') {
    // 2:1 isometric diamond inside bounding box, snapped so width = 4*r, height = 2*r (or derived from drag)
    const halfW = Math.max(1, Math.floor((maxX - minX) / 2));
    const halfH = Math.max(1, Math.floor(halfW / 2));
    const cx = Math.round((minX + maxX) / 2);
    const cy = Math.round((minY + maxY) / 2);

    for (let dy = -halfH; dy <= halfH; dy++) {
      const span = Math.round((1 - Math.abs(dy) / (halfH + 0.001)) * halfW);
      if (filled) {
        for (let dx = -span; dx <= span; dx++) {
          put(cx + dx, cy + dy, color);
        }
      } else {
        const prevSpan =
          Math.abs(dy) === halfH
            ? 0
            : Math.round((1 - (Math.abs(dy) + 1) / (halfH + 0.001)) * halfW);
        const edgeStart = Math.max(0, prevSpan);
        for (let dx = edgeStart; dx <= span; dx++) {
          put(cx + dx, cy + dy, color);
          put(cx - dx, cy + dy, color);
        }
        if (Math.abs(dy) === halfH) {
          put(cx, cy + dy, color);
        }
      }
    }
  } else if (kind === 'isoCube') {
    // Crisp 2:1 isometric cube with shaded top, left, right faces and optional cast shadow
    const spanX = Math.max(4, maxX - minX);
    const halfW = Math.max(2, Math.floor(spanX / 2));
    const halfH = Math.max(1, Math.floor(halfW / 2));
    const extrudeH = Math.max(2, Math.round(Math.max(halfW, (maxY - minY) * 0.55)));
    const cx = Math.round((minX + maxX) / 2);
    const topCy = minY + halfH;

    const faces = getIsometricFaceColors(color, lightDirection, autoShade);

    // Optional ground shadow cast behind/beside base
    if (castShadow) {
      const { dx: sdx, dy: sdy } = getShadowOffset(lightDirection);
      const baseCy = topCy + extrudeH;
      const shCx = cx + sdx * Math.max(1, Math.round(halfH * 0.6));
      const shCy = baseCy + sdy * Math.max(1, Math.round(halfH * 0.35)) + halfH;
      for (let dy = -halfH; dy <= halfH; dy++) {
        const rowSpan = Math.round((1 - Math.abs(dy) / (halfH + 0.001)) * halfW);
        for (let dx = -rowSpan; dx <= rowSpan; dx++) {
          put(shCx + dx, shCy + dy, faces.shadow);
        }
      }
    }

    // Left vertical face (from -halfW to 0)
    for (let dx = -halfW; dx <= 0; dx++) {
      const yOffset = Math.round(((halfW + dx) / halfW) * halfH);
      const startY = topCy + yOffset;
      for (let h = 0; h < extrudeH; h++) {
        put(cx + dx, startY + h, faces.left);
      }
    }

    // Right vertical face (from 0 to +halfW)
    for (let dx = 1; dx <= halfW; dx++) {
      const yOffset = Math.round(((halfW - dx) / halfW) * halfH);
      const startY = topCy + yOffset;
      for (let h = 0; h < extrudeH; h++) {
        put(cx + dx, startY + h, faces.right);
      }
    }

    // Top diamond face (drawn last so top ridge sits cleanly)
    for (let dy = -halfH; dy <= halfH; dy++) {
      const rowSpan = Math.round((1 - Math.abs(dy) / (halfH + 0.001)) * halfW);
      for (let dx = -rowSpan; dx <= rowSpan; dx++) {
        put(cx + dx, topCy + dy, faces.top);
      }
    }
  }

  seen.forEach((c, key) => {
    const [xStr, yStr] = key.split(',');
    out.push({ x: Number(xStr), y: Number(yStr), color: c });
  });
  return out;
}

/**
 * Computes a bounding box and binary mask from a closed polygon (for lasso selection).
 */
export function rasterizePolygonMask(
  points: Point[],
  canvasW: number,
  canvasH: number
): { x: number; y: number; width: number; height: number; mask: Uint8Array } | null {
  if (points.length < 3) return null;
  let minX = canvasW;
  let minY = canvasH;
  let maxX = -1;
  let maxY = -1;

  for (const p of points) {
    const cx = Math.max(0, Math.min(canvasW - 1, p.x));
    const cy = Math.max(0, Math.min(canvasH - 1, p.y));
    if (cx < minX) minX = cx;
    if (cy < minY) minY = cy;
    if (cx > maxX) maxX = cx;
    if (cy > maxY) maxY = cy;
  }

  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  if (width <= 0 || height <= 0) return null;

  const mask = new Uint8Array(width * height);
  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const xi = points[i].x + 0.5;
        const yi = points[i].y + 0.5;
        const xj = points[j].x + 0.5;
        const yj = points[j].y + 0.5;
        const intersect =
          yi > py + 0.5 !== yj > py + 0.5 &&
          px + 0.5 < ((xj - xi) * (py + 0.5 - yi)) / (yj - yi) + xi;
        if (intersect) inside = !inside;
      }
      if (inside) {
        mask[(py - minY) * width + (px - minX)] = 1;
      }
    }
  }
  return { x: minX, y: minY, width, height, mask };
}
