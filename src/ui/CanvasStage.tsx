import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  bresenhamLine,
  filterPixelPerfect,
  floodFill,
  floodShadeFill,
  rasterizePolygonMask,
  stampBrush,
} from '../core/drawingAlgorithms';
import { adjustPixelBrightness, hexToRgba, rgbaToHex } from '../core/isometric';
import {
  blendPixelOver,
  blitBuffer,
  cloneBuffer,
  compositeLayers,
  computeTightBounds,
  getPixel,
  magicSelectPixels,
  setPixel,
} from '../core/pixelBuffer';
import {
  computeOverlayShapePixels,
  computeTwoPointLine,
  getCubeTopHeight,
  getShapeOverlayBounds,
} from '../core/shapeAlgorithms';
import {
  GridStyle,
  Layer,
  LightDirection,
  Point,
  RGBA,
  SelectionState,
  SelectToolMode,
  ShapeKind,
  ShapeOverlayState,
  ToolId,
  TwoPointLineState,
  ViewportTransform,
} from '../core/types';

interface CanvasStageProps {
  width: number;
  height: number;
  layers: Layer[];
  activeLayerId: string;
  activeTool: ToolId;
  activeColor: string;
  brushSize: number;
  pixelPerfect: boolean;
  isometricGrid: boolean;
  pixelGrid: boolean;
  gridStyle: GridStyle;
  gridSpacing: number;
  gridOpacity: number;
  pushCursorMode: boolean;
  lightDirection: LightDirection;
  shadeMode: 'lighten' | 'darken';
  shadeToolMode: 'brush' | 'fill';
  symmetryEnabled: boolean;
  symmetryColumn: number | null;
  selection: SelectionState | null;
  selectionMode: 'bounds' | 'pixels';
  selectToolMode: SelectToolMode;
  magicSelectContiguous: boolean;
  shadowPreviewStamps: { x: number; y: number; color: RGBA }[] | null;
  shapeOverlay: ShapeOverlayState | null;
  shapeInputMode: boolean;
  shapeKind: ShapeKind;
  shapeLineMode2D: 'horiz' | 'vert' | 'free';
  shapeLineModeIso: 'horiz' | 'vert' | 'diag';
  shapeIsoStep: number;
  twoPointLine: TwoPointLineState;
  initialViewport?: ViewportTransform | null;
  pushTriggerCount: number;
  pushHolding: boolean;
  onViewportChange?: (vp: ViewportTransform) => void;
  onCursorMove?: (x: number, y: number) => void;
  onCommitStroke: (nextData: Uint8ClampedArray) => void;
  onPickColor: (hex: string) => void;
  onNotify?: (msg: string) => void;
  onChangeSelection: (sel: SelectionState | null) => void;
  onEnsureSelectionPixelsFloating: () => SelectionState | null;
  onCommitFloatingIfNeeded: () => void;
  onUpdateShapeOverlay: (next: ShapeOverlayState | null) => void;
  onUpdateTwoPointLine: (next: TwoPointLineState) => void;
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  width,
  height,
  layers,
  activeLayerId,
  activeTool,
  activeColor,
  brushSize,
  pixelPerfect,
  isometricGrid,
  pixelGrid,
  gridStyle,
  gridSpacing,
  gridOpacity,
  pushCursorMode,
  lightDirection,
  shadeMode,
  shadeToolMode,
  symmetryEnabled,
  symmetryColumn,
  selection,
  selectionMode,
  selectToolMode,
  magicSelectContiguous,
  shadowPreviewStamps,
  shapeOverlay,
  shapeInputMode,
  shapeKind,
  shapeLineMode2D,
  shapeLineModeIso,
  shapeIsoStep,
  twoPointLine,
  initialViewport,
  pushTriggerCount,
  pushHolding,
  onViewportChange,
  onCursorMove,
  onCommitStroke,
  onPickColor,
  onNotify,
  onChangeSelection,
  onEnsureSelectionPixelsFloating,
  onCommitFloatingIfNeeded,
  onUpdateShapeOverlay,
  onUpdateTwoPointLine,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [viewport, setViewport] = useState<ViewportTransform>(
    initialViewport ?? { offsetX: 0, offsetY: 0, scale: 8 }
  );
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const hasHydratedViewport = useRef(Boolean(initialViewport));

  const [cursor, setCursor] = useState<Point>({
    x: Math.floor(width / 2),
    y: Math.floor(height / 2),
  });
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;

  // Strict 2-Finger Gesture Lock
  const activePointers = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const gestureLockedRef = useRef(false);
  const pinchState = useRef<{
    dist: number;
    midX: number;
    midY: number;
    startViewport: ViewportTransform;
  } | null>(null);

  const isPanning = useRef(false);
  const panStart = useRef<{ clientX: number; clientY: number; ox: number; oy: number } | null>(null);

  const strokeMode = useRef<
    | null
    | 'pencil'
    | 'eraser'
    | 'eyedropper'
    | 'fill-pending'
    | 'shade'
    | 'shade-fill-pending'
    | 'select-new'
    | 'select-autofit-new'
    | 'select-magic-pending'
    | 'select-move'
    | 'select-resize'
    | 'shape-move'
    | 'shape-resize'
    | 'shape-endpoint'
    | 'two-point-start'
    | 'two-point-end'
    | 'lasso'
    | 'push-cursor'
  >(null);

  const rawPoints = useRef<Point[]>([]);
  const shadedThisStroke = useRef<Set<string>>(new Set());
  const pendingTapPoint = useRef<Point | null>(null);
  const workingBuffer = useRef<Uint8ClampedArray | null>(null);
  const selectAnchor = useRef<Point | null>(null);
  const autofitDragBox = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const resizeCorner = useRef<'tl' | 'tr' | 'bl' | 'br' | null>(null);
  const shapeResizeAnchor = useRef<{
    corner: 'tl' | 'tr' | 'bl' | 'br';
    anchorX: number;
    anchorY: number;
    origOverlay: ShapeOverlayState;
  } | null>(null);
  const shapeEndpointWhich = useRef<'start' | 'end' | null>(null);
  const shapeMoveStart = useRef<{
    px: number;
    py: number;
    origX: number;
    origY: number;
    origX2?: number;
    origY2?: number;
  } | null>(null);
  const moveStart = useRef<{ px: number; py: number; origX: number; origY: number } | null>(null);
  const lassoPoints = useRef<Point[]>([]);
  const trackpadPrev = useRef<{ clientX: number; clientY: number; accX: number; accY: number } | null>(
    null
  );
  const marchOffset = useRef(0);
  const [redrawTick, setRedrawTick] = useState(0);

  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const latestCommittedRef = useRef<{ layerId: string; data: Uint8ClampedArray } | null>(null);
  useEffect(() => {
    latestCommittedRef.current = null;
  }, [layers, activeLayerId]);

  const updateViewport = useCallback(
    (updater: ViewportTransform | ((prev: ViewportTransform) => ViewportTransform)) => {
      setViewport((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        onViewportChangeRef.current?.(next);
        return next;
      });
    },
    []
  );

  const fitToContainer = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const pad = 28;
    const scale = Math.max(
      1,
      Math.min((rect.width - pad) / width, (rect.height - pad) / height)
    );
    const offsetX = (rect.width - width * scale) / 2;
    const offsetY = (rect.height - height * scale) / 2;
    updateViewport({ offsetX, offsetY, scale });
  }, [width, height, updateViewport]);

  useEffect(() => {
    if (!hasHydratedViewport.current) {
      fitToContainer();
    }
    hasHydratedViewport.current = false;
    const onResize = () => fitToContainer();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [fitToContainer]);

  useEffect(() => {
    if (!selection) return;
    const id = window.setInterval(() => {
      marchOffset.current = (marchOffset.current + 1) % 16;
      setRedrawTick((v) => v + 1);
    }, 120);
    return () => window.clearInterval(id);
  }, [selection]);

  // Symmetry helper: returns mirror X if active and valid, else null
  const getMirrorX = useCallback(
    (x: number): number | null => {
      if (!symmetryEnabled || symmetryColumn === null) return null;
      const mx = symmetryColumn * 2 - 1 - x;
      if (mx < 0 || mx >= width || mx === x) return null;
      return mx;
    },
    [symmetryColumn, symmetryEnabled, width]
  );

  const stampWithSymmetry = useCallback(
    (buf: Uint8ClampedArray, cx: number, cy: number, size: number, color: RGBA) => {
      stampBrush(buf, width, height, cx, cy, size, color);
      if (symmetryEnabled && symmetryColumn !== null) {
        const half = Math.floor((size - 1) / 2);
        for (let dy = 0; dy < size; dy++) {
          for (let dx = 0; dx < size; dx++) {
            const px = cx - half + dx;
            const py = cy - half + dy;
            const mx = symmetryColumn * 2 - 1 - px;
            if (mx >= 0 && mx < width) {
              setPixel(buf, width, height, mx, py, color);
            }
          }
        }
      }
    },
    [height, symmetryColumn, symmetryEnabled, width]
  );

  // Apply PUSH button trigger at crosshair coordinate
  const applyAtCursor = useCallback(
    (cx: number, cy: number) => {
      const layer = layers.find((l) => l.id === activeLayerId);
      if (!layer) return;

      const baseData =
        latestCommittedRef.current?.layerId === activeLayerId
          ? latestCommittedRef.current.data
          : layer.data;

      const commitNext = (nextBuf: Uint8ClampedArray) => {
        latestCommittedRef.current = { layerId: activeLayerId, data: nextBuf };
        onCommitStroke(nextBuf);
      };

      if (activeTool === 'eyedropper') {
        const comp = compositeLayers(layers, width, height);
        const px = getPixel(comp, width, height, cx, cy);
        if (px.a > 0) onPickColor(rgbaToHex(px));
        return;
      }

      if (activeTool === 'fill') {
        const next = cloneBuffer(baseData);
        const c = hexToRgba(activeColor);
        let changed = floodFill(next, width, height, cx, cy, c);
        const mx = getMirrorX(cx);
        if (mx !== null) {
          changed = floodFill(next, width, height, mx, cy, c) || changed;
        }
        if (changed) commitNext(next);
        return;
      }

      if (activeTool === 'eraser') {
        const next = cloneBuffer(baseData);
        stampWithSymmetry(next, cx, cy, brushSize, { r: 0, g: 0, b: 0, a: 0 });
        commitNext(next);
        return;
      }

      if (activeTool === 'shade') {
        const next = cloneBuffer(baseData);
        const dir: 1 | -1 = shadeMode === 'lighten' ? 1 : -1;
        if (shadeToolMode === 'fill') {
          let changed = floodShadeFill(next, width, height, cx, cy, dir, brushSize);
          const mx = getMirrorX(cx);
          if (mx !== null) {
            changed = floodShadeFill(next, width, height, mx, cy, dir, brushSize) || changed;
          }
          if (changed) commitNext(next);
        } else {
          const half = Math.floor((brushSize - 1) / 2);
          for (let dy = 0; dy < brushSize; dy++) {
            for (let dx = 0; dx < brushSize; dx++) {
              const px = cx - half + dx;
              const py = cy - half + dy;
              const cur = getPixel(next, width, height, px, py);
              if (cur.a > 0) {
                setPixel(next, width, height, px, py, adjustPixelBrightness(cur, dir, brushSize));
              }
              const mx = getMirrorX(px);
              if (mx !== null) {
                const mcur = getPixel(next, width, height, mx, py);
                if (mcur.a > 0) {
                  setPixel(next, width, height, mx, py, adjustPixelBrightness(mcur, dir, brushSize));
                }
              }
            }
          }
          commitNext(next);
        }
        return;
      }

      // Default (Pencil)
      const next = cloneBuffer(baseData);
      stampWithSymmetry(next, cx, cy, brushSize, hexToRgba(activeColor));
      commitNext(next);
    },
    [
      activeColor,
      activeLayerId,
      activeTool,
      brushSize,
      getMirrorX,
      height,
      layers,
      onCommitStroke,
      onPickColor,
      shadeMode,
      shadeToolMode,
      stampWithSymmetry,
      width,
    ]
  );

  const lastPushCount = useRef(pushTriggerCount);
  useEffect(() => {
    if (pushTriggerCount !== lastPushCount.current) {
      lastPushCount.current = pushTriggerCount;
      applyAtCursor(cursorRef.current.x, cursorRef.current.y);
    }
  }, [pushTriggerCount, applyAtCursor]);

  const screenToCanvas = (clientX: number, clientY: number): Point => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const vp = viewportRef.current;
    const x = Math.floor((clientX - rect.left - vp.offsetX) / vp.scale);
    const y = Math.floor((clientY - rect.top - vp.offsetY) / vp.scale);
    return { x, y };
  };

  const clampPt = (p: Point): Point => ({
    x: Math.max(0, Math.min(width - 1, p.x)),
    y: Math.max(0, Math.min(height - 1, p.y)),
  });

  // Render full canvas stage
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.floor(container.clientWidth));
    const ch = Math.max(1, Math.floor(container.clientHeight));

    if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
      canvas.width = cw * dpr;
      canvas.height = ch * dpr;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cw, ch);

    const { offsetX, offsetY, scale } = viewport;
    const drawW = width * scale;
    const drawH = height * scale;

    // Checkerboard transparency background
    ctx.fillStyle = '#181a20';
    ctx.fillRect(offsetX, offsetY, drawW, drawH);

    const checkSize = Math.max(6, Math.min(16, scale));
    ctx.fillStyle = '#22252d';
    ctx.save();
    ctx.beginPath();
    ctx.rect(offsetX, offsetY, drawW, drawH);
    ctx.clip();
    const cols = Math.ceil(drawW / checkSize);
    const rows = Math.ceil(drawH / checkSize);
    for (let r = 0; r < rows; r++) {
      for (let c = r % 2; c < cols; c += 2) {
        ctx.fillRect(offsetX + c * checkSize, offsetY + r * checkSize, checkSize, checkSize);
      }
    }
    ctx.restore();

    const effectiveLayers = layers.map((l) =>
      l.id === activeLayerId && workingBuffer.current
        ? { ...l, data: workingBuffer.current }
        : l
    );
    const composited = compositeLayers(effectiveLayers, width, height);

    // Live projected shadow preview beneath floating selection
    if (shadowPreviewStamps && shadowPreviewStamps.length > 0) {
      for (const sp of shadowPreviewStamps) {
        blendPixelOver(composited, width, height, sp.x, sp.y, sp.color);
      }
    }

    // Live Shape Overlay Preview Pixels
    if (shapeOverlay) {
      const stamps = computeOverlayShapePixels(shapeOverlay, hexToRgba(activeColor), lightDirection);
      for (const p of stamps) {
        setPixel(composited, width, height, p.x, p.y, p.color);
        const mx = getMirrorX(p.x);
        if (mx !== null) {
          setPixel(composited, width, height, mx, p.y, p.color);
        }
      }
    } else if (
      activeTool === 'shape' &&
      (shapeKind === 'line' || shapeKind === 'isoLine') &&
      twoPointLine.start
    ) {
      const activeRgba = hexToRgba(activeColor);
      if (twoPointLine.end) {
        const lineRes = computeTwoPointLine({
          kind: shapeKind,
          start: twoPointLine.start,
          end: twoPointLine.end,
          lineMode: shapeKind === 'line' ? shapeLineMode2D : shapeLineModeIso,
          isoStep: shapeIsoStep,
          color: activeRgba,
        });
        for (const p of lineRes.stamps) {
          setPixel(composited, width, height, p.x, p.y, p.color);
          const mx = getMirrorX(p.x);
          if (mx !== null) {
            setPixel(composited, width, height, mx, p.y, p.color);
          }
        }
      } else {
        setPixel(composited, width, height, twoPointLine.start.x, twoPointLine.start.y, activeRgba);
      }
    }

    const offscreen = document.createElement('canvas');
    offscreen.width = width;
    offscreen.height = height;
    const oCtx = offscreen.getContext('2d');
    if (oCtx) {
      oCtx.putImageData(new ImageData(new Uint8ClampedArray(composited), width, height), 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(offscreen, offsetX, offsetY, drawW, drawH);
    }

    // Floating selection pixels
    if (selection?.floating) {
      const fl = selection.floating;
      const fCanvas = document.createElement('canvas');
      fCanvas.width = fl.width;
      fCanvas.height = fl.height;
      const fCtx = fCanvas.getContext('2d');
      if (fCtx) {
        fCtx.putImageData(
          new ImageData(new Uint8ClampedArray(fl.data), fl.width, fl.height),
          0,
          0
        );
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          fCanvas,
          offsetX + fl.x * scale,
          offsetY + fl.y * scale,
          fl.width * scale,
          fl.height * scale
        );
      }
    }

    const gAlpha = Math.max(0.08, Math.min(1, gridOpacity / 100));
    const step = Math.max(1, Math.min(32, gridSpacing));

    // Square Pixel Grid Overlay
    if (pixelGrid && scale >= 2.5) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${(gAlpha * 0.4).toFixed(2)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const sqStep = gridStyle === 'square' ? step : 1;
      if (gridStyle === 'square' || scale >= 5) {
        for (let x = 0; x <= width; x += sqStep) {
          const sx = Math.round(offsetX + x * scale) + 0.5;
          ctx.moveTo(sx, offsetY);
          ctx.lineTo(sx, offsetY + drawH);
        }
        for (let y = 0; y <= height; y += sqStep) {
          const sy = Math.round(offsetY + y * scale) + 0.5;
          ctx.moveTo(offsetX, sy);
          ctx.lineTo(offsetX + drawW, sy);
        }
      }
      ctx.stroke();
    }

    // 2:1 Isometric Diamond Grid Overlay
    if (isometricGrid && scale >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(offsetX, offsetY, drawW, drawH);
      ctx.clip();
      ctx.strokeStyle = `rgba(163, 230, 53, ${gAlpha.toFixed(2)})`;
      ctx.lineWidth = 1;
      const isoStep = Math.max(2, step);
      ctx.beginPath();
      for (let y = -height; y <= height * 2; y += isoStep) {
        const startX = offsetX;
        const startY = offsetY + y * scale;
        const endX = offsetX + width * scale;
        const endY1 = offsetY + (y + width * 0.5) * scale;
        const endY2 = offsetY + (y - width * 0.5) * scale;
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY1);
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY2);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Guide Lines Overlay (center crosshairs + major spacing guides)
    if (gridStyle === 'guides') {
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${(gAlpha * 0.65).toFixed(2)})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      const midX = offsetX + (width / 2) * scale;
      const midY = offsetY + (height / 2) * scale;
      ctx.moveTo(midX, offsetY);
      ctx.lineTo(midX, offsetY + drawH);
      ctx.moveTo(offsetX, midY);
      ctx.lineTo(offsetX + drawW, midY);
      if (step >= 2) {
        for (let x = step; x < width; x += step) {
          const gx = offsetX + x * scale;
          ctx.moveTo(gx, offsetY);
          ctx.lineTo(gx, offsetY + drawH);
        }
        for (let y = step; y < height; y += step) {
          const gy = offsetY + y * scale;
          ctx.moveTo(offsetX, gy);
          ctx.lineTo(offsetX + drawW, gy);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // Mirror Symmetry Column Guide Line
    if (symmetryEnabled && symmetryColumn !== null && symmetryColumn >= 0 && symmetryColumn <= width) {
      const symX = offsetX + symmetryColumn * scale;
      ctx.save();
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(symX, offsetY - 8);
      ctx.lineTo(symX, offsetY + drawH + 8);
      ctx.stroke();
      ctx.restore();
    }

    // Outer Canvas Border
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(offsetX - 0.5, offsetY - 0.5, drawW + 1, drawH + 1);

    // Lasso Preview Stroke
    if (strokeMode.current === 'lasso' && lassoPoints.current.length > 1) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      lassoPoints.current.forEach((p, idx) => {
        const sx = offsetX + (p.x + 0.5) * scale;
        const sy = offsetY + (p.y + 0.5) * scale;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Auto-Fit / Magic Drag Box Preview
    if (autofitDragBox.current) {
      const box = autofitDragBox.current;
      const bx = offsetX + box.x * scale;
      const by = offsetY + box.y * scale;
      const bw = box.width * scale;
      const bh = box.height * scale;

      ctx.fillStyle = 'rgba(56, 189, 248, 0.1)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#0d0e11';
      ctx.strokeRect(bx, by, bw, bh);
      ctx.strokeStyle = '#38bdf8';
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.setLineDash([]);

      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(13, 14, 17, 0.85)';
      ctx.fillRect(bx + bw / 2 - 22, by + bh + 4, 44, 16);
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${box.width}×${box.height}`, bx + bw / 2, by + bh + 12);
    }

    // Active Selection Marching Ants + Corner Handles
    if (selection) {
      const sx = offsetX + selection.x * scale;
      const sy = offsetY + selection.y * scale;
      const sw = selection.width * scale;
      const sh = selection.height * scale;

      if (selection.mask) {
        const mask = selection.mask;
        const mw = selection.width;
        const mh = selection.height;
        ctx.fillStyle =
          selectionMode === 'bounds'
            ? 'rgba(56, 189, 248, 0.2)'
            : 'rgba(163, 230, 53, 0.2)';
        for (let row = 0; row < mh; row++) {
          for (let col = 0; col < mw; col++) {
            if (mask[row * mw + col] === 1) {
              ctx.fillRect(
                offsetX + (selection.x + col) * scale,
                offsetY + (selection.y + row) * scale,
                scale,
                scale
              );
            }
          }
        }

        // Crisp outer contour marching ants for masked pixels
        const buildMaskContours = () => {
          ctx.beginPath();
          for (let row = 0; row < mh; row++) {
            for (let col = 0; col < mw; col++) {
              if (mask[row * mw + col] === 0) continue;
              const px = offsetX + (selection.x + col) * scale;
              const py = offsetY + (selection.y + row) * scale;
              if (row === 0 || mask[(row - 1) * mw + col] === 0) {
                ctx.moveTo(px, py);
                ctx.lineTo(px + scale, py);
              }
              if (row === mh - 1 || mask[(row + 1) * mw + col] === 0) {
                ctx.moveTo(px, py + scale);
                ctx.lineTo(px + scale, py + scale);
              }
              if (col === 0 || mask[row * mw + (col - 1)] === 0) {
                ctx.moveTo(px, py);
                ctx.lineTo(px, py + scale);
              }
              if (col === mw - 1 || mask[row * mw + (col + 1)] === 0) {
                ctx.moveTo(px + scale, py);
                ctx.lineTo(px + scale, py + scale);
              }
            }
          }
        };

        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#0d0e11';
        buildMaskContours();
        ctx.stroke();

        ctx.strokeStyle = selectionMode === 'bounds' ? '#38bdf8' : '#a3e635';
        ctx.setLineDash([4, 4]);
        ctx.lineDashOffset = -marchOffset.current;
        buildMaskContours();
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle =
          selectionMode === 'bounds'
            ? 'rgba(56, 189, 248, 0.35)'
            : 'rgba(163, 230, 53, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx, sy, sw, sh);
      } else {
        ctx.fillStyle =
          selectionMode === 'bounds'
            ? 'rgba(56, 189, 248, 0.12)'
            : 'rgba(163, 230, 53, 0.1)';
        ctx.fillRect(sx, sy, sw, sh);

        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#0d0e11';
        ctx.strokeRect(sx, sy, sw, sh);

        ctx.strokeStyle = selectionMode === 'bounds' ? '#38bdf8' : '#a3e635';
        ctx.setLineDash([5, 5]);
        ctx.lineDashOffset = -marchOffset.current;
        ctx.strokeRect(sx, sy, sw, sh);
        ctx.setLineDash([]);
      }

      if (
        selectionMode === 'bounds' &&
        !selection.mask &&
        !(activeTool === 'select' && selectToolMode === 'magic')
      ) {
        const corners = [
          { x: sx, y: sy },
          { x: sx + sw, y: sy },
          { x: sx, y: sy + sh },
          { x: sx + sw, y: sy + sh },
        ];
        for (const c of corners) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(c.x, c.y, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Dimension readouts
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(13, 14, 17, 0.85)';
      ctx.fillRect(sx + sw / 2 - 14, sy + sh + 4, 28, 16);
      ctx.fillRect(sx + sw + 4, sy + sh / 2 - 8, 28, 16);
      ctx.fillStyle = '#f2f4f7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${selection.width}`, sx + sw / 2, sy + sh + 12);
      ctx.fillText(`${selection.height}`, sx + sw + 18, sy + sh / 2);
    }

    // Interactive Shape Preview Overlay (Guides, Handles & Live Measurements)
    if (shapeOverlay) {
      const bounds = getShapeOverlayBounds(shapeOverlay);
      const sx = offsetX + bounds.x * scale;
      const sy = offsetY + bounds.y * scale;
      const sw = bounds.width * scale;
      const sh = bounds.height * scale;

      ctx.fillStyle = 'rgba(163, 230, 53, 0.06)';
      ctx.fillRect(sx, sy, sw, sh);

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#0d0e11';
      ctx.strokeRect(sx, sy, sw, sh);

      ctx.strokeStyle = shapeInputMode ? '#38bdf8' : '#a3e635';
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(sx, sy, sw, sh);
      ctx.setLineDash([]);

      if (!shapeInputMode) {
        if (shapeOverlay.kind === 'line' || shapeOverlay.kind === 'isoLine') {
          const lineRes = computeTwoPointLine({
            kind: shapeOverlay.kind,
            start: { x: shapeOverlay.x, y: shapeOverlay.y },
            end: {
              x: shapeOverlay.x2 ?? shapeOverlay.x + shapeOverlay.width - 1,
              y: shapeOverlay.y2 ?? shapeOverlay.y + shapeOverlay.height - 1,
            },
            lineMode: shapeOverlay.lineMode,
            isoStep: shapeOverlay.isoStep,
            color: { r: 255, g: 255, b: 255, a: 255 },
          });
          const p0x = offsetX + (shapeOverlay.x + 0.5) * scale;
          const p0y = offsetY + (shapeOverlay.y + 0.5) * scale;
          const p1x = offsetX + (lineRes.snappedEnd.x + 0.5) * scale;
          const p1y = offsetY + (lineRes.snappedEnd.y + 0.5) * scale;

          ctx.fillStyle = 'rgba(163, 230, 53, 0.4)';
          ctx.strokeStyle = '#a3e635';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p0x, p0y, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = 'rgba(56, 189, 248, 0.4)';
          ctx.strokeStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(p1x, p1y, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          const corners = [
            { x: sx, y: sy },
            { x: sx + sw, y: sy },
            { x: sx, y: sy + sh },
            { x: sx + sw, y: sy + sh },
          ];
          for (const c of corners) {
            ctx.fillStyle = 'rgba(163, 230, 53, 0.35)';
            ctx.strokeStyle = '#a3e635';
            ctx.lineWidth = 1.75;
            ctx.beginPath();
            ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }

      // Live measurement pill above overlay
      ctx.font = '600 11px "JetBrains Mono", monospace';
      const labelW = ctx.measureText(bounds.label).width + 14;
      const lx = Math.max(6, Math.min(cw - labelW - 6, sx + sw / 2 - labelW / 2));
      const ly = sy - 26 >= 6 ? sy - 26 : Math.min(ch - 26, sy + sh + 6);
      ctx.fillStyle = 'rgba(13, 14, 17, 0.9)';
      ctx.fillRect(lx, ly, labelW, 20);
      ctx.strokeStyle = shapeInputMode ? 'rgba(56, 189, 248, 0.6)' : 'rgba(163, 230, 53, 0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx, ly, labelW, 20);
      ctx.fillStyle = shapeInputMode ? '#38bdf8' : '#a3e635';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bounds.label, lx + labelW / 2, ly + 10);
    } else if (
      activeTool === 'shape' &&
      (shapeKind === 'line' || shapeKind === 'isoLine') &&
      twoPointLine.start
    ) {
      // 2-Point Line Start & End markers
      const drawPin = (p: Point, colorHex: string, tag: string) => {
        const px = offsetX + p.x * scale;
        const py = offsetY + p.y * scale;
        ctx.strokeStyle = '#0d0e11';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(px, py, scale, scale);
        ctx.strokeStyle = colorHex;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px, py, scale, scale);

        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(13, 14, 17, 0.9)';
        ctx.fillRect(px, py - 18, 16, 15);
        ctx.fillStyle = colorHex;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, px + 8, py - 10);
      };

      drawPin(twoPointLine.start, '#a3e635', 'S');
      if (twoPointLine.end) {
        const lineRes = computeTwoPointLine({
          kind: shapeKind,
          start: twoPointLine.start,
          end: twoPointLine.end,
          lineMode: shapeKind === 'line' ? shapeLineMode2D : shapeLineModeIso,
          isoStep: shapeIsoStep,
          color: { r: 255, g: 255, b: 255, a: 255 },
        });
        drawPin(lineRes.snappedEnd, '#38bdf8', 'E');

        const midX =
          offsetX + ((twoPointLine.start.x + lineRes.snappedEnd.x + 1) / 2) * scale;
        const minY = Math.min(twoPointLine.start.y, lineRes.snappedEnd.y);
        const topY = offsetY + minY * scale;
        ctx.font = '600 11px "JetBrains Mono", monospace';
        const labelW = ctx.measureText(lineRes.label).width + 14;
        const lx = Math.max(6, Math.min(cw - labelW - 6, midX - labelW / 2));
        const ly = Math.max(6, topY - 26);
        ctx.fillStyle = 'rgba(13, 14, 17, 0.9)';
        ctx.fillRect(lx, ly, labelW, 20);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(lx, ly, labelW, 20);
        ctx.fillStyle = '#38bdf8';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lineRes.label, lx + labelW / 2, ly + 10);
      }
    }

    // Trackpad PUSH Cursor Crosshair
    if (pushCursorMode) {
      const cx = offsetX + cursor.x * scale;
      const cy = offsetY + cursor.y * scale;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - 0.5, cy - 0.5, scale + 1, scale + 1);
      ctx.strokeStyle = '#a3e635';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - 1.5, cy - 1.5, scale + 3, scale + 3);

      const tag = `${cursor.x} : ${cursor.y}`;
      ctx.font = '600 11px "JetBrains Mono", monospace';
      const tw = ctx.measureText(tag).width + 12;
      const tx = Math.min(cw - tw - 6, cx + scale + 10);
      const ty = Math.max(6, cy - 10);
      ctx.fillStyle = 'rgba(13, 14, 17, 0.9)';
      ctx.fillRect(tx, ty, tw, 20);
      ctx.strokeStyle = 'rgba(163, 230, 53, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(tx, ty, tw, 20);
      ctx.fillStyle = '#a3e635';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, tx + 6, ty + 10);
    }

    ctx.restore();
  }, [
    activeColor,
    activeLayerId,
    activeTool,
    cursor,
    getMirrorX,
    gridOpacity,
    gridSpacing,
    gridStyle,
    height,
    isometricGrid,
    layers,
    lightDirection,
    pixelGrid,
    pushCursorMode,
    redrawTick,
    selection,
    selectionMode,
    selectToolMode,
    shadowPreviewStamps,
    shapeInputMode,
    shapeIsoStep,
    shapeKind,
    shapeLineMode2D,
    shapeLineModeIso,
    shapeOverlay,
    symmetryColumn,
    symmetryEnabled,
    twoPointLine,
    viewport,
    width,
  ]);

  const applyPencilSegment = (from: Point, to: Point, color: RGBA) => {
    if (!workingBuffer.current) return;
    const pts = bresenhamLine(from.x, from.y, to.x, to.y);
    for (const p of pts) {
      rawPoints.current.push(p);
    }
    const finalPts =
      pixelPerfect && activeTool === 'pencil' && brushSize === 1
        ? filterPixelPerfect(rawPoints.current)
        : rawPoints.current;

    const baseLayer = layers.find((l) => l.id === activeLayerId);
    if (!baseLayer) return;
    workingBuffer.current = cloneBuffer(baseLayer.data);
    for (const p of finalPts) {
      stampWithSymmetry(workingBuffer.current, p.x, p.y, brushSize, color);
    }
  };

  const hitTestCorner = (clientX: number, clientY: number): 'tl' | 'tr' | 'bl' | 'br' | null => {
    if (
      !selection ||
      selectionMode !== 'bounds' ||
      selection.mask ||
      (activeTool === 'select' && selectToolMode === 'magic') ||
      !containerRef.current
    )
      return null;
    const rect = containerRef.current.getBoundingClientRect();
    const { offsetX, offsetY, scale } = viewportRef.current;
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    const sx = offsetX + selection.x * scale;
    const sy = offsetY + selection.y * scale;
    const sw = selection.width * scale;
    const sh = selection.height * scale;
    const hitR = 20;
    const corners: { id: 'tl' | 'tr' | 'bl' | 'br'; x: number; y: number }[] = [
      { id: 'tl', x: sx, y: sy },
      { id: 'tr', x: sx + sw, y: sy },
      { id: 'bl', x: sx, y: sy + sh },
      { id: 'br', x: sx + sw, y: sy + sh },
    ];
    for (const c of corners) {
      if (Math.hypot(lx - c.x, ly - c.y) <= hitR) return c.id;
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    activePointers.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    // Strict 2-finger gesture lock
    if (activePointers.current.size >= 2) {
      gestureLockedRef.current = true;
      strokeMode.current = null;
      workingBuffer.current = null;
      rawPoints.current = [];
      lassoPoints.current = [];
      pendingTapPoint.current = null;
      shadedThisStroke.current.clear();

      const pts = Array.from(activePointers.current.values());
      const dx = pts[1].clientX - pts[0].clientX;
      const dy = pts[1].clientY - pts[0].clientY;
      pinchState.current = {
        dist: Math.hypot(dx, dy) || 1,
        midX: (pts[0].clientX + pts[1].clientX) / 2,
        midY: (pts[0].clientY + pts[1].clientY) / 2,
        startViewport: { ...viewportRef.current },
      };
      setRedrawTick((v) => v + 1);
      return;
    }

    if (gestureLockedRef.current) return;

    if (e.button === 1 || activeTool === 'pan') {
      isPanning.current = true;
      panStart.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        ox: viewportRef.current.offsetX,
        oy: viewportRef.current.offsetY,
      };
      return;
    }

    if (pushCursorMode) {
      strokeMode.current = 'push-cursor';
      trackpadPrev.current = { clientX: e.clientX, clientY: e.clientY, accX: 0, accY: 0 };
      return;
    }

    const pt = clampPt(screenToCanvas(e.clientX, e.clientY));
    const activeLayer = layers.find((l) => l.id === activeLayerId);
    if (!activeLayer) return;

    // Selection corner resize or inside-selection drag
    if (selection && (activeTool === 'select' || activeTool === 'lasso')) {
      const corner = hitTestCorner(e.clientX, e.clientY);
      if (corner) {
        strokeMode.current = 'select-resize';
        resizeCorner.current = corner;
        selectAnchor.current = {
          x: corner === 'tl' || corner === 'bl' ? selection.x + selection.width - 1 : selection.x,
          y: corner === 'tl' || corner === 'tr' ? selection.y + selection.height - 1 : selection.y,
        };
        return;
      }

      const isMagicMode = activeTool === 'select' && selectToolMode === 'magic';
      const insideBounds =
        pt.x >= selection.x &&
        pt.x < selection.x + selection.width &&
        pt.y >= selection.y &&
        pt.y < selection.y + selection.height;
      const inSelectedPixels =
        insideBounds &&
        (!selection.mask ||
          selection.mask[(pt.y - selection.y) * selection.width + (pt.x - selection.x)] === 1);
      const canDragSelection = isMagicMode
        ? selectionMode === 'pixels' && inSelectedPixels
        : insideBounds;

      if (canDragSelection) {
        strokeMode.current = 'select-move';
        if (selectionMode === 'pixels') {
          const updated = onEnsureSelectionPixelsFloating();
          moveStart.current = {
            px: pt.x,
            py: pt.y,
            origX: updated?.floating ? updated.floating.x : selection.x,
            origY: updated?.floating ? updated.floating.y : selection.y,
          };
        } else {
          // Bounds mode: move selection marquee without modifying underlying pixels
          moveStart.current = {
            px: pt.x,
            py: pt.y,
            origX: selection.x,
            origY: selection.y,
          };
        }
        return;
      } else {
        onCommitFloatingIfNeeded();
      }
    }

    if (activeTool === 'select') {
      if (selectToolMode === 'autofit') {
        strokeMode.current = 'select-autofit-new';
        selectAnchor.current = pt;
        autofitDragBox.current = { x: pt.x, y: pt.y, width: 1, height: 1 };
        onChangeSelection(null);
        setRedrawTick((v) => v + 1);
        return;
      }
      if (selectToolMode === 'magic') {
        strokeMode.current = 'select-magic-pending';
        pendingTapPoint.current = pt;
        selectAnchor.current = null;
        autofitDragBox.current = null;
        return;
      }
      strokeMode.current = 'select-new';
      selectAnchor.current = pt;
      onChangeSelection({ x: pt.x, y: pt.y, width: 1, height: 1 });
      return;
    }

    if (activeTool === 'lasso') {
      strokeMode.current = 'lasso';
      lassoPoints.current = [pt];
      onChangeSelection(null);
      return;
    }

    if (activeTool === 'eyedropper') {
      strokeMode.current = 'eyedropper';
      const comp = compositeLayers(layers, width, height);
      const px = getPixel(comp, width, height, pt.x, pt.y);
      if (px.a > 0) onPickColor(rgbaToHex(px));
      return;
    }

    // Defer flood fill until pointerup so 2-finger pinch never triggers accidental fill!
    if (activeTool === 'fill') {
      strokeMode.current = 'fill-pending';
      pendingTapPoint.current = pt;
      return;
    }

    if (activeTool === 'pencil' || activeTool === 'eraser') {
      strokeMode.current = activeTool;
      workingBuffer.current = cloneBuffer(activeLayer.data);
      rawPoints.current = [pt];
      const color =
        activeTool === 'eraser' ? { r: 0, g: 0, b: 0, a: 0 } : hexToRgba(activeColor);
      stampWithSymmetry(workingBuffer.current, pt.x, pt.y, brushSize, color);
      setRedrawTick((v) => v + 1);
      return;
    }

    if (activeTool === 'shade') {
      if (shadeToolMode === 'fill') {
        strokeMode.current = 'shade-fill-pending';
        pendingTapPoint.current = pt;
        return;
      }
      strokeMode.current = 'shade';
      workingBuffer.current = cloneBuffer(activeLayer.data);
      shadedThisStroke.current.clear();
      const dir: 1 | -1 = shadeMode === 'lighten' ? 1 : -1;
      const half = Math.floor((brushSize - 1) / 2);
      for (let dy = 0; dy < brushSize; dy++) {
        for (let dx = 0; dx < brushSize; dx++) {
          const px = pt.x - half + dx;
          const py = pt.y - half + dy;
          const key = `${px},${py}`;
          if (!shadedThisStroke.current.has(key)) {
            shadedThisStroke.current.add(key);
            const cur = getPixel(workingBuffer.current, width, height, px, py);
            if (cur.a > 0) {
              setPixel(
                workingBuffer.current,
                width,
                height,
                px,
                py,
                adjustPixelBrightness(cur, dir, brushSize)
              );
            }
          }
          const mx = getMirrorX(px);
          if (mx !== null) {
            const mkey = `${mx},${py}`;
            if (!shadedThisStroke.current.has(mkey)) {
              shadedThisStroke.current.add(mkey);
              const mcur = getPixel(workingBuffer.current, width, height, mx, py);
              if (mcur.a > 0) {
                setPixel(
                  workingBuffer.current,
                  width,
                  height,
                  mx,
                  py,
                  adjustPixelBrightness(mcur, dir, brushSize)
                );
              }
            }
          }
        }
      }
      rawPoints.current = [pt];
      setRedrawTick((v) => v + 1);
      return;
    }

    if (activeTool === 'shape') {
      if (shapeOverlay && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const { offsetX, offsetY, scale } = viewportRef.current;
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;
        const bounds = getShapeOverlayBounds(shapeOverlay);

        if (!shapeInputMode) {
          if (shapeOverlay.kind === 'line' || shapeOverlay.kind === 'isoLine') {
            const lineRes = computeTwoPointLine({
              kind: shapeOverlay.kind,
              start: { x: shapeOverlay.x, y: shapeOverlay.y },
              end: {
                x: shapeOverlay.x2 ?? shapeOverlay.x + shapeOverlay.width - 1,
                y: shapeOverlay.y2 ?? shapeOverlay.y + shapeOverlay.height - 1,
              },
              lineMode: shapeOverlay.lineMode,
              isoStep: shapeOverlay.isoStep,
              color: { r: 255, g: 255, b: 255, a: 255 },
            });
            const p0x = offsetX + (shapeOverlay.x + 0.5) * scale;
            const p0y = offsetY + (shapeOverlay.y + 0.5) * scale;
            const p1x = offsetX + (lineRes.snappedEnd.x + 0.5) * scale;
            const p1y = offsetY + (lineRes.snappedEnd.y + 0.5) * scale;

            if (Math.hypot(lx - p0x, ly - p0y) <= 22) {
              strokeMode.current = 'shape-endpoint';
              shapeEndpointWhich.current = 'start';
              return;
            }
            if (Math.hypot(lx - p1x, ly - p1y) <= 22) {
              strokeMode.current = 'shape-endpoint';
              shapeEndpointWhich.current = 'end';
              return;
            }
          } else {
            const sx = offsetX + bounds.x * scale;
            const sy = offsetY + bounds.y * scale;
            const sw = bounds.width * scale;
            const sh = bounds.height * scale;
            const corners: { id: 'tl' | 'tr' | 'bl' | 'br'; x: number; y: number }[] = [
              { id: 'tl', x: sx, y: sy },
              { id: 'tr', x: sx + sw, y: sy },
              { id: 'bl', x: sx, y: sy + sh },
              { id: 'br', x: sx + sw, y: sy + sh },
            ];
            for (const c of corners) {
              if (Math.hypot(lx - c.x, ly - c.y) <= 22) {
                strokeMode.current = 'shape-resize';
                shapeResizeAnchor.current = {
                  corner: c.id,
                  anchorX:
                    c.id === 'tl' || c.id === 'bl' ? bounds.x + bounds.width - 1 : bounds.x,
                  anchorY:
                    c.id === 'tl' || c.id === 'tr' ? bounds.y + bounds.height - 1 : bounds.y,
                  origOverlay: shapeOverlay,
                };
                return;
              }
            }
          }
        }

        // Body hit-test (with touch padding) to move overlay position
        const sx = offsetX + bounds.x * scale;
        const sy = offsetY + bounds.y * scale;
        const sw = bounds.width * scale;
        const sh = bounds.height * scale;
        const pad = 16;
        if (lx >= sx - pad && lx <= sx + sw + pad && ly >= sy - pad && ly <= sy + sh + pad) {
          strokeMode.current = 'shape-move';
          shapeMoveStart.current = {
            px: pt.x,
            py: pt.y,
            origX: shapeOverlay.x,
            origY: shapeOverlay.y,
            origX2: shapeOverlay.x2,
            origY2: shapeOverlay.y2,
          };
          return;
        }
        return;
      }

      // 2-Point Tap-to-Line workflow when Line or Iso Line is active without an overlay
      if (shapeKind === 'line' || shapeKind === 'isoLine') {
        if (!twoPointLine.start) {
          strokeMode.current = 'two-point-start';
          pendingTapPoint.current = pt;
        } else {
          strokeMode.current = 'two-point-end';
          pendingTapPoint.current = pt;
          onUpdateTwoPointLine({ start: twoPointLine.start, end: pt });
        }
      }
      return;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointers.current.has(e.pointerId)) {
      activePointers.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    }

    // 2-Finger Pinch & Pan
    if (activePointers.current.size >= 2 && pinchState.current && containerRef.current) {
      const pts = Array.from(activePointers.current.values());
      const dx = pts[1].clientX - pts[0].clientX;
      const dy = pts[1].clientY - pts[0].clientY;
      const newDist = Math.hypot(dx, dy) || 1;
      const newMidX = (pts[0].clientX + pts[1].clientX) / 2;
      const newMidY = (pts[0].clientY + pts[1].clientY) / 2;

      const rect = containerRef.current.getBoundingClientRect();
      const start = pinchState.current;
      const zoomFactor = newDist / start.dist;
      const nextScale = Math.max(1.5, Math.min(64, start.startViewport.scale * zoomFactor));

      const worldMidX =
        (start.midX - rect.left - start.startViewport.offsetX) / start.startViewport.scale;
      const worldMidY =
        (start.midY - rect.top - start.startViewport.offsetY) / start.startViewport.scale;

      const nextOffsetX = newMidX - rect.left - worldMidX * nextScale;
      const nextOffsetY = newMidY - rect.top - worldMidY * nextScale;

      updateViewport({ offsetX: nextOffsetX, offsetY: nextOffsetY, scale: nextScale });
      return;
    }

    if (gestureLockedRef.current) return;

    if (isPanning.current && panStart.current) {
      const startPan = panStart.current;
      const dx = e.clientX - startPan.clientX;
      const dy = e.clientY - startPan.clientY;
      const nextOffsetX = startPan.ox + dx;
      const nextOffsetY = startPan.oy + dy;
      updateViewport((v) => ({
        ...v,
        offsetX: nextOffsetX,
        offsetY: nextOffsetY,
      }));
      return;
    }

    if (strokeMode.current === 'push-cursor' && trackpadPrev.current) {
      const stepPx = Math.max(6, Math.min(20, viewportRef.current.scale * 0.85));
      const dx = e.clientX - trackpadPrev.current.clientX;
      const dy = e.clientY - trackpadPrev.current.clientY;
      trackpadPrev.current.clientX = e.clientX;
      trackpadPrev.current.clientY = e.clientY;
      trackpadPrev.current.accX += dx;
      trackpadPrev.current.accY += dy;

      const moveX = Math.trunc(trackpadPrev.current.accX / stepPx);
      const moveY = Math.trunc(trackpadPrev.current.accY / stepPx);
      if (moveX !== 0 || moveY !== 0) {
        trackpadPrev.current.accX -= moveX * stepPx;
        trackpadPrev.current.accY -= moveY * stepPx;
        const nextX = Math.max(0, Math.min(width - 1, cursorRef.current.x + moveX));
        const nextY = Math.max(0, Math.min(height - 1, cursorRef.current.y + moveY));
        if (nextX !== cursorRef.current.x || nextY !== cursorRef.current.y) {
          setCursor({ x: nextX, y: nextY });
          onCursorMove?.(nextX, nextY);
          if (pushHolding) {
            applyAtCursor(nextX, nextY);
          }
        }
      }
      return;
    }

    if (!strokeMode.current) return;
    const pt = clampPt(screenToCanvas(e.clientX, e.clientY));

    if (strokeMode.current === 'eyedropper') {
      const comp = compositeLayers(layers, width, height);
      const px = getPixel(comp, width, height, pt.x, pt.y);
      if (px.a > 0) onPickColor(rgbaToHex(px));
      return;
    }

    if (strokeMode.current === 'pencil' || strokeMode.current === 'eraser') {
      const last = rawPoints.current[rawPoints.current.length - 1] ?? pt;
      const color =
        strokeMode.current === 'eraser' ? { r: 0, g: 0, b: 0, a: 0 } : hexToRgba(activeColor);
      applyPencilSegment(last, pt, color);
      setRedrawTick((v) => v + 1);
      return;
    }

    if (strokeMode.current === 'shade' && workingBuffer.current) {
      const last = rawPoints.current[rawPoints.current.length - 1] ?? pt;
      const pts = bresenhamLine(last.x, last.y, pt.x, pt.y);
      const dir: 1 | -1 = shadeMode === 'lighten' ? 1 : -1;
      const half = Math.floor((brushSize - 1) / 2);
      for (const p of pts) {
        rawPoints.current.push(p);
        for (let dy = 0; dy < brushSize; dy++) {
          for (let dx = 0; dx < brushSize; dx++) {
            const px = p.x - half + dx;
            const py = p.y - half + dy;
            const key = `${px},${py}`;
            if (!shadedThisStroke.current.has(key)) {
              shadedThisStroke.current.add(key);
              const cur = getPixel(workingBuffer.current, width, height, px, py);
              if (cur.a > 0) {
                setPixel(
                  workingBuffer.current,
                  width,
                  height,
                  px,
                  py,
                  adjustPixelBrightness(cur, dir, brushSize)
                );
              }
            }
            const mx = getMirrorX(px);
            if (mx !== null) {
              const mkey = `${mx},${py}`;
              if (!shadedThisStroke.current.has(mkey)) {
                shadedThisStroke.current.add(mkey);
                const mcur = getPixel(workingBuffer.current, width, height, mx, py);
                if (mcur.a > 0) {
                  setPixel(
                    workingBuffer.current,
                    width,
                    height,
                    mx,
                    py,
                    adjustPixelBrightness(mcur, dir, brushSize)
                  );
                }
              }
            }
          }
        }
      }
      setRedrawTick((v) => v + 1);
      return;
    }

    if (strokeMode.current === 'select-new' && selectAnchor.current) {
      const x = Math.min(selectAnchor.current.x, pt.x);
      const y = Math.min(selectAnchor.current.y, pt.y);
      const w = Math.abs(pt.x - selectAnchor.current.x) + 1;
      const h = Math.abs(pt.y - selectAnchor.current.y) + 1;
      onChangeSelection({ x, y, width: w, height: h });
      return;
    }

    if (strokeMode.current === 'select-autofit-new' && selectAnchor.current) {
      const x = Math.min(selectAnchor.current.x, pt.x);
      const y = Math.min(selectAnchor.current.y, pt.y);
      const w = Math.abs(pt.x - selectAnchor.current.x) + 1;
      const h = Math.abs(pt.y - selectAnchor.current.y) + 1;
      autofitDragBox.current = { x, y, width: w, height: h };
      setRedrawTick((v) => v + 1);
      return;
    }

    if (strokeMode.current === 'select-magic-pending') {
      return;
    }

    if (strokeMode.current === 'select-resize' && selectAnchor.current && selection) {
      const x = Math.min(selectAnchor.current.x, pt.x);
      const y = Math.min(selectAnchor.current.y, pt.y);
      const w = Math.abs(pt.x - selectAnchor.current.x) + 1;
      const h = Math.abs(pt.y - selectAnchor.current.y) + 1;
      onChangeSelection({ ...selection, x, y, width: w, height: h });
      return;
    }

    if (strokeMode.current === 'select-move' && moveStart.current && selection) {
      const dx = pt.x - moveStart.current.px;
      const dy = pt.y - moveStart.current.py;
      const nx = moveStart.current.origX + dx;
      const ny = moveStart.current.origY + dy;
      onChangeSelection({
        ...selection,
        x: nx,
        y: ny,
        floating:
          selectionMode === 'pixels' && selection.floating
            ? { ...selection.floating, x: nx, y: ny }
            : selection.floating,
      });
      return;
    }

    if (strokeMode.current === 'shape-move' && shapeMoveStart.current && shapeOverlay) {
      const dx = pt.x - shapeMoveStart.current.px;
      const dy = pt.y - shapeMoveStart.current.py;
      onUpdateShapeOverlay({
        ...shapeOverlay,
        x: shapeMoveStart.current.origX + dx,
        y: shapeMoveStart.current.origY + dy,
        x2:
          shapeMoveStart.current.origX2 !== undefined
            ? shapeMoveStart.current.origX2 + dx
            : undefined,
        y2:
          shapeMoveStart.current.origY2 !== undefined
            ? shapeMoveStart.current.origY2 + dy
            : undefined,
      });
      return;
    }

    if (
      strokeMode.current === 'shape-endpoint' &&
      shapeEndpointWhich.current &&
      shapeOverlay
    ) {
      if (shapeEndpointWhich.current === 'start') {
        onUpdateShapeOverlay({
          ...shapeOverlay,
          x: pt.x,
          y: pt.y,
        });
      } else {
        onUpdateShapeOverlay({
          ...shapeOverlay,
          x2: pt.x,
          y2: pt.y,
        });
      }
      return;
    }

    if (
      strokeMode.current === 'shape-resize' &&
      shapeResizeAnchor.current &&
      shapeOverlay &&
      !shapeInputMode
    ) {
      const { anchorX, anchorY, origOverlay } = shapeResizeAnchor.current;
      const nx = Math.min(anchorX, pt.x);
      const ny = Math.min(anchorY, pt.y);
      const minW =
        origOverlay.kind === 'isoStairs' || origOverlay.kind === 'isoRamp'
          ? 6
          : origOverlay.kind === 'isoDome'
            ? 5
            : origOverlay.kind === 'isoCube' || origOverlay.kind === 'isoCylinder'
              ? 4
              : 2;
      const nw = Math.max(minW, Math.abs(pt.x - anchorX) + 1);
      let nh = Math.max(2, Math.abs(pt.y - anchorY) + 1);
      let nextRise = origOverlay.stairsRise;

      if (origOverlay.kind === 'isoCube') {
        nh = Math.max(getCubeTopHeight(nw) + 2, nh);
      } else if (origOverlay.kind === 'isoRamp') {
        nh = Math.max(getCubeTopHeight(nw) + 3, nh);
      } else if (origOverlay.kind === 'isoCylinder') {
        nh = Math.max(6, nh);
      } else if (origOverlay.kind === 'isoDome') {
        nh = Math.max(5, nh);
      } else if (origOverlay.kind === 'isoStairs') {
        const topH = getCubeTopHeight(nw);
        nextRise = Math.max(
          1,
          Math.min(6, Math.round(Math.max(origOverlay.stairsSteps, nh - topH) / origOverlay.stairsSteps))
        );
        nh = topH + origOverlay.stairsSteps * nextRise;
      }

      onUpdateShapeOverlay({
        ...shapeOverlay,
        x: nx,
        y: ny,
        width: nw,
        height: nh,
        stairsRise: nextRise,
      });
      return;
    }

    if (strokeMode.current === 'two-point-end' && twoPointLine.start) {
      onUpdateTwoPointLine({ start: twoPointLine.start, end: pt });
      return;
    }

    if (strokeMode.current === 'lasso') {
      const last = lassoPoints.current[lassoPoints.current.length - 1];
      if (!last || last.x !== pt.x || last.y !== pt.y) {
        lassoPoints.current.push(pt);
        setRedrawTick((v) => v + 1);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointers.current.delete(e.pointerId);
    if (activePointers.current.size < 2) {
      pinchState.current = null;
    }

    if (isPanning.current) {
      isPanning.current = false;
      panStart.current = null;
    }

    const wasLocked = gestureLockedRef.current;
    if (activePointers.current.size === 0) {
      gestureLockedRef.current = false;
    }

    const mode = strokeMode.current;
    strokeMode.current = null;

    if (wasLocked) {
      workingBuffer.current = null;
      pendingTapPoint.current = null;
      autofitDragBox.current = null;
      rawPoints.current = [];
      lassoPoints.current = [];
      return;
    }

    if (mode === 'fill-pending' && pendingTapPoint.current) {
      const activeLayer = layers.find((l) => l.id === activeLayerId);
      if (activeLayer) {
        const next = cloneBuffer(activeLayer.data);
        const c = hexToRgba(activeColor);
        let changed = floodFill(next, width, height, pendingTapPoint.current.x, pendingTapPoint.current.y, c);
        const mx = getMirrorX(pendingTapPoint.current.x);
        if (mx !== null) {
          changed = floodFill(next, width, height, mx, pendingTapPoint.current.y, c) || changed;
        }
        if (changed) onCommitStroke(next);
      }
      pendingTapPoint.current = null;
    } else if (mode === 'shade-fill-pending' && pendingTapPoint.current) {
      const activeLayer = layers.find((l) => l.id === activeLayerId);
      if (activeLayer) {
        const next = cloneBuffer(activeLayer.data);
        const dir: 1 | -1 = shadeMode === 'lighten' ? 1 : -1;
        let changed = floodShadeFill(
          next,
          width,
          height,
          pendingTapPoint.current.x,
          pendingTapPoint.current.y,
          dir,
          brushSize
        );
        const mx = getMirrorX(pendingTapPoint.current.x);
        if (mx !== null) {
          changed =
            floodShadeFill(next, width, height, mx, pendingTapPoint.current.y, dir, brushSize) ||
            changed;
        }
        if (changed) onCommitStroke(next);
      }
      pendingTapPoint.current = null;
    } else if (mode === 'select-autofit-new') {
      const box = autofitDragBox.current;
      autofitDragBox.current = null;
      const activeLayer = layers.find((l) => l.id === activeLayerId);
      if (activeLayer && box) {
        let layerBuf = activeLayer.data;
        if (selection?.floating) {
          layerBuf = cloneBuffer(layerBuf);
          blitBuffer(
            layerBuf,
            width,
            height,
            selection.floating.data,
            selection.floating.width,
            selection.floating.height,
            selection.floating.x,
            selection.floating.y,
            selection.floating.mask
          );
        }
        const tight = computeTightBounds(
          layerBuf,
          width,
          height,
          box.x,
          box.y,
          box.width,
          box.height
        );
        if (tight) {
          onChangeSelection(tight);
        } else {
          onChangeSelection(null);
          onNotify?.('No pixels inside area');
        }
      }
      setRedrawTick((v) => v + 1);
    } else if (mode === 'select-magic-pending') {
      const tapPt = pendingTapPoint.current;
      pendingTapPoint.current = null;
      autofitDragBox.current = null;
      const activeLayer = layers.find((l) => l.id === activeLayerId);
      if (activeLayer && tapPt) {
        let layerBuf = activeLayer.data;
        if (selection?.floating) {
          layerBuf = cloneBuffer(layerBuf);
          blitBuffer(
            layerBuf,
            width,
            height,
            selection.floating.data,
            selection.floating.width,
            selection.floating.height,
            selection.floating.x,
            selection.floating.y,
            selection.floating.mask
          );
        }
        const res = magicSelectPixels(
          layerBuf,
          width,
          height,
          tapPt.x,
          tapPt.y,
          magicSelectContiguous
        );
        if (res) {
          onChangeSelection({
            x: res.x,
            y: res.y,
            width: res.width,
            height: res.height,
            mask: res.mask,
          });
        } else {
          onChangeSelection(null);
          onNotify?.('Tap a colored pixel');
        }
      }
      setRedrawTick((v) => v + 1);
    } else if (mode === 'pencil' || mode === 'eraser' || mode === 'shade') {
      if (workingBuffer.current) {
        onCommitStroke(workingBuffer.current);
        workingBuffer.current = null;
      }
      rawPoints.current = [];
      shadedThisStroke.current.clear();
    } else if (mode === 'two-point-start' && pendingTapPoint.current) {
      onUpdateTwoPointLine({ start: pendingTapPoint.current, end: null });
      pendingTapPoint.current = null;
    } else if (mode === 'two-point-end' && pendingTapPoint.current) {
      pendingTapPoint.current = null;
    } else if (mode === 'lasso') {
      const res = rasterizePolygonMask(lassoPoints.current, width, height);
      lassoPoints.current = [];
      if (res) {
        onChangeSelection({
          x: res.x,
          y: res.y,
          width: res.width,
          height: res.height,
          mask: res.mask,
        });
      }
      setRedrawTick((v) => v + 1);
    }

    selectAnchor.current = null;
    resizeCorner.current = null;
    shapeResizeAnchor.current = null;
    shapeEndpointWhich.current = null;
    shapeMoveStart.current = null;
    moveStart.current = null;
    trackpadPrev.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const clientX = e.clientX;
    const clientY = e.clientY;
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    updateViewport((prev) => {
      const nextScale = Math.max(1.5, Math.min(64, prev.scale * factor));
      const worldX = (clientX - rect.left - prev.offsetX) / prev.scale;
      const worldY = (clientY - rect.top - prev.offsetY) / prev.scale;
      return {
        scale: nextScale,
        offsetX: clientX - rect.left - worldX * nextScale,
        offsetY: clientY - rect.top - worldY * nextScale,
      };
    });
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      onContextMenu={(e) => e.preventDefault()}
      className="relative flex-1 w-full h-full overflow-hidden bg-[#1e2026] touch-none-canvas"
    >
      <canvas ref={canvasRef} className="w-full h-full block pixelated" />

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          fitToContainer();
        }}
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute top-2.5 right-2.5 min-h-[32px] px-2 rounded-lg bg-[#0d0e11]/75 backdrop-blur-xs border border-white/10 text-[11px] font-mono tabular-nums text-[#cbd5e1] hover:text-white"
        title="Reset View"
      >
        {Math.round((viewport.scale * 100) / 8)}%
      </button>
    </div>
  );
};
