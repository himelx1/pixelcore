import { adjustPixelBrightness } from './isometric';
import { getPixel, setPixel } from './pixelBuffer';
import { Point, RGBA } from './types';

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

/**
 * Flood-shade fill: shifts the tonal brightness of an entire contiguous matching-color region.
 */
export function floodShadeFill(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  direction: 1 | -1,
  intensityStep: number
): boolean {
  if (startX < 0 || startY < 0 || startX >= width || startY >= height) return false;
  const target = getPixel(buf, width, height, startX, startY);
  if (target.a === 0) return false;

  const shifted = adjustPixelBrightness(target, direction, intensityStep);
  if (
    shifted.r === target.r &&
    shifted.g === target.g &&
    shifted.b === target.b &&
    shifted.a === target.a
  ) {
    return false;
  }
  return floodFill(buf, width, height, startX, startY, shifted);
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
