import { Layer, RGBA } from './types';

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
  layers: Layer[],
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
