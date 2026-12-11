import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crosshair,
  Download,
  Eraser,
  Grid,
  Hash,
  Pipette,
  Plus,
  Redo2,
  Settings,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import { HistoryManager } from '../core/history';
import { getIsometricFaceColors, getShadowOffset, hexToRgba } from '../core/isometric';
import {
  blitBuffer,
  clearRegion,
  cloneBuffer,
  compositeLayers,
  createBuffer,
  cropBuffer,
  flipHorizontal,
  flipVertical,
  rotate90CCW,
  rotate90CW,
  setPixel,
} from '../core/pixelBuffer';
import { saveProject, saveUserSprite } from '../core/storage';
import {
  AppSettings,
  FloatingBuffer,
  Layer,
  LightDirection,
  Project,
  SelectionState,
  ShapeKind,
  SpriteItem,
  ToolId,
} from '../core/types';
import { getToolDef } from '../tools/toolRegistry';
import { CanvasStage } from './CanvasStage';
import { ColorPickerModal } from './ColorPickerModal';
import { ExportModal } from './ExportModal';
import { ShapeIcon, ToolIcon } from './Icons';
import { LayersDrawer } from './LayersDrawer';
import { SelectionActionBar } from './SelectionActionBar';
import { SpriteLibraryModal } from './SpriteLibraryModal';

interface EditorViewProps {
  project: Project;
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onProjectSaved: (updated: Project) => void;
  onBackHome: () => void;
  onOpenSettings: () => void;
}

const SHAPE_KINDS: { id: ShapeKind; label: string }[] = [
  { id: 'line', label: 'Line' },
  { id: 'rect', label: 'Rect' },
  { id: 'ellipse', label: 'Circle' },
  { id: 'isoDiamond', label: 'Iso Tile' },
  { id: 'isoCube', label: 'Iso Cube' },
];

export const EditorView: React.FC<EditorViewProps> = ({
  project: initialProject,
  settings,
  onUpdateSettings,
  onProjectSaved,
  onBackHome,
  onOpenSettings,
}) => {
  const [proj, setProj] = useState<Project>(initialProject);
  const [activeTool, setActiveTool] = useState<ToolId>('pencil');
  const [shadeMode, setShadeMode] = useState<'lighten' | 'darken'>('lighten');
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [clipboard, setClipboard] = useState<FloatingBuffer | null>(null);

  const [colorModalTab, setColorModalTab] = useState<'picker' | 'bulk' | null>(null);
  const [showSpriteModal, setShowSpriteModal] = useState(false);
  const [showLayersDrawer, setShowLayersDrawer] = useState(false);
  const [exportPayload, setExportPayload] = useState<{
    title: string;
    filename: string;
    width: number;
    height: number;
    buffer: Uint8ClampedArray;
    projectForJson?: Project;
  } | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [cursorCoords, setCursorCoords] = useState({
    x: Math.floor(initialProject.width / 2),
    y: Math.floor(initialProject.height / 2),
  });
  const [pushTriggerCount, setPushTriggerCount] = useState(0);
  const [pushHolding, setPushHolding] = useState(false);

  const historyRef = useRef(new HistoryManager());
  const [, setHistoryTick] = useState(0);
  const saveTimeoutRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2000);
  }, []);

  // Debounced auto-save to IndexedDB whenever project changes
  const scheduleSave = useCallback(
    (nextProj: Project) => {
      if (saveTimeoutRef.current) window.clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = window.setTimeout(async () => {
        const saved = await saveProject(nextProj);
        onProjectSaved(saved);
      }, 280);
    },
    [onProjectSaved]
  );

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) window.clearTimeout(saveTimeoutRef.current);
    };
  }, []);

  const updateProject = useCallback(
    (updater: (prev: Project) => Project, pushHistory = false) => {
      setProj((prev) => {
        if (pushHistory) {
          historyRef.current.push(
            historyRef.current.snapshotFrom(prev.layers, prev.activeLayerId)
          );
          setHistoryTick((t) => t + 1);
        }
        const next = updater(prev);
        scheduleSave(next);
        return next;
      });
    },
    [scheduleSave]
  );

  const commitFloatingIfNeeded = useCallback(() => {
    if (!selection?.floating) {
      setSelection(null);
      return;
    }
    const fl = selection.floating;
    updateProject(
      (prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== prev.activeLayerId) return l;
          const nextData = cloneBuffer(l.data);
          blitBuffer(
            nextData,
            prev.width,
            prev.height,
            fl.data,
            fl.width,
            fl.height,
            fl.x,
            fl.y,
            fl.mask
          );
          return { ...l, data: nextData };
        }),
      }),
      true
    );
    setSelection(null);
  }, [selection, updateProject]);

  const handleUndo = useCallback(() => {
    setSelection(null);
    setProj((prev) => {
      const snap = historyRef.current.undo(prev.layers, prev.activeLayerId);
      if (!snap) return prev;
      setHistoryTick((t) => t + 1);
      const next: Project = {
        ...prev,
        layers: snap.layers.map((l) => ({ ...l, data: cloneBuffer(l.data) })),
        activeLayerId: snap.activeLayerId,
      };
      scheduleSave(next);
      return next;
    });
  }, [scheduleSave]);

  const handleRedo = useCallback(() => {
    setSelection(null);
    setProj((prev) => {
      const snap = historyRef.current.redo(prev.layers, prev.activeLayerId);
      if (!snap) return prev;
      setHistoryTick((t) => t + 1);
      const next: Project = {
        ...prev,
        layers: snap.layers.map((l) => ({ ...l, data: cloneBuffer(l.data) })),
        activeLayerId: snap.activeLayerId,
      };
      scheduleSave(next);
      return next;
    });
  }, [scheduleSave]);

  const handleCommitStroke = useCallback(
    (nextLayerData: Uint8ClampedArray) => {
      updateProject(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.id === prev.activeLayerId ? { ...l, data: nextLayerData } : l
          ),
        }),
        true
      );
    },
    [updateProject]
  );

  const handlePickColor = useCallback(
    (hex: string) => {
      updateProject((prev) => {
        const exists = prev.palette.includes(hex);
        return {
          ...prev,
          activeColor: hex,
          palette: exists ? prev.palette : [...prev.palette, hex],
        };
      });
    },
    [updateProject]
  );

  // Ensure active selection pixels are lifted into floating buffer before transforms
  const ensureFloating = useCallback((): FloatingBuffer | null => {
    if (!selection) return null;
    if (selection.floating) return selection.floating;
    const activeLayer = proj.layers.find((l) => l.id === proj.activeLayerId);
    if (!activeLayer) return null;

    const lifted = cropBuffer(
      activeLayer.data,
      proj.width,
      proj.height,
      selection.x,
      selection.y,
      selection.width,
      selection.height,
      selection.mask
    );
    const cleared = cloneBuffer(activeLayer.data);
    clearRegion(
      cleared,
      proj.width,
      proj.height,
      selection.x,
      selection.y,
      selection.width,
      selection.height,
      selection.mask
    );
    handleCommitStroke(cleared);

    const fl: FloatingBuffer = {
      x: selection.x,
      y: selection.y,
      width: selection.width,
      height: selection.height,
      data: lifted,
      mask: selection.mask,
    };
    setSelection({ ...selection, floating: fl });
    return fl;
  }, [handleCommitStroke, proj.activeLayerId, proj.layers, proj.height, proj.width, selection]);

  const getSelectionBuffer = useCallback((): {
    width: number;
    height: number;
    data: Uint8ClampedArray;
    mask?: Uint8Array;
  } | null => {
    if (!selection) return null;
    if (selection.floating) {
      return {
        width: selection.floating.width,
        height: selection.floating.height,
        data: cloneBuffer(selection.floating.data),
        mask: selection.floating.mask,
      };
    }
    const activeLayer = proj.layers.find((l) => l.id === proj.activeLayerId);
    if (!activeLayer) return null;
    return {
      width: selection.width,
      height: selection.height,
      data: cropBuffer(
        activeLayer.data,
        proj.width,
        proj.height,
        selection.x,
        selection.y,
        selection.width,
        selection.height,
        selection.mask
      ),
      mask: selection.mask,
    };
  }, [proj.activeLayerId, proj.height, proj.layers, proj.width, selection]);

  const handleSelectionNudge = (dx: number, dy: number) => {
    const fl = ensureFloating();
    if (!fl) return;
    const nx = fl.x + dx;
    const ny = fl.y + dy;
    setSelection({
      x: nx,
      y: ny,
      width: fl.width,
      height: fl.height,
      mask: fl.mask,
      floating: { ...fl, x: nx, y: ny },
    });
  };

  const handleSelectionFlipH = () => {
    const fl = ensureFloating();
    if (!fl) return;
    const res = flipHorizontal(fl.data, fl.width, fl.height, fl.mask);
    setSelection({
      x: fl.x,
      y: fl.y,
      width: fl.width,
      height: fl.height,
      mask: res.mask,
      floating: { ...fl, data: res.data, mask: res.mask },
    });
  };

  const handleSelectionFlipV = () => {
    const fl = ensureFloating();
    if (!fl) return;
    const res = flipVertical(fl.data, fl.width, fl.height, fl.mask);
    setSelection({
      x: fl.x,
      y: fl.y,
      width: fl.width,
      height: fl.height,
      mask: res.mask,
      floating: { ...fl, data: res.data, mask: res.mask },
    });
  };

  const handleSelectionRotateCW = () => {
    const fl = ensureFloating();
    if (!fl) return;
    const res = rotate90CW(fl.data, fl.width, fl.height, fl.mask);
    setSelection({
      x: fl.x,
      y: fl.y,
      width: res.width,
      height: res.height,
      mask: res.mask,
      floating: {
        x: fl.x,
        y: fl.y,
        width: res.width,
        height: res.height,
        data: res.data,
        mask: res.mask,
      },
    });
  };

  const handleSelectionRotateCCW = () => {
    const fl = ensureFloating();
    if (!fl) return;
    const res = rotate90CCW(fl.data, fl.width, fl.height, fl.mask);
    setSelection({
      x: fl.x,
      y: fl.y,
      width: res.width,
      height: res.height,
      mask: res.mask,
      floating: {
        x: fl.x,
        y: fl.y,
        width: res.width,
        height: res.height,
        data: res.data,
        mask: res.mask,
      },
    });
  };

  const handleSelectionCopy = () => {
    const buf = getSelectionBuffer();
    if (!buf || !selection) return;
    setClipboard({
      x: selection.x,
      y: selection.y,
      width: buf.width,
      height: buf.height,
      data: buf.data,
      mask: buf.mask,
    });
    showToast('Copied selection');
  };

  const handleSelectionCut = () => {
    const buf = getSelectionBuffer();
    if (!buf || !selection) return;
    setClipboard({
      x: selection.x,
      y: selection.y,
      width: buf.width,
      height: buf.height,
      data: buf.data,
      mask: buf.mask,
    });
    if (!selection.floating) {
      const activeLayer = proj.layers.find((l) => l.id === proj.activeLayerId);
      if (activeLayer) {
        const next = cloneBuffer(activeLayer.data);
        clearRegion(
          next,
          proj.width,
          proj.height,
          selection.x,
          selection.y,
          selection.width,
          selection.height,
          selection.mask
        );
        handleCommitStroke(next);
      }
    }
    setSelection(null);
    showToast('Cut selection');
  };

  const handleSelectionPaste = () => {
    if (!clipboard) return;
    commitFloatingIfNeeded();
    const px = Math.max(0, Math.floor((proj.width - clipboard.width) / 2));
    const py = Math.max(0, Math.floor((proj.height - clipboard.height) / 2));
    setActiveTool('select');
    setSelection({
      x: px,
      y: py,
      width: clipboard.width,
      height: clipboard.height,
      mask: clipboard.mask,
      floating: {
        ...clipboard,
        x: px,
        y: py,
        data: cloneBuffer(clipboard.data),
      },
    });
  };

  const handleSelectionClear = () => {
    if (!selection) return;
    if (!selection.floating) {
      const activeLayer = proj.layers.find((l) => l.id === proj.activeLayerId);
      if (activeLayer) {
        const next = cloneBuffer(activeLayer.data);
        clearRegion(
          next,
          proj.width,
          proj.height,
          selection.x,
          selection.y,
          selection.width,
          selection.height,
          selection.mask
        );
        handleCommitStroke(next);
      }
    }
    setSelection(null);
  };

  const handleSaveSelectionToFile = () => {
    const buf = getSelectionBuffer();
    if (!buf) return;
    setExportPayload({
      title: 'Save Selection',
      filename: `${proj.name}-selection`,
      width: buf.width,
      height: buf.height,
      buffer: buf.data,
    });
  };

  const handleSaveSelectionToSpriteLibrary = async (name: string) => {
    const buf = getSelectionBuffer();
    if (!buf) return;
    const sprite: SpriteItem = {
      id: `sprite-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      width: buf.width,
      height: buf.height,
      data: buf.data,
      createdAt: Date.now(),
    };
    await saveUserSprite(sprite);
    showToast(`Saved "${name}" to Sprite Library`);
  };

  const handleInsertSprite = (sprite: SpriteItem) => {
    commitFloatingIfNeeded();
    const px = Math.max(0, Math.floor((proj.width - sprite.width) / 2));
    const py = Math.max(0, Math.floor((proj.height - sprite.height) / 2));
    setActiveTool('select');
    setSelection({
      x: px,
      y: py,
      width: sprite.width,
      height: sprite.height,
      floating: {
        x: px,
        y: py,
        width: sprite.width,
        height: sprite.height,
        data: cloneBuffer(sprite.data),
      },
    });
    showToast(`Placed ${sprite.name}`);
  };

  // Layer actions
  const handleCreateLayer = () => {
    const newId = `layer-${Date.now()}`;
    updateProject(
      (prev) => ({
        ...prev,
        layers: [
          ...prev.layers,
          {
            id: newId,
            name: `Layer ${prev.layers.length + 1}`,
            visible: true,
            opacity: 100,
            data: createBuffer(prev.width, prev.height),
          },
        ],
        activeLayerId: newId,
      }),
      true
    );
  };

  const handleApplyGroundShadow = () => {
    const activeLayer = proj.layers.find((l) => l.id === proj.activeLayerId);
    if (!activeLayer) return;
    const next = cloneBuffer(activeLayer.data);
    const { dx, dy } = getShadowOffset(proj.lightDirection);
    const { shadow } = getIsometricFaceColors(
      hexToRgba(proj.activeColor),
      proj.lightDirection,
      true
    );
    const shadowPx = { ...shadow, r: 14, g: 16, b: 22, a: 110 };

    for (let y = 0; y < proj.height; y++) {
      for (let x = 0; x < proj.width; x++) {
        const idx = (y * proj.width + x) * 4;
        if (activeLayer.data[idx + 3] > 20) {
          const sx = x + dx * 2;
          const sy = y + dy * 2;
          if (sx >= 0 && sy >= 0 && sx < proj.width && sy < proj.height) {
            const sIdx = (sy * proj.width + sx) * 4;
            if (activeLayer.data[sIdx + 3] === 0) {
              setPixel(next, proj.width, proj.height, sx, sy, shadowPx);
            }
          }
        }
      }
    }
    handleCommitStroke(next);
    showToast('Applied cast shadow');
  };

  const handleToolClick = (id: ToolId) => {
    const def = getToolDef(id);
    if (def.isAction) {
      if (id === 'color') setColorModalTab('picker');
      else if (id === 'sprite') setShowSpriteModal(true);
      else if (id === 'layers') setShowLayersDrawer(true);
      return;
    }
    if (id !== 'select' && id !== 'lasso' && selection) {
      commitFloatingIfNeeded();
    }
    setActiveTool(id);
  };

  const handleBack = async () => {
    commitFloatingIfNeeded();
    const saved = await saveProject(proj);
    onProjectSaved(saved);
    onBackHome();
  };

  const handleExportProject = () => {
    commitFloatingIfNeeded();
    const composited = compositeLayers(proj.layers, proj.width, proj.height);
    setExportPayload({
      title: 'Export Project',
      filename: proj.name,
      width: proj.width,
      height: proj.height,
      buffer: composited,
      projectForJson: proj,
    });
  };

  const toolRow1 = settings.toolOrder.slice(0, 6);
  const toolRow2 = settings.toolOrder.slice(6, 12);

  // Split palette into 2 clean horizontal rows
  const halfPal = Math.ceil(proj.palette.length / 2);
  const paletteRow1 = proj.palette.slice(0, halfPal);
  const paletteRow2 = proj.palette.slice(halfPal);

  return (
    <div className="h-full w-full bg-[#0d0e11] text-[#f2f4f7] flex flex-col overflow-hidden select-none">
      {/* Top Bar + 2-Row Swatch Palette */}
      <header className="shrink-0 bg-[#12141a] border-b border-white/10 z-20">
        {/* Compact Utility Row */}
        <div className="px-2 h-11 flex items-center justify-between gap-1 border-b border-white/5">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#cbd5e1] hover:text-white hover:bg-white/5"
              aria-label="Back to projects"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0 flex items-baseline gap-1.5">
              <span className="text-xs font-semibold text-[#f2f4f7] truncate max-w-[110px] sm:max-w-[200px]">
                {proj.name}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#6f7785] shrink-0">
                {proj.width}×{proj.height}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!historyRef.current.canUndo()}
              onClick={handleUndo}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#cbd5e1] disabled:opacity-30 hover:bg-white/5"
              aria-label="Undo"
              title="Undo"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!historyRef.current.canRedo()}
              onClick={handleRedo}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#cbd5e1] disabled:opacity-30 hover:bg-white/5"
              aria-label="Redo"
              title="Redo"
            >
              <Redo2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                updateProject((p) => ({ ...p, isometricGrid: !p.isometricGrid }))
              }
              className={`min-w-[36px] min-h-[36px] px-2 flex items-center justify-center gap-1 rounded-lg text-[11px] font-semibold border transition ${
                proj.isometricGrid
                  ? 'bg-[#a3e635]/15 border-[#a3e635]/50 text-[#a3e635]'
                  : 'border-transparent text-[#98a0ad] hover:bg-white/5'
              }`}
              title="Toggle 2:1 Isometric Grid"
            >
              <span>2:1</span>
            </button>

            <button
              type="button"
              onClick={() => updateProject((p) => ({ ...p, pixelGrid: !p.pixelGrid }))}
              className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border transition ${
                proj.pixelGrid
                  ? 'bg-white/10 border-white/20 text-white'
                  : 'border-transparent text-[#98a0ad] hover:bg-white/5'
              }`}
              aria-label="Toggle Pixel Grid"
              title="Pixel Grid"
            >
              <Grid className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  pushCursorMode: !settings.pushCursorMode,
                })
              }
              className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border transition ${
                settings.pushCursorMode
                  ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                  : 'border-transparent text-[#98a0ad] hover:bg-white/5'
              }`}
              aria-label="Toggle PUSH Cursor Mode"
              title="Trackpad PUSH Mode"
            >
              <Crosshair className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleExportProject}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#cbd5e1] hover:text-white hover:bg-white/5"
              aria-label="Export"
              title="Export PNG / JSON"
            >
              <Download className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#cbd5e1] hover:text-white hover:bg-white/5"
              aria-label="Settings"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2-Row Swatch Bar */}
        <div className="px-2 py-1.5 flex items-center gap-1.5">
          <div className="flex-1 flex flex-col gap-1 overflow-x-auto no-scrollbar">
            {[paletteRow1, paletteRow2].map((row, rIdx) => (
              <div key={rIdx} className="flex items-center gap-1">
                {row.map((hex) => {
                  const isActive = proj.activeColor === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateProject((p) => ({ ...p, activeColor: hex }))}
                      className={`w-7 h-6 shrink-0 rounded-md transition relative ${
                        isActive
                          ? 'ring-2 ring-white ring-offset-1 ring-offset-[#12141a] scale-105 z-10'
                          : 'border border-white/15 hover:scale-105'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Color ${hex}`}
                      title={hex}
                    />
                  );
                })}
                {rIdx === 1 && (
                  <button
                    type="button"
                    onClick={() => setColorModalTab('picker')}
                    className="w-7 h-6 shrink-0 rounded-md bg-[#1c1f26] border border-white/15 text-[#cbd5e1] flex items-center justify-center hover:text-white"
                    aria-label="Add or edit color"
                    title="Add / Edit Color"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setColorModalTab('bulk')}
            className="h-[52px] px-2.5 shrink-0 rounded-xl bg-[#1c1f26] border border-white/10 text-[#cbd5e1] hover:text-white flex flex-col items-center justify-center gap-0.5"
            title="Bulk Hex Import"
            aria-label="Bulk Hex Import"
          >
            <Hash className="w-4 h-4 text-[#a3e635]" />
            <span className="text-[10px] font-semibold">Hex</span>
          </button>
        </div>
      </header>

      {/* Center Viewport */}
      <main className="relative flex-1 min-h-0 flex flex-col">
        <CanvasStage
          width={proj.width}
          height={proj.height}
          layers={proj.layers}
          activeLayerId={proj.activeLayerId}
          activeTool={activeTool}
          activeColor={proj.activeColor}
          brushSize={settings.brushSize}
          pixelPerfect={settings.pixelPerfect}
          isometricGrid={proj.isometricGrid}
          pixelGrid={proj.pixelGrid}
          pushCursorMode={settings.pushCursorMode}
          shapeKind={settings.shapeKind}
          shapeFilled={settings.shapeFilled}
          autoShade={settings.autoShade}
          castShadow={settings.castShadow}
          lightDirection={proj.lightDirection}
          shadeMode={shadeMode}
          selection={selection}
          pushTriggerCount={pushTriggerCount}
          pushHolding={pushHolding}
          onCursorMove={(x, y) => setCursorCoords({ x, y })}
          onCommitStroke={handleCommitStroke}
          onPickColor={handlePickColor}
          onChangeSelection={setSelection}
          onCommitFloatingIfNeeded={commitFloatingIfNeeded}
        />

        {/* Toast Feedback (Zero Emojis) */}
        {toast && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-lg bg-[#0d0e11]/90 border border-[#a3e635]/40 text-xs font-medium text-[#f2f4f7] shadow-lg pointer-events-none">
            {toast}
          </div>
        )}

        {/* Contextual Floating Controls Above Dock */}
        <div className="absolute bottom-0 left-0 right-0 pointer-events-none flex flex-col items-center">
          <div className="w-full pointer-events-auto">
            {selection ? (
              <SelectionActionBar
                selection={selection}
                hasClipboard={!!clipboard}
                isometricGrid={proj.isometricGrid}
                onNudge={handleSelectionNudge}
                onFlipH={handleSelectionFlipH}
                onFlipV={handleSelectionFlipV}
                onRotateCCW={handleSelectionRotateCCW}
                onRotateCW={handleSelectionRotateCW}
                onCopy={handleSelectionCopy}
                onCut={handleSelectionCut}
                onPaste={handleSelectionPaste}
                onClear={handleSelectionClear}
                onSaveToFile={handleSaveSelectionToFile}
                onSaveToSpriteLibrary={handleSaveSelectionToSpriteLibrary}
                onCommitAndClose={commitFloatingIfNeeded}
                onCancelSelection={() => setSelection(null)}
              />
            ) : activeTool === 'shape' && !settings.pushCursorMode ? (
              <div className="mx-auto w-fit max-w-[96vw] mb-2 px-2 py-1.5 rounded-2xl bg-[#15171c]/95 backdrop-blur-md border border-white/15 shadow-2xl flex items-center gap-1 overflow-x-auto no-scrollbar">
                {SHAPE_KINDS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, shapeKind: s.id })}
                    className={`min-h-[38px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium shrink-0 transition ${
                      settings.shapeKind === s.id
                        ? 'bg-[#a3e635] text-[#0d0e11] font-bold'
                        : 'bg-[#1c1f26] text-[#cbd5e1] hover:text-white'
                    }`}
                    title={s.label}
                  >
                    <ShapeIcon kind={s.id} className="w-4 h-4" />
                    <span>{s.label}</span>
                  </button>
                ))}
                <div className="w-px h-5 bg-white/10 mx-0.5 shrink-0" />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ ...settings, shapeFilled: !settings.shapeFilled })
                  }
                  className={`min-h-[38px] px-2.5 rounded-xl text-xs font-semibold shrink-0 border ${
                    settings.shapeFilled
                      ? 'bg-[#a3e635]/15 border-[#a3e635]/50 text-[#a3e635]'
                      : 'bg-[#1c1f26] border-white/10 text-[#98a0ad]'
                  }`}
                >
                  <span className="flex items-center gap-1">
                    <Square className="w-3 h-3" />
                    {settings.shapeFilled ? 'Fill' : 'Line'}
                  </span>
                </button>
                {settings.shapeKind === 'isoCube' && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ ...settings, autoShade: !settings.autoShade })
                      }
                      className={`min-h-[38px] px-2.5 rounded-xl text-xs font-semibold shrink-0 border ${
                        settings.autoShade
                          ? 'bg-[#a3e635]/15 border-[#a3e635]/50 text-[#a3e635]'
                          : 'bg-[#1c1f26] border-white/10 text-[#98a0ad]'
                      }`}
                    >
                      Shade
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ ...settings, castShadow: !settings.castShadow })
                      }
                      className={`min-h-[38px] px-2.5 rounded-xl text-xs font-semibold shrink-0 border ${
                        settings.castShadow
                          ? 'bg-[#a3e635]/15 border-[#a3e635]/50 text-[#a3e635]'
                          : 'bg-[#1c1f26] border-white/10 text-[#98a0ad]'
                      }`}
                    >
                      Shadow
                    </button>
                  </>
                )}
              </div>
            ) : (activeTool === 'pencil' || activeTool === 'eraser' || activeTool === 'shade') &&
              !settings.pushCursorMode ? (
              <div className="mx-auto w-fit mb-2 px-2 py-1 rounded-xl bg-[#15171c]/90 backdrop-blur-md border border-white/10 shadow-lg flex items-center gap-1.5">
                {[1, 2, 3, 4].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, brushSize: sz })}
                    className={`min-w-[34px] h-8 rounded-lg text-xs font-mono tabular-nums font-semibold transition ${
                      settings.brushSize === sz
                        ? 'bg-[#a3e635] text-[#0d0e11]'
                        : 'bg-[#1c1f26] text-[#cbd5e1]'
                    }`}
                  >
                    {sz}px
                  </button>
                ))}
                {activeTool === 'pencil' && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, pixelPerfect: !settings.pixelPerfect })
                    }
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition ${
                      settings.pixelPerfect
                        ? 'bg-[#a3e635]/15 border-[#a3e635]/50 text-[#a3e635]'
                        : 'bg-[#1c1f26] border-white/10 text-[#98a0ad]'
                    }`}
                  >
                    Pixel-Perfect
                  </button>
                )}
                {activeTool === 'shade' && (
                  <button
                    type="button"
                    onClick={() =>
                      setShadeMode((m) => (m === 'lighten' ? 'darken' : 'lighten'))
                    }
                    className="h-8 px-2.5 rounded-lg bg-[#1c1f26] border border-white/10 text-xs font-semibold text-[#a3e635]"
                  >
                    {shadeMode === 'lighten' ? 'Lighten' : 'Darken'}
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </main>

      {/* Bottom Dock: Either PUSH Precision Bar OR User-Ordered 2-Row Tool Dock */}
      <footer className="shrink-0 bg-[#12141a] border-t border-white/10 z-20 pb-[env(safe-area-inset-bottom)]">
        {settings.pushCursorMode ? (
          <div className="p-2 max-w-xl mx-auto grid grid-cols-[56px_1fr_56px] gap-2 items-stretch">
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTool('eraser')}
                className={`flex-1 min-h-[44px] rounded-xl border flex items-center justify-center transition ${
                  activeTool === 'eraser'
                    ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                    : 'bg-[#1c1f26] border-white/10 text-[#e2e8f0]'
                }`}
                aria-label="Eraser"
              >
                <Eraser className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTool('eyedropper')}
                className={`flex-1 min-h-[44px] rounded-xl border flex items-center justify-center transition ${
                  activeTool === 'eyedropper'
                    ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                    : 'bg-[#1c1f26] border-white/10 text-[#e2e8f0]'
                }`}
                aria-label="Eyedropper"
              >
                <Pipette className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onPointerDown={() => {
                setPushHolding(true);
                setPushTriggerCount((c) => c + 1);
              }}
              onPointerUp={() => setPushHolding(false)}
              onPointerCancel={() => setPushHolding(false)}
              onPointerLeave={() => setPushHolding(false)}
              className={`min-h-[94px] rounded-2xl border flex flex-col items-center justify-center gap-1 transition touch-none-canvas ${
                pushHolding
                  ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11] scale-[0.99]'
                  : 'bg-[#f2f4f7] border-white text-[#0d0e11]'
              }`}
            >
              <span className="text-lg font-bold tracking-[0.35em] pl-[0.35em]">PUSH</span>
              <span className="text-xs font-mono tabular-nums opacity-75">
                {cursorCoords.x} : {cursorCoords.y} · {getToolDef(activeTool).shortLabel}
              </span>
            </button>

            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, pushCursorMode: false })
                }
                className="flex-1 min-h-[44px] rounded-xl bg-[#1c1f26] border border-white/10 text-[#e2e8f0] flex items-center justify-center"
                aria-label="Exit PUSH mode"
              >
                <X className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={!historyRef.current.canUndo()}
                onClick={handleUndo}
                className="flex-1 min-h-[44px] rounded-xl bg-[#1c1f26] border border-white/10 text-[#e2e8f0] flex items-center justify-center disabled:opacity-30"
                aria-label="Undo"
              >
                <Undo2 className="w-5 h-5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="px-2 py-1.5 max-w-3xl mx-auto flex flex-col gap-1.5">
            {[toolRow1, toolRow2].map((row, rIdx) => (
              <div key={rIdx} className="grid grid-cols-6 gap-1.5">
                {row.map((toolId) => {
                  const def = getToolDef(toolId);
                  const isActive = activeTool === toolId;
                  return (
                    <button
                      key={toolId}
                      type="button"
                      onClick={() => handleToolClick(toolId)}
                      className={`min-h-[46px] rounded-xl border flex flex-col items-center justify-center gap-0.5 transition ${
                        isActive
                          ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                          : 'bg-[#1c1f26] border-white/10 text-[#e2e8f0] hover:border-white/25'
                      }`}
                      title={def.label}
                    >
                      {toolId === 'color' ? (
                        <span
                          className="w-4 h-4 rounded-sm border border-black/30"
                          style={{ backgroundColor: proj.activeColor }}
                        />
                      ) : (
                        <ToolIcon id={toolId} className="w-4 h-4" />
                      )}
                      <span className="text-[10px] font-medium leading-none truncate max-w-full px-1">
                        {def.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </footer>

      {/* Modals & Drawers */}
      {colorModalTab && (
        <ColorPickerModal
          initialColor={proj.activeColor}
          palette={proj.palette}
          initialTab={colorModalTab}
          onSelectColor={(hex) => updateProject((p) => ({ ...p, activeColor: hex }))}
          onAddSwatch={(hex) =>
            updateProject((p) => ({
              ...p,
              palette: p.palette.includes(hex) ? p.palette : [...p.palette, hex],
            }))
          }
          onUpdateSelectedSwatch={(oldHex, newHex) =>
            updateProject((p) => ({
              ...p,
              palette: p.palette.map((c) => (c === oldHex ? newHex : c)),
              activeColor: newHex,
            }))
          }
          onDeleteSwatch={(hex) =>
            updateProject((p) => {
              const filtered = p.palette.filter((c) => c !== hex);
              return {
                ...p,
                palette: filtered.length > 0 ? filtered : ['#FFFFFF'],
                activeColor: filtered[0] ?? '#FFFFFF',
              };
            })
          }
          onBulkApply={(colors, mode) => {
            updateProject((p) => {
              const nextPal =
                mode === 'replace'
                  ? colors
                  : [...p.palette, ...colors.filter((c) => !p.palette.includes(c))];
              return {
                ...p,
                palette: nextPal.length > 0 ? nextPal : p.palette,
                activeColor: colors[0] ?? p.activeColor,
              };
            });
            showToast(`Loaded ${colors.length} colors`);
          }}
          onClose={() => setColorModalTab(null)}
        />
      )}

      {showSpriteModal && (
        <SpriteLibraryModal
          onInsertSprite={handleInsertSprite}
          onClose={() => setShowSpriteModal(false)}
        />
      )}

      {showLayersDrawer && (
        <LayersDrawer
          layers={proj.layers}
          activeLayerId={proj.activeLayerId}
          width={proj.width}
          height={proj.height}
          lightDirection={proj.lightDirection}
          autoShade={settings.autoShade}
          castShadow={settings.castShadow}
          onSelectLayer={(id) => updateProject((p) => ({ ...p, activeLayerId: id }))}
          onCreateLayer={handleCreateLayer}
          onToggleVisible={(id) =>
            updateProject(
              (p) => ({
                ...p,
                layers: p.layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)),
              }),
              true
            )
          }
          onChangeOpacity={(id, opacity) =>
            updateProject((p) => ({
              ...p,
              layers: p.layers.map((l) => (l.id === id ? { ...l, opacity } : l)),
            }))
          }
          onMoveLayer={(id, delta) =>
            updateProject((p) => {
              const idx = p.layers.findIndex((l) => l.id === id);
              const target = idx + delta;
              if (idx < 0 || target < 0 || target >= p.layers.length) return p;
              const next = [...p.layers];
              const [item] = next.splice(idx, 1);
              next.splice(target, 0, item);
              return { ...p, layers: next };
            }, true)
          }
          onDuplicateLayer={(id) =>
            updateProject((p) => {
              const src = p.layers.find((l) => l.id === id);
              if (!src) return p;
              const copy: Layer = {
                ...src,
                id: `layer-${Date.now()}`,
                name: `${src.name} Copy`,
                data: cloneBuffer(src.data),
              };
              return {
                ...p,
                layers: [...p.layers, copy],
                activeLayerId: copy.id,
              };
            }, true)
          }
          onMergeDown={(id) =>
            updateProject((p) => {
              const idx = p.layers.findIndex((l) => l.id === id);
              if (idx <= 0) return p;
              const upper = p.layers[idx];
              const lower = p.layers[idx - 1];
              const mergedData = compositeLayers([lower, upper], p.width, p.height);
              const nextLayers = p.layers
                .filter((l) => l.id !== upper.id)
                .map((l) => (l.id === lower.id ? { ...l, data: mergedData, opacity: 100 } : l));
              return {
                ...p,
                layers: nextLayers,
                activeLayerId: lower.id,
              };
            }, true)
          }
          onDeleteLayer={(id) =>
            updateProject((p) => {
              if (p.layers.length <= 1) return p;
              const nextLayers = p.layers.filter((l) => l.id !== id);
              return {
                ...p,
                layers: nextLayers,
                activeLayerId:
                  p.activeLayerId === id ? nextLayers[nextLayers.length - 1].id : p.activeLayerId,
              };
            }, true)
          }
          onChangeLightDirection={(dir: LightDirection) => {
            updateProject((p) => ({ ...p, lightDirection: dir }));
            onUpdateSettings({ ...settings, lightDirection: dir });
          }}
          onToggleAutoShade={() =>
            onUpdateSettings({ ...settings, autoShade: !settings.autoShade })
          }
          onToggleCastShadow={() =>
            onUpdateSettings({ ...settings, castShadow: !settings.castShadow })
          }
          onApplyGroundShadow={handleApplyGroundShadow}
          onClose={() => setShowLayersDrawer(false)}
        />
      )}

      {exportPayload && (
        <ExportModal
          title={exportPayload.title}
          defaultFilename={exportPayload.filename}
          width={exportPayload.width}
          height={exportPayload.height}
          buffer={exportPayload.buffer}
          projectForJson={exportPayload.projectForJson}
          onClose={() => setExportPayload(null)}
        />
      )}
    </div>
  );
};
