import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  FolderOpen,
  Grid,
  Hand,
  Layers,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BUILTIN_SPRITES } from '../core/starterSprites';
import {
  clearEditorSession,
  createProjectObject,
  DEFAULT_TOOL_ORDER,
  deleteProject,
  getAllProjects,
  getAllUserSprites,
  saveProject,
} from '../core/storage';
import { compositeLayers } from '../core/pixelBuffer';
import { AppSettings, Project, SpriteItem, ToolId } from '../core/types';
import { getToolDef } from '../tools/toolRegistry';
import { ToolIcon } from './Icons';

interface SettingsViewProps {
  settings: AppSettings;
  activeProject: Project | null;
  onUpdateSettings: (next: AppSettings) => void;
  onOpenProject: (project: Project) => void;
  onOpenHomeWork: () => void;
  onBack: () => void;
}

type SettingsTab = 'reorder' | 'isoPreview' | 'project';

interface SizePreset {
  label: string;
  width: number;
  height: number;
  iso?: boolean;
}

const PRESETS: SizePreset[] = [
  { label: '16x16', width: 16, height: 16 },
  { label: '32x32', width: 32, height: 32 },
  { label: '64x64', width: 64, height: 64 },
  { label: '128x128', width: 128, height: 128 },
  { label: '32x16 Iso', width: 32, height: 16, iso: true },
  { label: '64x32 Iso', width: 64, height: 32, iso: true },
  { label: '64x64 Iso', width: 64, height: 64, iso: true },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  activeProject,
  onUpdateSettings,
  onOpenProject,
  onOpenHomeWork,
  onBack,
}) => {
  const [tab, setTab] = useState<SettingsTab>('reorder');

  // --- REORDER TAB STATE ---
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [holdMoveEngaged, setHoldMoveEngaged] = useState(false);
  const [draggingSlot, setDraggingSlot] = useState<number | null>(null);
  const draggingSlotRef = useRef<number | null>(null);

  const swapTools = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    if (fromIdx >= settings.toolOrder.length || toIdx >= settings.toolOrder.length) return;
    const nextOrder = [...settings.toolOrder];
    const tmp = nextOrder[fromIdx];
    nextOrder[fromIdx] = nextOrder[toIdx];
    nextOrder[toIdx] = tmp;
    onUpdateSettings({ ...settings, toolOrder: nextOrder });
  };

  const handleDockTileTap = (index: number) => {
    if (holdMoveEngaged) return;
    if (selectedSlot === null) {
      setSelectedSlot(index);
      return;
    }
    if (selectedSlot === index) {
      setSelectedSlot(null);
      return;
    }
    swapTools(selectedSlot, index);
    setSelectedSlot(null);
  };

  const handleDockPointerDown = (index: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (!holdMoveEngaged) return;
    e.preventDefault();
    (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
    draggingSlotRef.current = index;
    setDraggingSlot(index);
    setSelectedSlot(null);
  };

  const handleDockPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!holdMoveEngaged || draggingSlotRef.current === null) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const tile = el?.closest('[data-tool-slot]') as HTMLElement | null;
    if (!tile) return;
    const targetIdx = parseInt(tile.dataset.toolSlot ?? '', 10);
    if (!Number.isNaN(targetIdx) && targetIdx !== draggingSlotRef.current) {
      swapTools(draggingSlotRef.current, targetIdx);
      draggingSlotRef.current = targetIdx;
      setDraggingSlot(targetIdx);
    }
  };

  const handleDockPointerUp = () => {
    draggingSlotRef.current = null;
    setDraggingSlot(null);
  };

  const resetOrder = () => {
    onUpdateSettings({ ...settings, toolOrder: [...DEFAULT_TOOL_ORDER] });
    setSelectedSlot(null);
    draggingSlotRef.current = null;
    setDraggingSlot(null);
  };

  const colCount = Math.max(1, Math.ceil(settings.toolOrder.length / 2));
  const dockRows: ToolId[][] = [
    settings.toolOrder.slice(0, colCount),
    settings.toolOrder.slice(colCount),
  ];

  // --- ISO PREVIEW TAB STATE ---
  const [sprites, setSprites] = useState<SpriteItem[]>([]);
  const [uploadedTile, setUploadedTile] = useState<{
    name: string;
    width: number;
    height: number;
    data: Uint8ClampedArray;
  } | null>(null);
  const [sourceKind, setSourceKind] = useState<string>(
    activeProject ? 'current-canvas' : BUILTIN_SPRITES[0]?.id ?? ''
  );
  const [colsInput, setColsInput] = useState('');
  const [rowsInput, setRowsInput] = useState('');
  const [activeCols, setActiveCols] = useState(6);
  const [activeRows, setActiveRows] = useState(6);
  const [elevation, setElevation] = useState(0);
  const [tileSpacing, setTileSpacing] = useState(0);
  const [isoError, setIsoError] = useState('');
  const [zoom, setZoom] = useState(2);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const isoDragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const isoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isoWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    getAllUserSprites().then((user) => {
      setSprites([...user, ...BUILTIN_SPRITES]);
    });
  }, []);

  const currentCanvasTile = useMemo(() => {
    if (!activeProject) return null;
    return {
      width: activeProject.width,
      height: activeProject.height,
      data: compositeLayers(activeProject.layers, activeProject.width, activeProject.height),
    };
  }, [activeProject]);

  const activeTile = useMemo(() => {
    if (sourceKind === 'uploaded' && uploadedTile) {
      return uploadedTile;
    }
    if (sourceKind === 'current-canvas' && currentCanvasTile) {
      return currentCanvasTile;
    }
    const found = sprites.find((s) => s.id === sourceKind);
    if (found) {
      return { width: found.width, height: found.height, data: found.data };
    }
    if (currentCanvasTile) return currentCanvasTile;
    const fallback = BUILTIN_SPRITES[0];
    return { width: fallback.width, height: fallback.height, data: fallback.data };
  }, [currentCanvasTile, sourceKind, sprites, uploadedTile]);

  const handleUploadSpriteFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const w = Math.max(1, Math.min(256, img.width));
      const h = Math.max(1, Math.min(256, img.height));
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        setUploadedTile({
          name: file.name,
          width: w,
          height: h,
          data: imgData.data,
        });
        setSourceKind('uploaded');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
    e.target.value = '';
  };

  const handleApplyIsoGrid = (e: React.FormEvent) => {
    e.preventDefault();
    const c = colsInput ? parseInt(colsInput, 10) : activeCols;
    const r = rowsInput ? parseInt(rowsInput, 10) : activeRows;
    if (Number.isNaN(c) || Number.isNaN(r) || c < 1 || r < 1 || c > 40 || r > 40) {
      setIsoError('Enter 1–40 tiles for Cols and Rows.');
      return;
    }
    setIsoError('');
    setActiveCols(c);
    setActiveRows(r);
    setPan({ x: 0, y: 0 });
  };

  useEffect(() => {
    if (tab !== 'isoPreview') return;
    const canvas = isoCanvasRef.current;
    const wrap = isoWrapRef.current;
    if (!canvas || !wrap) return;

    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, wrap.clientWidth);
    const ch = Math.max(1, wrap.clientHeight);
    if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
      canvas.width = cw * dpr;
      canvas.height = ch * dpr;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#0d0e11';
    ctx.fillRect(0, 0, cw, ch);

    const off = document.createElement('canvas');
    off.width = activeTile.width;
    off.height = activeTile.height;
    const oCtx = off.getContext('2d');
    if (!oCtx) {
      ctx.restore();
      return;
    }
    oCtx.putImageData(
      new ImageData(new Uint8ClampedArray(activeTile.data), activeTile.width, activeTile.height),
      0,
      0
    );

    const stepX = Math.max(2, activeTile.width / 2 + tileSpacing);
    const stepY = Math.max(1, activeTile.width / 4 + tileSpacing * 0.5);
    const tierStepY = Math.max(2, Math.round(activeTile.height * 0.35));

    ctx.imageSmoothingEnabled = false;
    ctx.translate(cw / 2 + pan.x, ch * 0.25 + pan.y);
    ctx.scale(zoom, zoom);

    for (let gy = 0; gy < activeRows; gy++) {
      for (let gx = 0; gx < activeCols; gx++) {
        const isoX = (gx - gy) * stepX - activeTile.width / 2;
        const isoY = (gx + gy) * stepY - (activeRows * stepY) / 2;

        const maxTier =
          elevation === 0
            ? 0
            : Math.max(
                0,
                Math.round(
                  elevation *
                    (0.5 +
                      0.5 *
                        Math.sin((gx / Math.max(1, activeCols - 1)) * Math.PI) *
                        Math.sin((gy / Math.max(1, activeRows - 1)) * Math.PI))
                )
              );

        for (let tier = 0; tier <= maxTier; tier++) {
          ctx.drawImage(off, isoX, isoY - tier * tierStepY);
        }
      }
    }

    ctx.restore();
  }, [activeCols, activeRows, activeTile, elevation, pan, tab, tileSpacing, zoom]);

  // --- PROJECT TAB STATE ---
  const [projName, setProjName] = useState('');
  const [widthInput, setWidthInput] = useState('');
  const [heightInput, setHeightInput] = useState('');
  const [isoGrid, setIsoGrid] = useState(true);
  const [formError, setFormError] = useState('');
  const [savedProjects, setSavedProjects] = useState<Project[]>([]);

  useEffect(() => {
    if (tab === 'project') {
      getAllProjects().then(setSavedProjects);
    }
  }, [tab]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseInt(widthInput, 10);
    const h = parseInt(heightInput, 10);
    if (!widthInput || !heightInput || Number.isNaN(w) || Number.isNaN(h)) {
      setFormError('Enter Width and Height (1–512).');
      return;
    }
    if (w < 1 || w > 512 || h < 1 || h > 512) {
      setFormError('Size must be between 1 and 512.');
      return;
    }
    const created = createProjectObject({
      name: projName.trim() || `Scene ${w}x${h}`,
      width: w,
      height: h,
      isometricGrid: isoGrid,
      pixelGrid: true,
      lightDirection: settings.lightDirection,
    });
    const saved = await saveProject(created);
    onOpenProject(saved);
  };

  const handleDeleteSavedProject = async (id: string) => {
    await deleteProject(id);
    if (activeProject?.id === id) {
      await clearEditorSession();
    }
    setSavedProjects((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="h-full w-full bg-[#0d0e11] text-[#f2f4f7] flex flex-col overflow-hidden">
      {/* Header */}
      <header className="shrink-0 bg-[#0d0e11]/95 border-b border-white/10">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-[#cbd5e1] hover:text-white"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-base font-semibold">Settings</h1>
          <div className="w-[44px]" />
        </div>

        {/* Settings Tab Switcher */}
        <div className="max-w-3xl mx-auto px-4 pb-3">
          <div className="grid grid-cols-3 p-1 rounded-xl bg-[#15171c] border border-white/10 gap-1">
            {[
              { id: 'reorder' as const, label: 'Reorder', Icon: SlidersHorizontal },
              { id: 'isoPreview' as const, label: 'Iso Preview', Icon: Layers },
              { id: 'project' as const, label: 'Project', Icon: FolderOpen },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  tab === item.id
                    ? 'bg-[#a3e635] text-[#0d0e11]'
                    : 'text-[#98a0ad] hover:text-white'
                }`}
              >
                <item.Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 py-4 pb-10 flex flex-col gap-4">
          {tab === 'reorder' && (
            <section className="rounded-2xl bg-[#15171c] border border-white/10 p-4 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="text-sm font-semibold text-[#f2f4f7]">Dock Preview</h2>
                  <p className="text-xs text-[#98a0ad] mt-0.5">
                    {holdMoveEngaged
                      ? 'Hold and drag any tool into a new slot'
                      : 'Tap two tools to swap or engage Hold/Swipe'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setHoldMoveEngaged((v) => !v);
                      setSelectedSlot(null);
                    }}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition ${
                      holdMoveEngaged
                        ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                        : 'bg-[#1c1f26] border-white/15 text-[#e2e8f0] hover:border-white/30'
                    }`}
                  >
                    <Hand className="w-3.5 h-3.5" />
                    <span>{holdMoveEngaged ? 'Moving Active' : 'Hold / Swipe'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={resetOrder}
                    className="min-h-[38px] px-2.5 rounded-xl bg-[#1c1f26] border border-white/10 text-xs font-medium text-[#cbd5e1] hover:text-white flex items-center gap-1"
                    title="Reset tool order"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {/* Interactive Dock Preview Matching Editor Dock */}
              <div
                className={`rounded-xl bg-[#0d0e11] border border-white/10 p-2.5 overflow-x-auto no-scrollbar ${
                  holdMoveEngaged ? 'touch-none-canvas' : ''
                }`}
              >
                <div className="flex flex-col gap-1.5 min-w-max sm:min-w-full">
                  {dockRows.map((row, rIdx) => (
                    <div
                      key={rIdx}
                      className="grid gap-1.5"
                      style={{ gridTemplateColumns: `repeat(${colCount}, minmax(48px, 1fr))` }}
                    >
                      {row.map((toolId, cIdx) => {
                        const globalIdx = rIdx * colCount + cIdx;
                        const isSelected = selectedSlot === globalIdx;
                        const isDragging = draggingSlot === globalIdx;
                        const def = getToolDef(toolId);
                        return (
                          <button
                            key={toolId}
                            type="button"
                            data-tool-slot={globalIdx}
                            onClick={() => handleDockTileTap(globalIdx)}
                            onPointerDown={(e) => handleDockPointerDown(globalIdx, e)}
                            onPointerMove={handleDockPointerMove}
                            onPointerUp={handleDockPointerUp}
                            onPointerCancel={handleDockPointerUp}
                            className={`min-h-[48px] rounded-lg border flex flex-col items-center justify-center gap-0.5 transition select-none ${
                              isDragging
                                ? 'bg-[#a3e635] border-white text-[#0d0e11] scale-105 shadow-lg z-10'
                                : isSelected
                                  ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                                  : holdMoveEngaged
                                    ? 'bg-[#1c1f26] border-[#a3e635]/40 text-[#e2e8f0] cursor-grab active:cursor-grabbing'
                                    : 'bg-[#1c1f26] border-white/10 text-[#e2e8f0] hover:border-white/25'
                            }`}
                          >
                            <ToolIcon id={toolId} className="w-4 h-4" />
                            <span className="text-[10px] font-medium leading-none truncate max-w-full px-1">
                              {def.shortLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {tab === 'isoPreview' && (
            <section className="rounded-2xl bg-[#15171c] border border-white/10 p-3.5 flex flex-col gap-3">
              {/* Source Picker & Upload */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={sourceKind}
                  onChange={(e) => setSourceKind(e.target.value)}
                  className="flex-1 min-w-[180px] h-10 px-2.5 rounded-xl bg-[#0d0e11] border border-white/10 text-xs text-white focus:outline-none focus:border-[#a3e635]"
                >
                  {activeProject && currentCanvasTile && (
                    <option value="current-canvas">
                      Current Canvas ({currentCanvasTile.width}×{currentCanvasTile.height})
                    </option>
                  )}
                  {uploadedTile && (
                    <option value="uploaded">
                      Uploaded: {uploadedTile.name} ({uploadedTile.width}×{uploadedTile.height})
                    </option>
                  )}
                  {sprites.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} ({sp.width}×{sp.height})
                    </option>
                  ))}
                </select>

                <label className="h-10 px-3 rounded-xl bg-[#1c1f26] border border-white/15 text-xs font-semibold text-[#e2e8f0] hover:border-white/30 flex items-center gap-1.5 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5 text-[#a3e635]" />
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadSpriteFile}
                    className="sr-only"
                  />
                </label>
              </div>

              {/* Grid Dimensions & Parameters */}
              <form onSubmit={handleApplyIsoGrid} className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={colsInput}
                    onChange={(e) => setColsInput(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="Cols (e.g. 6)"
                    className="w-24 h-9 px-2.5 rounded-xl bg-[#0d0e11] border border-white/10 text-xs tabular-nums text-white placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={rowsInput}
                    onChange={(e) => setRowsInput(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="Rows (e.g. 6)"
                    className="w-24 h-9 px-2.5 rounded-xl bg-[#0d0e11] border border-white/10 text-xs tabular-nums text-white placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                  />
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-xl bg-[#a3e635] text-[#0d0e11] text-xs font-bold"
                  >
                    Render
                  </button>
                  <span className="text-[11px] font-mono tabular-nums text-[#98a0ad] ml-auto">
                    {activeCols}×{activeRows} · {activeTile.width}×{activeTile.height}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] text-[#98a0ad]">
                  <label className="flex items-center gap-2">
                    <span className="shrink-0 tabular-nums w-20">Elevation {elevation}</span>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      value={elevation}
                      onChange={(e) => setElevation(Number(e.target.value))}
                      className="w-full accent-[#a3e635]"
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    <span className="shrink-0 tabular-nums w-20">Spacing {tileSpacing}</span>
                    <input
                      type="range"
                      min={-8}
                      max={16}
                      value={tileSpacing}
                      onChange={(e) => setTileSpacing(Number(e.target.value))}
                      className="w-full accent-[#a3e635]"
                    />
                  </label>
                </div>

                {isoError && <p className="text-xs text-rose-400">{isoError}</p>}
              </form>

              {/* Interactive Zoom / Pan Canvas */}
              <div
                ref={isoWrapRef}
                onPointerDown={(e) => {
                  (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                  isoDragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
                }}
                onPointerMove={(e) => {
                  if (!isoDragRef.current) return;
                  setPan({
                    x: isoDragRef.current.px + (e.clientX - isoDragRef.current.x),
                    y: isoDragRef.current.py + (e.clientY - isoDragRef.current.y),
                  });
                }}
                onPointerUp={() => {
                  isoDragRef.current = null;
                }}
                onWheel={(e) => {
                  const factor = e.deltaY < 0 ? 1.15 : 0.87;
                  setZoom((z) => Math.max(0.5, Math.min(16, z * factor)));
                }}
                className="relative h-[320px] sm:h-[380px] rounded-xl overflow-hidden border border-white/10 touch-none-canvas cursor-grab active:cursor-grabbing"
              >
                <canvas ref={isoCanvasRef} className="w-full h-full block pixelated" />

                <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setZoom((z) => Math.max(0.5, z * 0.8))}
                    className="w-9 h-9 rounded-lg bg-[#15171c]/90 border border-white/15 flex items-center justify-center text-white"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setZoom((z) => Math.min(16, z * 1.25))}
                    className="w-9 h-9 rounded-lg bg-[#15171c]/90 border border-white/15 flex items-center justify-center text-white"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      setZoom(2);
                      setPan({ x: 0, y: 0 });
                    }}
                    className="w-9 h-9 rounded-lg bg-[#15171c]/90 border border-white/15 flex items-center justify-center text-white"
                    aria-label="Reset view"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>
          )}

          {tab === 'project' && (
            <div className="flex flex-col gap-4">
              {/* Create New Project */}
              <form
                onSubmit={handleCreateProject}
                className="rounded-2xl bg-[#15171c] border border-white/10 p-4 flex flex-col gap-3.5"
              >
                <h2 className="text-sm font-semibold text-[#f2f4f7]">Create New Project</h2>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {PRESETS.map((p) => {
                    const active =
                      widthInput === String(p.width) &&
                      heightInput === String(p.height) &&
                      (p.iso === undefined || isoGrid === p.iso);
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setWidthInput(String(p.width));
                          setHeightInput(String(p.height));
                          if (p.iso !== undefined) setIsoGrid(p.iso);
                          setFormError('');
                        }}
                        className={`min-h-[42px] px-2 rounded-xl border text-xs font-medium tabular-nums transition ${
                          active
                            ? 'bg-[#a3e635]/15 border-[#a3e635] text-[#a3e635]'
                            : 'bg-[#0d0e11] border-white/10 text-[#e2e8f0] hover:border-white/25'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                <input
                  type="text"
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="Project Name"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                />

                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={widthInput}
                    onChange={(e) => {
                      setWidthInput(e.target.value.replace(/[^0-9]/g, ''));
                      setFormError('');
                    }}
                    placeholder="Width (px)"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white tabular-nums placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={heightInput}
                    onChange={(e) => {
                      setHeightInput(e.target.value.replace(/[^0-9]/g, ''));
                      setFormError('');
                    }}
                    placeholder="Height (px)"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white tabular-nums placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setIsoGrid((v) => !v)}
                  className="min-h-[44px] px-3 rounded-xl bg-[#0d0e11] border border-white/10 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2">
                    <Grid className="w-4 h-4 text-[#a3e635]" />
                    <span className="text-xs font-medium text-[#f2f4f7]">2:1 Isometric Grid</span>
                  </div>
                  <span
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                      isoGrid ? 'bg-[#a3e635] justify-end' : 'bg-[#2a2e39] justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-[#0d0e11]" />
                  </span>
                </button>

                {formError && <p className="text-xs text-rose-400">{formError}</p>}

                <button
                  type="submit"
                  className="w-full min-h-[46px] rounded-xl bg-[#a3e635] text-[#0d0e11] text-sm font-bold flex items-center justify-center gap-2"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>Create New Project</span>
                </button>
              </form>

              {/* Saved Projects Switcher */}
              <section className="rounded-2xl bg-[#15171c] border border-white/10 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#f2f4f7]">
                    My Work ({savedProjects.length})
                  </h2>
                  <button
                    type="button"
                    onClick={onOpenHomeWork}
                    className="text-xs font-semibold text-[#a3e635] hover:underline"
                  >
                    All Projects
                  </button>
                </div>

                <div className="flex flex-col gap-2">
                  {savedProjects.map((sp) => (
                    <div
                      key={sp.id}
                      className="rounded-xl bg-[#0d0e11] border border-white/10 p-2.5 flex items-center gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProject(sp)}
                        className="w-11 h-11 rounded-lg bg-[#15171c] border border-white/10 shrink-0 overflow-hidden flex items-center justify-center"
                      >
                        {sp.thumbnailDataUrl && (
                          <img
                            src={sp.thumbnailDataUrl}
                            alt={sp.name}
                            className="w-full h-full object-contain pixelated"
                          />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenProject(sp)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div className="text-xs font-semibold text-white truncate">{sp.name}</div>
                        <div className="text-[11px] text-[#98a0ad] tabular-nums">
                          {sp.width}×{sp.height}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedProject(sp.id)}
                        className="w-9 h-9 rounded-lg bg-[#1c1f26] text-rose-400 flex items-center justify-center shrink-0"
                        aria-label={`Delete ${sp.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
