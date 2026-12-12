import { getShadowOffset, hexToRgba, rgbaToHex } from './isometric';
import { LightDirection, RGBA } from './types';

export function createBuffer(width: number, height: number): Uint8ClampedArray {
  return new Uint8ClampedArray(width * height * 4);
}

export function cloneBuffer(src: Uint8ClampedArray): Uint8ClampedArray {
  return new Uint8ClampedArray(src);
}

export function getPixel(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number
): RGBA {
  if (x < 0 || y < 0 || x >= width || y >= height) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  const idx = (y * width + x) * 4;
  return {
    r: buf[idx],
    g: buf[idx + 1],
    b: buf[idx + 2],
    a: buf[idx + 3],
  };
}

export function setPixel(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  color: RGBA
): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const idx = (y * width + x) * 4;
  buf[idx] = color.r;
  buf[idx + 1] = color.g;
  buf[idx + 2] = color.b;
  buf[idx + 3] = color.a;
}

export function blendPixelOver(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  src: RGBA
): void {
  if (x < 0 || y < 0 || x >= width || y >= height || src.a === 0) return;
  const idx = (y * width + x) * 4;
  if (src.a === 255 || buf[idx + 3] === 0) {
    buf[idx] = src.r;
    buf[idx + 1] = src.g;
    buf[idx + 2] = src.b;
    buf[idx + 3] = src.a;
    return;
  }
  const sa = src.a / 255;
  const da = buf[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  buf[idx] = Math.round((src.r * sa + buf[idx] * da * (1 - sa)) / outA);
  buf[idx + 1] = Math.round((src.g * sa + buf[idx + 1] * da * (1 - sa)) / outA);
  buf[idx + 2] = Math.round((src.b * sa + buf[idx + 2] * da * (1 - sa)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

export function compositeLayers(
  layers: { visible: boolean; opacity: number; data: Uint8ClampedArray }[],
  width: number,
  height: number
): Uint8ClampedArray {
  const out = createBuffer(width, height);
  for (const layer of layers) {
    if (!layer.visible || layer.opacity <= 0) continue;
    const layerAlphaFactor = layer.opacity / 100;
    for (let i = 0; i < out.length; i += 4) {
      const sa = (layer.data[i + 3] * layerAlphaFactor) / 255;
      if (sa <= 0) continue;
      if (sa >= 0.999 || out[i + 3] === 0) {
        out[i] = layer.data[i];
        out[i + 1] = layer.data[i + 1];
        out[i + 2] = layer.data[i + 2];
        out[i + 3] = Math.round(sa * 255);
      } else {
        const da = out[i + 3] / 255;
        const outA = sa + da * (1 - sa);
        out[i] = Math.round((layer.data[i] * sa + out[i] * da * (1 - sa)) / outA);
        out[i + 1] = Math.round((layer.data[i + 1] * sa + out[i + 1] * da * (1 - sa)) / outA);
        out[i + 2] = Math.round((layer.data[i + 2] * sa + out[i + 2] * da * (1 - sa)) / outA);
        out[i + 3] = Math.round(outA * 255);
      }
    }
  }
  return out;
}

export function cropBuffer(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  x: number,
  y: number,
  w: number,
  h: number,
  mask?: Uint8Array
): Uint8ClampedArray {
  const out = createBuffer(w, h);
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      if (mask && mask[row * w + col] === 0) continue;
      const sx = x + col;
      const sy = y + row;
      if (sx < 0 || sy < 0 || sx >= srcW || sy >= srcH) continue;
      const sIdx = (sy * srcW + sx) * 4;
      const dIdx = (row * w + col) * 4;
      out[dIdx] = src[sIdx];
      out[dIdx + 1] = src[sIdx + 1];
      out[dIdx + 2] = src[sIdx + 2];
      out[dIdx + 3] = src[sIdx + 3];
    }
  }
  return out;
}

export function clearRegion(
  buf: Uint8ClampedArray,
  bufW: number,
  bufH: number,
  x: number,
  y: number,
  w: number,
  h: number,
  mask?: Uint8Array
): void {
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      if (mask && mask[row * w + col] === 0) continue;
      const tx = x + col;
      const ty = y + row;
      if (tx < 0 || ty < 0 || tx >= bufW || ty >= bufH) continue;
      const idx = (ty * bufW + tx) * 4;
      buf[idx] = 0;
      buf[idx + 1] = 0;
      buf[idx + 2] = 0;
      buf[idx + 3] = 0;
    }
  }
}

export function blitBuffer(
  dest: Uint8ClampedArray,
  destW: number,
  destH: number,
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dx: number,
  dy: number,
  mask?: Uint8Array
): void {
  for (let row = 0; row < srcH; row++) {
    for (let col = 0; col < srcW; col++) {
      if (mask && mask[row * srcW + col] === 0) continue;
      const tx = dx + col;
      const ty = dy + row;
      if (tx < 0 || ty < 0 || tx >= destW || ty >= destH) continue;
      const sIdx = (row * srcW + col) * 4;
      const sa = src[sIdx + 3];
      if (sa === 0) continue;
      blendPixelOver(dest, destW, destH, tx, ty, {
        r: src[sIdx],
        g: src[sIdx + 1],
        b: src[sIdx + 2],
        a: sa,
      });
    }
  }
}

export function flipHorizontal(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  mask?: Uint8Array
): { data: Uint8ClampedArray; mask?: Uint8Array } {
  const out = createBuffer(w, h);
  const outMask = mask ? new Uint8Array(w * h) : undefined;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = w - 1 - x;
      const sIdx = (y * w + sx) * 4;
      const dIdx = (y * w + x) * 4;
      out[dIdx] = src[sIdx];
      out[dIdx + 1] = src[sIdx + 1];
      out[dIdx + 2] = src[sIdx + 2];
      out[dIdx + 3] = src[sIdx + 3];
      if (outMask && mask) {
        outMask[y * w + x] = mask[y * w + sx];
      }
    }
  }
  return { data: out, mask: outMask };
}

export function flipVertical(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  mask?: Uint8Array
): { data: Uint8ClampedArray; mask?: Uint8Array } {
  const out = createBuffer(w, h);
  const outMask = mask ? new Uint8Array(w * h) : undefined;
  for (let y = 0; y < h; y++) {
    const sy = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const sIdx = (sy * w + x) * 4;
      const dIdx = (y * w + x) * 4;
      out[dIdx] = src[sIdx];
      out[dIdx + 1] = src[sIdx + 1];
      out[dIdx + 2] = src[sIdx + 2];
      out[dIdx + 3] = src[sIdx + 3];
      if (outMask && mask) {
        outMask[y * w + x] = mask[sy * w + x];
      }
    }
  }
  return { data: out, mask: outMask };
}

export function rotate90CW(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  mask?: Uint8Array
): { width: number; height: number; data: Uint8ClampedArray; mask?: Uint8Array } {
  const nw = h;
  const nh = w;
  const out = createBuffer(nw, nh);
  const outMask = mask ? new Uint8Array(nw * nh) : undefined;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = h - 1 - y;
      const ny = x;
      const sIdx = (y * w + x) * 4;
      const dIdx = (ny * nw + nx) * 4;
      out[dIdx] = src[sIdx];
      out[dIdx + 1] = src[sIdx + 1];
      out[dIdx + 2] = src[sIdx + 2];
      out[dIdx + 3] = src[sIdx + 3];
      if (outMask && mask) {
        outMask[ny * nw + nx] = mask[y * w + x];
      }
    }
  }
  return { width: nw, height: nh, data: out, mask: outMask };
}

export function rotate90CCW(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  mask?: Uint8Array
): { width: number; height: number; data: Uint8ClampedArray; mask?: Uint8Array } {
  const nw = h;
  const nh = w;
  const out = createBuffer(nw, nh);
  const outMask = mask ? new Uint8Array(nw * nh) : undefined;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = y;
      const ny = w - 1 - x;
      const sIdx = (y * w + x) * 4;
      const dIdx = (ny * nw + nx) * 4;
      out[dIdx] = src[sIdx];
      out[dIdx + 1] = src[sIdx + 1];
      out[dIdx + 2] = src[sIdx + 2];
      out[dIdx + 3] = src[sIdx + 3];
      if (outMask && mask) {
        outMask[ny * nw + nx] = mask[y * w + x];
      }
    }
  }
  return { width: nw, height: nh, data: out, mask: outMask };
}

/**
 * Expands a selection pixel buffer outward by `thickness` (1px or 2px) using morphological dilation,
 * clamped only to canvas bounds [0, canvasW-1] x [0, canvasH-1], and returns the expanded bounding box & buffer.
 */
export function outlineSelectionBuffer(opts: {
  x: number;
  y: number;
  width: number;
  height: number;
  data: Uint8ClampedArray;
  mask?: Uint8Array;
  canvasW: number;
  canvasH: number;
  thickness: 1 | 2;
  outlineColor: RGBA;
}): {
  x: number;
  y: number;
  width: number;
  height: number;
  data: Uint8ClampedArray;
  mask?: Uint8Array;
} {
  const { x, y, width, height, data, mask, canvasW, canvasH, thickness, outlineColor } = opts;
  const nx = Math.max(0, x - thickness);
  const ny = Math.max(0, y - thickness);
  const maxX = Math.min(canvasW - 1, x + width - 1 + thickness);
  const maxY = Math.min(canvasH - 1, y + height - 1 + thickness);
  const nw = Math.max(1, maxX - nx + 1);
  const nh = Math.max(1, maxY - ny + 1);

  const out = createBuffer(nw, nh);
  const outMask = mask ? new Uint8Array(nw * nh) : undefined;

  const isOpaqueSrc = (lx: number, ly: number): boolean => {
    const sx = lx + nx - x;
    const sy = ly + ny - y;
    if (sx < 0 || sy < 0 || sx >= width || sy >= height) return false;
    if (mask && mask[sy * width + sx] === 0) return false;
    return data[(sy * width + sx) * 4 + 3] > 0;
  };

  for (let ly = 0; ly < nh; ly++) {
    for (let lx = 0; lx < nw; lx++) {
      const sx = lx + nx - x;
      const sy = ly + ny - y;
      const dIdx = (ly * nw + lx) * 4;

      if (isOpaqueSrc(lx, ly)) {
        const sIdx = (sy * width + sx) * 4;
        out[dIdx] = data[sIdx];
        out[dIdx + 1] = data[sIdx + 1];
        out[dIdx + 2] = data[sIdx + 2];
        out[dIdx + 3] = data[sIdx + 3];
        if (outMask) outMask[ly * nw + lx] = 1;
        continue;
      }

      // Check morphological neighborhood within thickness
      let hasNeighbor = false;
      for (let dy = -thickness; dy <= thickness && !hasNeighbor; dy++) {
        for (let dx = -thickness; dx <= thickness && !hasNeighbor; dx++) {
          if (dx === 0 && dy === 0) continue;
          const dist = Math.abs(dx) + Math.abs(dy);
          if (thickness === 1 ? dist === 1 : Math.hypot(dx, dy) <= 2.25) {
            if (isOpaqueSrc(lx + dx, ly + dy)) {
              hasNeighbor = true;
            }
          }
        }
      }

      if (hasNeighbor) {
        out[dIdx] = outlineColor.r;
        out[dIdx + 1] = outlineColor.g;
        out[dIdx + 2] = outlineColor.b;
        out[dIdx + 3] = outlineColor.a;
        if (outMask) outMask[ly * nw + lx] = 1;
      }
    }
  }

  return { x: nx, y: ny, width: nw, height: nh, data: out, mask: outMask };
}

/**
 * Computes projected cast shadow pixels for a source buffer (selection or layer),
 * allowing shadows to extend outside original selection bounds (clamped to canvas).
 */
export function computeProjectedShadowStamps(opts: {
  srcX: number;
  srcY: number;
  srcW: number;
  srcH: number;
  data: Uint8ClampedArray;
  mask?: Uint8Array;
  canvasW: number;
  canvasH: number;
  lightDirection: LightDirection;
  distance: number; // 1..12
  opacityPct: number; // 20..80
}): { x: number; y: number; color: RGBA }[] {
  const {
    srcX,
    srcY,
    srcW,
    srcH,
    data,
    mask,
    canvasW,
    canvasH,
    lightDirection,
    distance,
    opacityPct,
  } = opts;
  const { dx, dy } = getShadowOffset(lightDirection);
  const shiftX = Math.round((dx * distance) / 2);
  const shiftY = Math.round(dy * Math.max(1, distance / 2));
  const shadowAlpha = Math.round((opacityPct / 100) * 255);
  const shadowColor: RGBA = { r: 10, g: 12, b: 18, a: shadowAlpha };

  const seen = new Set<string>();
  const stamps: { x: number; y: number; color: RGBA }[] = [];

  for (let row = 0; row < srcH; row++) {
    for (let col = 0; col < srcW; col++) {
      if (mask && mask[row * srcW + col] === 0) continue;
      const a = data[(row * srcW + col) * 4 + 3];
      if (a <= 15) continue;

      const tx = srcX + col + shiftX;
      const ty = srcY + row + shiftY;
      if (tx < 0 || ty < 0 || tx >= canvasW || ty >= canvasH) continue;

      // Skip pixels covered by opaque source artwork itself
      const inSrcCol = tx - srcX;
      const inSrcRow = ty - srcY;
      if (inSrcCol >= 0 && inSrcRow >= 0 && inSrcCol < srcW && inSrcRow < srcH) {
        const covered =
          (!mask || mask[inSrcRow * srcW + inSrcCol] === 1) &&
          data[(inSrcRow * srcW + inSrcCol) * 4 + 3] > 20;
        if (covered) continue;
      }

      const key = `${tx},${ty}`;
      if (!seen.has(key)) {
        seen.add(key);
        stamps.push({ x: tx, y: ty, color: shadowColor });
      }
    }
  }

  return stamps;
}

export function bufferToDataUrl(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  scale = 1
): string {
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;
  const sCtx = srcCanvas.getContext('2d');
  if (!sCtx) return '';
  const imgData = new ImageData(new Uint8ClampedArray(buf), width, height);
  sCtx.putImageData(imgData, 0, 0);

  if (scale === 1) {
    return srcCanvas.toDataURL('image/png');
  }

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = width * scale;
  dstCanvas.height = height * scale;
  const dCtx = dstCanvas.getContext('2d');
  if (!dCtx) return '';
  dCtx.imageSmoothingEnabled = false;
  dCtx.drawImage(srcCanvas, 0, 0, dstCanvas.width, dstCanvas.height);
  return dstCanvas.toDataURL('image/png');
}

export function exportScaledPngBlob(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  scale: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = width;
    srcCanvas.height = height;
    const sCtx = srcCanvas.getContext('2d');
    if (!sCtx) {
      resolve(null);
      return;
    }
    sCtx.putImageData(new ImageData(new Uint8ClampedArray(buf), width, height), 0, 0);

    const dstCanvas = document.createElement('canvas');
    dstCanvas.width = Math.max(1, width * scale);
    dstCanvas.height = Math.max(1, height * scale);
    const dCtx = dstCanvas.getContext('2d');
    if (!dCtx) {
      resolve(null);
      return;
    }
    dCtx.imageSmoothingEnabled = false;
    dCtx.drawImage(srcCanvas, 0, 0, dstCanvas.width, dstCanvas.height);
    dstCanvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export function computeResizeOffset(
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  anchorX: 0 | 1 | 2,
  anchorY: 0 | 1 | 2
): { dx: number; dy: number } {
  const dx =
    anchorX === 0 ? 0 : anchorX === 1 ? Math.floor((newW - oldW) / 2) : newW - oldW;
  const dy =
    anchorY === 0 ? 0 : anchorY === 1 ? Math.floor((newH - oldH) / 2) : newH - oldH;
  return { dx, dy };
}

export function computeAutoFitResizeOffset(
  layers: { data: Uint8ClampedArray }[],
  oldW: number,
  oldH: number,
  newW: number,
  newH: number
): { dx: number; dy: number } {
  let minX = oldW;
  let minY = oldH;
  let maxX = -1;
  let maxY = -1;

  for (const layer of layers) {
    const buf = layer.data;
    for (let y = 0; y < oldH; y++) {
      for (let x = 0; x < oldW; x++) {
        if (buf[(y * oldW + x) * 4 + 3] > 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { dx: 0, dy: 0 };
  }

  const artW = maxX - minX + 1;
  const artH = maxY - minY + 1;
  return {
    dx: Math.floor((newW - artW) / 2) - minX,
    dy: Math.floor((newH - artH) / 2) - minY,
  };
}

export function resizeLayerBuffer(
  src: Uint8ClampedArray,
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  dx: number,
  dy: number
): Uint8ClampedArray {
  const out = createBuffer(newW, newH);
  for (let sy = 0; sy < oldH; sy++) {
    const ty = sy + dy;
    if (ty < 0 || ty >= newH) continue;
    for (let sx = 0; sx < oldW; sx++) {
      const tx = sx + dx;
      if (tx < 0 || tx >= newW) continue;
      const sIdx = (sy * oldW + sx) * 4;
      const dIdx = (ty * newW + tx) * 4;
      out[dIdx] = src[sIdx];
      out[dIdx + 1] = src[sIdx + 1];
      out[dIdx + 2] = src[sIdx + 2];
      out[dIdx + 3] = src[sIdx + 3];
    }
  }
  return out;
}

export function analyzeResizeClip(
  layers: { data: Uint8ClampedArray }[],
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  dx: number,
  dy: number
): { clippedPixels: number } {
  let clippedPixels = 0;
  for (const layer of layers) {
    const buf = layer.data;
    for (let sy = 0; sy < oldH; sy++) {
      const ty = sy + dy;
      const outY = ty < 0 || ty >= newH;
      for (let sx = 0; sx < oldW; sx++) {
        const tx = sx + dx;
        if (outY || tx < 0 || tx >= newW) {
          if (buf[(sy * oldW + sx) * 4 + 3] > 0) {
            clippedPixels++;
          }
        }
      }
    }
  }
  return { clippedPixels };
}

export function computeTightBounds(
  buf: Uint8ClampedArray,
  bufW: number,
  bufH: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): { x: number; y: number; width: number; height: number } | null {
  const x0 = Math.max(0, rx);
  const y0 = Math.max(0, ry);
  const x1 = Math.min(bufW - 1, rx + rw - 1);
  const y1 = Math.min(bufH - 1, ry + rh - 1);
  if (x1 < x0 || y1 < y0) return null;

  let minX = bufW;
  let minY = bufH;
  let maxX = -1;
  let maxY = -1;

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (buf[(y * bufW + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

export function magicSelectPixels(
  buf: Uint8ClampedArray,
  bufW: number,
  bufH: number,
  startX: number,
  startY: number,
  contiguous: boolean,
  bounds?: { x: number; y: number; width: number; height: number }
): {
  x: number;
  y: number;
  width: number;
  height: number;
  mask: Uint8Array;
  pixelCount: number;
} | null {
  if (startX < 0 || startY < 0 || startX >= bufW || startY >= bufH) return null;

  const bx0 = bounds ? Math.max(0, bounds.x) : 0;
  const by0 = bounds ? Math.max(0, bounds.y) : 0;
  const bx1 = bounds ? Math.min(bufW - 1, bounds.x + bounds.width - 1) : bufW - 1;
  const by1 = bounds ? Math.min(bufH - 1, bounds.y + bounds.height - 1) : bufH - 1;

  let seedX = Math.max(bx0, Math.min(bx1, startX));
  let seedY = Math.max(by0, Math.min(by1, startY));
  let target = getPixel(buf, bufW, bufH, seedX, seedY);

  if (target.a === 0 && bounds) {
    let foundOpaque = false;
    for (let y = by0; y <= by1 && !foundOpaque; y++) {
      for (let x = bx0; x <= bx1; x++) {
        const px = getPixel(buf, bufW, bufH, x, y);
        if (px.a > 0) {
          seedX = x;
          seedY = y;
          target = px;
          foundOpaque = true;
          break;
        }
      }
    }
    if (!foundOpaque) return null;
  }

  if (target.a === 0) {
    return null;
  }

  const matchedX: number[] = [];
  const matchedY: number[] = [];
  let minX = bufW;
  let minY = bufH;
  let maxX = -1;
  let maxY = -1;

  const matches = (x: number, y: number): boolean => {
    const idx = (y * bufW + x) * 4;
    return (
      buf[idx] === target.r &&
      buf[idx + 1] === target.g &&
      buf[idx + 2] === target.b &&
      buf[idx + 3] === target.a
    );
  };

  if (contiguous) {
    const visited = new Uint8Array(bufW * bufH);
    const stack: number[] = [seedX, seedY];
    visited[seedY * bufW + seedX] = 1;

    while (stack.length > 0) {
      const y = stack.pop()!;
      const x = stack.pop()!;
      matchedX.push(x);
      matchedY.push(y);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x > bx0 && !visited[y * bufW + (x - 1)] && matches(x - 1, y)) {
        visited[y * bufW + (x - 1)] = 1;
        stack.push(x - 1, y);
      }
      if (x < bx1 && !visited[y * bufW + (x + 1)] && matches(x + 1, y)) {
        visited[y * bufW + (x + 1)] = 1;
        stack.push(x + 1, y);
      }
      if (y > by0 && !visited[(y - 1) * bufW + x] && matches(x, y - 1)) {
        visited[(y - 1) * bufW + x] = 1;
        stack.push(x, y - 1);
      }
      if (y < by1 && !visited[(y + 1) * bufW + x] && matches(x, y + 1)) {
        visited[(y + 1) * bufW + x] = 1;
        stack.push(x, y + 1);
      }
    }

    if (target.a === 0 && matchedX.length >= bufW * bufH) {
      return null;
    }
  } else {
    for (let y = by0; y <= by1; y++) {
      for (let x = bx0; x <= bx1; x++) {
        if (matches(x, y)) {
          matchedX.push(x);
          matchedY.push(y);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }

  if (matchedX.length === 0 || maxX < minX || maxY < minY) return null;

  const selW = maxX - minX + 1;
  const selH = maxY - minY + 1;
  const mask = new Uint8Array(selW * selH);
  for (let i = 0; i < matchedX.length; i++) {
    mask[(matchedY[i] - minY) * selW + (matchedX[i] - minX)] = 1;
  }

  return {
    x: minX,
    y: minY,
    width: selW,
    height: selH,
    mask,
    pixelCount: matchedX.length,
  };
}

export function extractBufferColors(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  mask?: Uint8Array
): { hex: string; count: number }[] {
  const counts = new Map<string, number>();
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      if (mask && mask[row * w + col] === 0) continue;
      const idx = (row * w + col) * 4;
      const a = buf[idx + 3];
      if (a === 0) continue;
      const hex = rgbaToHex({
        r: buf[idx],
        g: buf[idx + 1],
        b: buf[idx + 2],
        a,
      });
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([hex, count]) => ({ hex, count }))
    .sort((a, b) => b.count - a.count);
}

export function swapBufferColors(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  colorMap: Record<string, string>,
  mask?: Uint8Array,
  region?: { x: number; y: number; width: number; height: number }
): { next: Uint8ClampedArray; replacedCount: number } {
  const next = cloneBuffer(buf);
  const rgbaMap = new Map<string, RGBA>();
  for (const [srcHex, dstHex] of Object.entries(colorMap)) {
    if (!dstHex || srcHex.toUpperCase() === dstHex.toUpperCase()) continue;
    const s = hexToRgba(srcHex);
    const d = hexToRgba(dstHex);
    rgbaMap.set(`${s.r},${s.g},${s.b},${s.a}`, d);
  }
  if (rgbaMap.size === 0) return { next, replacedCount: 0 };

  let replacedCount = 0;
  if (region) {
    for (let row = 0; row < region.height; row++) {
      for (let col = 0; col < region.width; col++) {
        if (mask && mask[row * region.width + col] === 0) continue;
        const tx = region.x + col;
        const ty = region.y + row;
        if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
        const idx = (ty * w + tx) * 4;
        if (next[idx + 3] === 0) continue;
        const repl = rgbaMap.get(
          `${next[idx]},${next[idx + 1]},${next[idx + 2]},${next[idx + 3]}`
        );
        if (repl) {
          next[idx] = repl.r;
          next[idx + 1] = repl.g;
          next[idx + 2] = repl.b;
          next[idx + 3] = repl.a;
          replacedCount++;
        }
      }
    }
  } else {
    for (let row = 0; row < h; row++) {
      for (let col = 0; col < w; col++) {
        if (mask && mask[row * w + col] === 0) continue;
        const idx = (row * w + col) * 4;
        if (next[idx + 3] === 0) continue;
        const repl = rgbaMap.get(
          `${next[idx]},${next[idx + 1]},${next[idx + 2]},${next[idx + 3]}`
        );
        if (repl) {
          next[idx] = repl.r;
          next[idx + 1] = repl.g;
          next[idx + 2] = repl.b;
          next[idx + 3] = repl.a;
          replacedCount++;
        }
      }
    }
  }

  return { next, replacedCount };
}
