import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Grid,
  Hand,
  ImagePlus,
  Layers,
  Maximize2,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BUILTIN_SPRITES } from '../core/starterSprites';
import {
  createProjectObject,
  DEFAULT_TOOL_ORDER,
  deleteProject,
  formatDefaultProjectName,
  getAllProjects,
  getAllUserSprites,
  saveProject,
} from '../core/storage';
import {
  analyzeResizeClip,
  bufferToDataUrl,
  computeAutoFitResizeOffset,
  resizeLayerBuffer,
} from '../core/pixelBuffer';
import { AppSettings, Project, SpriteItem, ToolId } from '../core/types';
import { getToolDef } from '../tools/toolRegistry';
import { ToolIcon } from './Icons';
import { MyWorkList } from './MyWorkList';

interface SettingsViewProps {
  settings: AppSettings;
  activeProject: Project | null;
  onUpdateSettings: (next: AppSettings) => void;
  onUpdateActiveProject: (updated: Project, opts?: { clearHistory?: boolean }) => Promise<Project>;
  onOpenProject: (project: Project) => void;
  onProjectDeleted: (id: string) => Promise<void>;
  onBack: () => void;
}

type SettingsTab = 'project' | 'workspace' | 'others';
type ProjectSection = 'none' | 'rename' | 'resize' | 'create';
type WorkspaceSection = 'none' | 'reorder' | 'prefs';
type SettingsSubPage = 'main' | 'myWork' | 'isoSetup' | 'isoFullscreen';

const CREATE_PRESETS = [16, 32, 64, 128, 256, 512] as const;
const SURFACE_PRESETS = [4, 6, 8, 12] as const;

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  activeProject,
  onUpdateSettings,
  onUpdateActiveProject,
  onOpenProject,
  onProjectDeleted,
  onBack,
}) => {
  const [tab, setTab] = useState<SettingsTab>('project');
  const [subPage, setSubPage] = useState<SettingsSubPage>('main');

  // Collapsible sections — all collapsed by default
  const [openProjectSection, setOpenProjectSection] = useState<ProjectSection>('none');
  const [openWorkspaceSection, setOpenWorkspaceSection] = useState<WorkspaceSection>('none');

  // --- PROJECT: RENAME ---
  const [activeNameInput, setActiveNameInput] = useState(activeProject?.name ?? '');
  const [renameSavedToast, setRenameSavedToast] = useState(false);

  // --- PROJECT: RESIZE ---
  const [resizeWInput, setResizeWInput] = useState(
    activeProject ? String(activeProject.width) : ''
  );
  const [resizeHInput, setResizeHInput] = useState(
    activeProject ? String(activeProject.height) : ''
  );
  const [resizeError, setResizeError] = useState('');
  const [resizeConfirm, setResizeConfirm] = useState<{
    newW: number;
    newH: number;
    willShrink: boolean;
    clippedPixels: number;
    dx: number;
    dy: number;
  } | null>(null);
  const [resizeStatus, setResizeStatus] = useState('');

  // --- PROJECT: CREATE NEW ---
  const [newProjName, setNewProjName] = useState('');
  const [newProjSize, setNewProjSize] = useState<number>(32);

  // --- MY WORK ---
  const [savedProjects, setSavedProjects] = useState<Project[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  useEffect(() => {
    setActiveNameInput(activeProject?.name ?? '');
    setResizeWInput(activeProject ? String(activeProject.width) : '');
    setResizeHInput(activeProject ? String(activeProject.height) : '');
    setResizeConfirm(null);
    setResizeError('');
    setResizeStatus('');
  }, [activeProject?.id, activeProject?.name, activeProject?.width, activeProject?.height]);

  const refreshSavedProjects = async () => {
    setLoadingProjects(true);
    try {
      const list = await getAllProjects();
      setSavedProjects(list);
    } finally {
      setLoadingProjects(false);
    }
  };

  useEffect(() => {
    if (tab === 'project' || subPage === 'myWork') {
      refreshSavedProjects();
    }
  }, [tab, subPage]);

  const handleSaveActiveProjectName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    const trimmed = activeNameInput.trim();
    const finalName = trimmed || formatDefaultProjectName();
    setActiveNameInput(finalName);
    const saved = await onUpdateActiveProject({
      ...activeProject,
      name: finalName,
    });
    setSavedProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
    setRenameSavedToast(true);
    window.setTimeout(() => setRenameSavedToast(false), 1800);
  };

  const handlePrepareResize = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    const newW = parseInt(resizeWInput, 10);
    const newH = parseInt(resizeHInput, 10);
    if (!resizeWInput || !resizeHInput || Number.isNaN(newW) || Number.isNaN(newH)) {
      setResizeError('Enter Width and Height (1–512).');
      return;
    }
    if (newW < 1 || newW > 512 || newH < 1 || newH > 512) {
      setResizeError('Size must be between 1 and 512.');
      return;
    }
    if (newW === activeProject.width && newH === activeProject.height) {
      setResizeError('Canvas is already this size.');
      return;
    }
    setResizeError('');
    setResizeStatus('');

    const { dx, dy } = computeAutoFitResizeOffset(
      activeProject.layers,
      activeProject.width,
      activeProject.height,
      newW,
      newH
    );
    const { clippedPixels } = analyzeResizeClip(
      activeProject.layers,
      activeProject.width,
      activeProject.height,
      newW,
      newH,
      dx,
      dy
    );
    setResizeConfirm({
      newW,
      newH,
      willShrink: newW < activeProject.width || newH < activeProject.height,
      clippedPixels,
      dx,
      dy,
    });
  };

  const handleConfirmResize = async () => {
    if (!activeProject || !resizeConfirm) return;
    const { newW, newH, dx, dy } = resizeConfirm;
    const oldW = activeProject.width;
    const oldH = activeProject.height;

    const resizedLayers = activeProject.layers.map((layer) => ({
      ...layer,
      data: resizeLayerBuffer(layer.data, oldW, oldH, newW, newH, dx, dy),
    }));

    const nextProj: Project = {
      ...activeProject,
      width: newW,
      height: newH,
      layers: resizedLayers,
    };

    const saved = await onUpdateActiveProject(nextProj, { clearHistory: true });
    setSavedProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
    setResizeConfirm(null);
    setResizeStatus(`Resized to ${newW}×${newH} px`);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedName = newProjName.trim() || formatDefaultProjectName();
    const created = createProjectObject({
      name: resolvedName,
      width: newProjSize,
      height: newProjSize,
      isometricGrid: settings.defaultIsoGrid,
      pixelGrid: settings.defaultPixelGrid,
      lightDirection: settings.lightDirection,
    });
    const saved = await saveProject(created);
    setSavedProjects((prev) => [saved, ...prev]);
    setNewProjName('');
    setOpenProjectSection('none');
    onOpenProject(saved);
  };

  const handleRenameFromMyWork = async (proj: Project, nextName: string) => {
    if (activeProject && proj.id === activeProject.id) {
      const saved = await onUpdateActiveProject({ ...activeProject, name: nextName });
      setSavedProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
    } else {
      const saved = await saveProject({ ...proj, name: nextName });
      setSavedProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
    }
  };

  const handleDeleteFromMyWork = async (id: string) => {
    await deleteProject(id);
    setSavedProjects((prev) => prev.filter((p) => p.id !== id));
    await onProjectDeleted(id);
  };

  // --- WORKSPACE: REORDER TOOL BAR ---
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

  // --- OTHERS: ISOMETRIC PREVIEW (2-STEP FLOW) ---
  const [librarySprites, setLibrarySprites] = useState<SpriteItem[]>(BUILTIN_SPRITES);
  const [selectedIsoSprite, setSelectedIsoSprite] = useState<{
    name: string;
    width: number;
    height: number;
    data: Uint8ClampedArray;
    sourceLabel: string;
  }>(() => {
    const starter = BUILTIN_SPRITES[0];
    return {
      name: starter.name,
      width: starter.width,
      height: starter.height,
      data: starter.data,
      sourceLabel: 'Library',
    };
  });
  const [showIsoLibraryModal, setShowIsoLibraryModal] = useState(false);
  const [surfaceCols, setSurfaceCols] = useState(6);
  const [surfaceRows, setSurfaceRows] = useState(6);
  const [levelOfHeight, setLevelOfHeight] = useState(0);
  const [tileSpacing, setTileSpacing] = useState(0);

  const [zoom, setZoom] = useState(2);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const isoDragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const isoPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const isoPinchRef = useRef<{
    dist: number;
    startZoom: number;
  } | null>(null);
  const isoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isoWrapRef = useRef<HTMLDivElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (subPage === 'isoSetup' || showIsoLibraryModal) {
      getAllUserSprites().then((user) => {
        setLibrarySprites([...user, ...BUILTIN_SPRITES]);
      });
    }
  }, [subPage, showIsoLibraryModal]);

  const selectedSpritePreviewUrl = useMemo(
    () =>
      bufferToDataUrl(
        selectedIsoSprite.data,
        selectedIsoSprite.width,
        selectedIsoSprite.height,
        1
      ),
    [selectedIsoSprite.data, selectedIsoSprite.height, selectedIsoSprite.width]
  );

  const handleUploadFromGallery = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const maxDim = 256;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        setSelectedIsoSprite({
          name: file.name.replace(/\.[^.]+$/, '') || 'Gallery Sprite',
          width: w,
          height: h,
          data: new Uint8ClampedArray(imgData.data),
          sourceLabel: 'Gallery',
        });
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
    e.target.value = '';
  };

  useEffect(() => {
    if (subPage !== 'isoFullscreen') return;
    const canvas = isoCanvasRef.current;
    const wrap = isoWrapRef.current;
    if (!canvas || !wrap) return;

    const renderPreview = () => {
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
      off.width = selectedIsoSprite.width;
      off.height = selectedIsoSprite.height;
      const oCtx = off.getContext('2d');
      if (!oCtx) {
        ctx.restore();
        return;
      }
      oCtx.putImageData(
        new ImageData(
          new Uint8ClampedArray(selectedIsoSprite.data),
          selectedIsoSprite.width,
          selectedIsoSprite.height
        ),
        0,
        0
      );

      const cols = Math.max(1, Math.min(40, surfaceCols));
      const rows = Math.max(1, Math.min(40, surfaceRows));
      const stepX = Math.max(2, selectedIsoSprite.width / 2 + tileSpacing);
      const stepY = Math.max(1, selectedIsoSprite.width / 4 + tileSpacing * 0.5);
      const tierStepY = Math.max(2, Math.round(selectedIsoSprite.height * 0.35));

      ctx.imageSmoothingEnabled = false;
      ctx.translate(cw / 2 + pan.x, ch * 0.3 + pan.y);
      ctx.scale(zoom, zoom);

      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          const isoX = (gx - gy) * stepX - selectedIsoSprite.width / 2;
          const isoY = (gx + gy) * stepY - (rows * stepY) / 2;

          const maxTier =
            levelOfHeight === 0
              ? 0
              : Math.max(
                  0,
                  Math.round(
                    levelOfHeight *
                      (0.5 +
                        0.5 *
                          Math.sin((gx / Math.max(1, cols - 1)) * Math.PI) *
                          Math.sin((gy / Math.max(1, rows - 1)) * Math.PI))
                  )
                );

          for (let tier = 0; tier <= maxTier; tier++) {
            ctx.drawImage(off, isoX, isoY - tier * tierStepY);
          }
        }
      }

      ctx.restore();
    };

    renderPreview();
    const ro = new ResizeObserver(renderPreview);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [
    levelOfHeight,
    pan,
    selectedIsoSprite,
    subPage,
    surfaceCols,
    surfaceRows,
    tileSpacing,
    zoom,
  ]);

  // --- DEDICATED SUB-PAGE: FULL-SCREEN ISOMETRIC PREVIEW ---
  if (subPage === 'isoFullscreen') {
    return (
      <div className="fixed inset-0 z-50 bg-[#0d0e11] text-[#f2f4f7] flex flex-col overflow-hidden">
        <header className="shrink-0 bg-[#0d0e11]/95 border-b border-white/10">
          <div className="px-3 h-14 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSubPage('isoSetup')}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#cbd5e1] hover:text-white"
              aria-label="Back to setup"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1 text-center">
              <div className="text-sm font-semibold truncate">{selectedIsoSprite.name}</div>
              <div className="text-[11px] font-mono tabular-nums text-[#98a0ad]">
                {surfaceCols}×{surfaceRows} surface · Height {levelOfHeight}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setZoom(2);
                setPan({ x: 0, y: 0 });
              }}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#15171c] border border-white/10 text-[#cbd5e1] hover:text-white"
              aria-label="Reset view"
              title="Reset view"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </header>

        <div
          ref={isoWrapRef}
          onPointerDown={(e) => {
            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
            isoPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (isoPointersRef.current.size === 2) {
              const pts = Array.from(isoPointersRef.current.values());
              isoDragRef.current = null;
              isoPinchRef.current = {
                dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1,
                startZoom: zoom,
              };
            } else if (isoPointersRef.current.size === 1) {
              isoDragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
            }
          }}
          onPointerMove={(e) => {
            if (isoPointersRef.current.has(e.pointerId)) {
              isoPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }
            if (isoPointersRef.current.size === 2 && isoPinchRef.current) {
              const pts = Array.from(isoPointersRef.current.values());
              const nextDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
              const factor = nextDist / isoPinchRef.current.dist;
              setZoom(Math.max(0.5, Math.min(16, isoPinchRef.current.startZoom * factor)));
              return;
            }
            if (!isoDragRef.current) return;
            setPan({
              x: isoDragRef.current.px + (e.clientX - isoDragRef.current.x),
              y: isoDragRef.current.py + (e.clientY - isoDragRef.current.y),
            });
          }}
          onPointerUp={(e) => {
            isoPointersRef.current.delete(e.pointerId);
            if (isoPointersRef.current.size < 2) isoPinchRef.current = null;
            if (isoPointersRef.current.size === 0) isoDragRef.current = null;
          }}
          onPointerCancel={(e) => {
            isoPointersRef.current.delete(e.pointerId);
            isoPinchRef.current = null;
            isoDragRef.current = null;
          }}
          onWheel={(e) => {
            const factor = e.deltaY < 0 ? 1.15 : 0.87;
            setZoom((z) => Math.max(0.5, Math.min(16, z * factor)));
          }}
          className="relative flex-1 min-h-0 w-full touch-none-canvas cursor-grab active:cursor-grabbing"
        >
          <canvas ref={isoCanvasRef} className="w-full h-full block pixelated" />

          <div className="absolute bottom-5 right-4 flex items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setZoom((z) => Math.max(0.5, z * 0.8))}
              className="w-11 h-11 rounded-xl bg-[#15171c]/90 backdrop-blur-md border border-white/15 flex items-center justify-center text-white shadow-lg"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setZoom((z) => Math.min(16, z * 1.25))}
              className="w-11 h-11 rounded-xl bg-[#15171c]/90 backdrop-blur-md border border-white/15 flex items-center justify-center text-white shadow-lg"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- DEDICATED SUB-PAGE: ISOMETRIC PREVIEW SETUP ---
  if (subPage === 'isoSetup') {
    return (
      <div className="h-full w-full bg-[#0d0e11] text-[#f2f4f7] flex flex-col overflow-hidden">
        <header className="shrink-0 bg-[#0d0e11]/95 border-b border-white/10">
          <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSubPage('main')}
              className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-[#cbd5e1] hover:text-white"
              aria-label="Back to Settings"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold">Isometric Preview</h1>
            <div className="w-[44px]" />
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-4 py-4 pb-10 flex flex-col gap-4">
            {/* Step 1: Sprite Source Choices */}
            <section className="rounded-2xl bg-[#15171c] border border-white/10 p-4 flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#f2f4f7]">Sprite Source</h2>
                <span className="text-[11px] font-mono tabular-nums text-[#98a0ad]">
                  {selectedIsoSprite.width}×{selectedIsoSprite.height} px
                </span>
              </div>

              <div className="flex items-center gap-3 rounded-xl bg-[#0d0e11] border border-white/10 p-3">
                <div
                  className="w-14 h-14 rounded-lg border border-white/10 shrink-0 flex items-center justify-center p-1 overflow-hidden"
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, #1b1e25 25%, transparent 25%), linear-gradient(-45deg, #1b1e25 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b1e25 75%), linear-gradient(-45deg, transparent 75%, #1b1e25 75%)',
                    backgroundSize: '12px 12px',
                    backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0',
                  }}
                >
                  {selectedSpritePreviewUrl && (
                    <img
                      src={selectedSpritePreviewUrl}
                      alt={selectedIsoSprite.name}
                      className="max-w-full max-h-full object-contain pixelated"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white truncate">
                    {selectedIsoSprite.name}
                  </div>
                  <div className="text-xs text-[#98a0ad] mt-0.5">
                    {selectedIsoSprite.sourceLabel} · {selectedIsoSprite.width}×
                    {selectedIsoSprite.height}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowIsoLibraryModal(true)}
                  className="min-h-[46px] px-3.5 rounded-xl bg-[#1c1f26] border border-white/15 hover:border-[#a3e635]/60 text-xs font-semibold text-[#f2f4f7] flex items-center justify-center gap-2 transition"
                >
                  <ImagePlus className="w-4 h-4 text-[#a3e635]" />
                  <span>Select from Library</span>
                </button>

                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadFromGallery}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[46px] px-3.5 rounded-xl bg-[#1c1f26] border border-white/15 hover:border-[#a3e635]/60 text-xs font-semibold text-[#f2f4f7] flex items-center justify-center gap-2 transition"
                >
                  <Upload className="w-4 h-4 text-[#38bdf8]" />
                  <span>Upload from Gallery</span>
                </button>
              </div>
            </section>

            {/* Surface & Level of Height */}
            <section className="rounded-2xl bg-[#15171c] border border-white/10 p-4 flex flex-col gap-4">
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#f2f4f7]">Surface</span>
                  <span className="text-xs font-mono tabular-nums text-[#a3e635]">
                    {surfaceCols}×{surfaceRows} tiles
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {SURFACE_PRESETS.map((n) => {
                    const active = surfaceCols === n && surfaceRows === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => {
                          setSurfaceCols(n);
                          setSurfaceRows(n);
                        }}
                        className={`min-h-[40px] rounded-xl border text-xs font-semibold tabular-nums transition ${
                          active
                            ? 'bg-[#a3e635]/15 border-[#a3e635] text-[#a3e635]'
                            : 'bg-[#0d0e11] border-white/10 text-[#cbd5e1]'
                        }`}
                      >
                        {n}×{n}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#98a0ad]">Columns (1–40)</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={String(surfaceCols)}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9]/g, '');
                        const n = parseInt(raw || '1', 10);
                        setSurfaceCols(Math.max(1, Math.min(40, n)));
                      }}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-[#a3e635]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#98a0ad]">Rows (1–40)</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={String(surfaceRows)}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9]/g, '');
                        const n = parseInt(raw || '1', 10);
                        setSurfaceRows(Math.max(1, Math.min(40, n)));
                      }}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-[#a3e635]"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#cbd5e1] font-medium">Tile Spacing</span>
                    <span className="font-mono tabular-nums text-[#98a0ad]">{tileSpacing} px</span>
                  </div>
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

              <div className="pt-3 border-t border-white/10 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#f2f4f7]">Level of Height</span>
                  <span className="text-xs font-mono tabular-nums text-[#a3e635]">
                    {levelOfHeight}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={8}
                  value={levelOfHeight}
                  onChange={(e) => setLevelOfHeight(Number(e.target.value))}
                  className="w-full accent-[#a3e635]"
                />
                <div className="flex justify-between text-[10px] text-[#6f7785] font-mono">
                  <span>Flat (0)</span>
                  <span>Mid (4)</span>
                  <span>Peak (8)</span>
                </div>
              </div>
            </section>

            {/* Primary Preview CTA */}
            <button
              type="button"
              onClick={() => {
                setZoom(2);
                setPan({ x: 0, y: 0 });
                setSubPage('isoFullscreen');
              }}
              className="w-full min-h-[50px] rounded-2xl bg-[#a3e635] text-[#0d0e11] text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#bef264] active:scale-[0.99] transition"
            >
              <Layers className="w-4 h-4" />
              <span>Preview</span>
            </button>
          </div>
        </main>

        {/* Sprite Library Selector Modal */}
        {showIsoLibraryModal && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4">
            <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#15171c] border border-white/10 p-4 pb-6 sm:p-5 flex flex-col gap-3.5 max-h-[85vh] shadow-2xl">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#f2f4f7]">Select from Library</h2>
                <button
                  type="button"
                  onClick={() => setShowIsoLibraryModal(false)}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#1c1f26] text-[#cbd5e1] hover:text-white"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-[200px] overflow-y-auto grid grid-cols-3 sm:grid-cols-4 gap-2.5 pr-1">
                {librarySprites.map((sp) => {
                  const url = bufferToDataUrl(sp.data, sp.width, sp.height, 1);
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => {
                        setSelectedIsoSprite({
                          name: sp.name,
                          width: sp.width,
                          height: sp.height,
                          data: sp.data,
                          sourceLabel: sp.builtIn ? 'Starter Library' : 'Saved Sprite',
                        });
                        setShowIsoLibraryModal(false);
                      }}
                      className="p-2 rounded-xl border border-white/10 bg-[#0d0e11] hover:border-[#a3e635] flex flex-col items-center gap-1.5 transition"
                    >
                      <div
                        className="w-14 h-14 rounded-lg flex items-center justify-center p-1 overflow-hidden"
                        style={{
                          backgroundImage:
                            'linear-gradient(45deg, #1b1e25 25%, transparent 25%), linear-gradient(-45deg, #1b1e25 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b1e25 75%), linear-gradient(-45deg, transparent 75%, #1b1e25 75%)',
                          backgroundSize: '10px 10px',
                          backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0',
                        }}
                      >
                        <img
                          src={url}
                          alt={sp.name}
                          className="max-w-full max-h-full object-contain pixelated"
                        />
                      </div>
                      <span className="text-[11px] font-medium text-[#e2e8f0] truncate w-full text-center">
                        {sp.name}
                      </span>
                      <span className="text-[10px] text-[#6f7785] tabular-nums">
                        {sp.width}×{sp.height}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- DEDICATED SUB-PAGE: MY WORK ---
  if (subPage === 'myWork') {
    return (
      <div className="h-full w-full bg-[#0d0e11] text-[#f2f4f7] flex flex-col overflow-hidden">
        <header className="shrink-0 bg-[#0d0e11]/95 border-b border-white/10">
          <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSubPage('main')}
              className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-[#cbd5e1] hover:text-white"
              aria-label="Back to Settings"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold">My Work ({savedProjects.length})</h1>
            <div className="w-[44px]" />
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-4 py-4 pb-10">
            <MyWorkList
              projects={savedProjects}
              activeProjectId={activeProject?.id}
              loading={loadingProjects}
              onOpenProject={onOpenProject}
              onRenameProject={handleRenameFromMyWork}
              onDeleteProject={handleDeleteFromMyWork}
              emptyAction={{
                label: 'Create New Project',
                onClick: () => {
                  setSubPage('main');
                  setTab('project');
                  setOpenProjectSection('create');
                },
              }}
            />
          </div>
        </main>
      </div>
    );
  }

  // --- MAIN SETTINGS PAGE (`Project` | `Workspace` | `Others`) ---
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

        {/* 3-Tab Switcher: Project | Workspace | Others */}
        <div className="max-w-3xl mx-auto px-4 pb-3">
          <div className="grid grid-cols-3 p-1 rounded-xl bg-[#15171c] border border-white/10 gap-1">
            {[
              { id: 'project' as const, label: 'Project', Icon: FolderOpen },
              { id: 'workspace' as const, label: 'Workspace', Icon: Wrench },
              { id: 'others' as const, label: 'Others', Icon: Sparkles },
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
        <div className="max-w-3xl mx-auto px-4 py-4 pb-10 flex flex-col gap-3">
          {/* TAB 1: PROJECT (All sections collapsed until tapped) */}
          {tab === 'project' && (
            <>
              {activeProject && (
                <>
                  {/* Rename Project (Collapsed until tapped) */}
                  <div className="rounded-2xl bg-[#15171c] border border-white/10 overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenProjectSection((cur) => (cur === 'rename' ? 'none' : 'rename'))
                      }
                      className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#1c1f26] border border-white/10 flex items-center justify-center shrink-0">
                          <Pencil className="w-4 h-4 text-[#a3e635]" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#f2f4f7]">Rename Project</div>
                          <div className="text-xs text-[#98a0ad] truncate">
                            {activeProject.name}
                          </div>
                        </div>
                      </div>
                      {openProjectSection === 'rename' ? (
                        <ChevronDown className="w-4 h-4 text-[#98a0ad] shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[#98a0ad] shrink-0" />
                      )}
                    </button>

                    {openProjectSection === 'rename' && (
                      <form
                        onSubmit={handleSaveActiveProjectName}
                        className="px-4 pb-4 pt-2 border-t border-white/10 flex flex-col gap-2.5"
                      >
                        <input
                          type="text"
                          value={activeNameInput}
                          onChange={(e) => setActiveNameInput(e.target.value)}
                          placeholder="Project Name"
                          autoFocus
                          className="w-full min-h-[42px] px-3 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                        />
                        <div className="flex items-center justify-between gap-2">
                          {renameSavedToast ? (
                            <span className="text-xs font-medium text-[#a3e635] flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" />
                              <span>Saved</span>
                            </span>
                          ) : (
                            <span className="text-[11px] text-[#6f7785]">
                              Updates current project
                            </span>
                          )}
                          <button
                            type="submit"
                            className="min-h-[38px] px-4 rounded-xl bg-[#a3e635] text-[#0d0e11] text-xs font-bold"
                          >
                            Save Name
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  {/* Resize Canvas (Collapsed until tapped, Auto-Fit, No Manual Anchor Grid) */}
                  <div className="rounded-2xl bg-[#15171c] border border-white/10 overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenProjectSection((cur) => (cur === 'resize' ? 'none' : 'resize'))
                      }
                      className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#1c1f26] border border-white/10 flex items-center justify-center shrink-0">
                          <Maximize2 className="w-4 h-4 text-[#a3e635]" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#f2f4f7]">Resize Canvas</div>
                          <div className="text-xs text-[#98a0ad] tabular-nums">
                            {activeProject.width}×{activeProject.height} px ·{' '}
                            {activeProject.layers.length}{' '}
                            {activeProject.layers.length === 1 ? 'layer' : 'layers'}
                          </div>
                        </div>
                      </div>
                      {openProjectSection === 'resize' ? (
                        <ChevronDown className="w-4 h-4 text-[#98a0ad] shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[#98a0ad] shrink-0" />
                      )}
                    </button>

                    {openProjectSection === 'resize' && (
                      <form
                        onSubmit={handlePrepareResize}
                        className="px-4 pb-4 pt-3 border-t border-white/10 flex flex-col gap-3"
                      >
                        <div className="grid grid-cols-2 gap-3">
                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] text-[#98a0ad]">Width (px)</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={resizeWInput}
                              onChange={(e) => {
                                setResizeWInput(e.target.value.replace(/[^0-9]/g, ''));
                                setResizeError('');
                                setResizeConfirm(null);
                                setResizeStatus('');
                              }}
                              placeholder="Width"
                              className="w-full min-h-[40px] px-3 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white tabular-nums placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                            />
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] text-[#98a0ad]">Height (px)</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={resizeHInput}
                              onChange={(e) => {
                                setResizeHInput(e.target.value.replace(/[^0-9]/g, ''));
                                setResizeError('');
                                setResizeConfirm(null);
                                setResizeStatus('');
                              }}
                              placeholder="Height"
                              className="w-full min-h-[40px] px-3 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white tabular-nums placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                            />
                          </label>
                        </div>

                        <p className="text-[11px] text-[#98a0ad]">
                          Existing artwork shifts automatically to stay aligned across all layers.
                        </p>

                        {resizeError && <p className="text-xs text-rose-400">{resizeError}</p>}
                        {resizeStatus && <p className="text-xs text-[#a3e635]">{resizeStatus}</p>}

                        {!resizeConfirm ? (
                          <button
                            type="submit"
                            className="w-full min-h-[42px] rounded-xl bg-[#a3e635] text-[#0d0e11] text-xs font-bold flex items-center justify-center gap-2"
                          >
                            <span>Apply Size</span>
                          </button>
                        ) : (
                          <div className="rounded-xl bg-amber-500/10 border border-amber-400/40 p-3 flex flex-col gap-2.5">
                            <div className="flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                              <div className="flex flex-col gap-0.5 text-xs">
                                <span className="font-semibold text-amber-200">
                                  Resize {activeProject.width}×{activeProject.height} →{' '}
                                  {resizeConfirm.newW}×{resizeConfirm.newH}
                                </span>
                                {resizeConfirm.clippedPixels > 0 ? (
                                  <span className="text-rose-300">
                                    Clips {resizeConfirm.clippedPixels} outer pixel
                                    {resizeConfirm.clippedPixels === 1 ? '' : 's'}.
                                  </span>
                                ) : resizeConfirm.willShrink ? (
                                  <span className="text-[#cbd5e1]">
                                    Trims empty space around artwork.
                                  </span>
                                ) : null}
                                <span className="text-[#cbd5e1]">
                                  Cannot be undone with Undo/Redo.
                                </span>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setResizeConfirm(null)}
                                className="h-9 rounded-lg bg-[#1c1f26] border border-white/10 text-xs font-semibold text-[#cbd5e1]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={handleConfirmResize}
                                className={`h-9 rounded-lg text-xs font-bold ${
                                  resizeConfirm.clippedPixels > 0
                                    ? 'bg-rose-500 text-white'
                                    : 'bg-[#a3e635] text-[#0d0e11]'
                                }`}
                              >
                                Confirm
                              </button>
                            </div>
                          </div>
                        )}
                      </form>
                    )}
                  </div>
                </>
              )}

              {/* Create New Project (Collapsed until tapped; ONLY Project Name + 6 square presets) */}
              <div className="rounded-2xl bg-[#15171c] border border-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setOpenProjectSection((cur) => (cur === 'create' ? 'none' : 'create'))
                  }
                  className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#1c1f26] border border-white/10 flex items-center justify-center shrink-0">
                      <Plus className="w-4 h-4 text-[#a3e635]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#f2f4f7]">Create New</div>
                      <div className="text-xs text-[#98a0ad]">Start a fresh canvas</div>
                    </div>
                  </div>
                  {openProjectSection === 'create' ? (
                    <ChevronDown className="w-4 h-4 text-[#98a0ad] shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#98a0ad] shrink-0" />
                  )}
                </button>

                {openProjectSection === 'create' && (
                  <form
                    onSubmit={handleCreateProject}
                    className="px-4 pb-4 pt-3 border-t border-white/10 flex flex-col gap-3"
                  >
                    <input
                      type="text"
                      value={newProjName}
                      onChange={(e) => setNewProjName(e.target.value)}
                      placeholder={`Project Name (blank = ${formatDefaultProjectName()})`}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                    />

                    <div className="grid grid-cols-3 gap-2">
                      {CREATE_PRESETS.map((sz) => {
                        const active = newProjSize === sz;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setNewProjSize(sz)}
                            className={`min-h-[42px] px-2 rounded-xl border text-xs font-semibold tabular-nums transition ${
                              active
                                ? 'bg-[#a3e635]/15 border-[#a3e635] text-[#a3e635]'
                                : 'bg-[#0d0e11] border-white/10 text-[#e2e8f0] hover:border-white/25'
                            }`}
                          >
                            {sz}×{sz}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="submit"
                      className="w-full min-h-[44px] rounded-xl bg-[#a3e635] text-[#0d0e11] text-sm font-bold flex items-center justify-center gap-2"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      <span>Create Project</span>
                    </button>
                  </form>
                )}
              </div>

              {/* My Work (Opens dedicated My Work sub-page) */}
              <button
                type="button"
                onClick={() => setSubPage('myWork')}
                className="w-full min-h-[56px] px-4 py-3 rounded-2xl bg-[#15171c] border border-white/10 flex items-center justify-between gap-3 text-left hover:border-white/20 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#1c1f26] border border-white/10 flex items-center justify-center shrink-0">
                    <FolderOpen className="w-4 h-4 text-[#a3e635]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#f2f4f7]">My Work</div>
                    <div className="text-xs text-[#98a0ad]">
                      {savedProjects.length} saved{' '}
                      {savedProjects.length === 1 ? 'project' : 'projects'}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#98a0ad] shrink-0" />
              </button>
            </>
          )}

          {/* TAB 2: WORKSPACE (Starts with Reorder Tool Bar, collapsed until tapped) */}
          {tab === 'workspace' && (
            <>
              <div className="rounded-2xl bg-[#15171c] border border-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setOpenWorkspaceSection((cur) => (cur === 'reorder' ? 'none' : 'reorder'))
                  }
                  className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#1c1f26] border border-white/10 flex items-center justify-center shrink-0">
                      <SlidersHorizontal className="w-4 h-4 text-[#a3e635]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#f2f4f7]">Reorder Tool Bar</div>
                      <div className="text-xs text-[#98a0ad]">
                        Customize the bottom dock layout
                      </div>
                    </div>
                  </div>
                  {openWorkspaceSection === 'reorder' ? (
                    <ChevronDown className="w-4 h-4 text-[#98a0ad] shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#98a0ad] shrink-0" />
                  )}
                </button>

                {openWorkspaceSection === 'reorder' && (
                  <div className="px-4 pb-4 pt-3 border-t border-white/10 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-xs text-[#98a0ad]">
                        {holdMoveEngaged
                          ? 'Hold and drag any tool into a new slot'
                          : 'Tap two tools to swap or engage Hold / Swipe'}
                      </p>
                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => {
                            setHoldMoveEngaged((v) => !v);
                            setSelectedSlot(null);
                          }}
                          className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition ${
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
                          className="min-h-[36px] px-2.5 rounded-xl bg-[#1c1f26] border border-white/10 text-xs font-medium text-[#cbd5e1] hover:text-white flex items-center gap-1"
                          title="Reset tool order"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset</span>
                        </button>
                      </div>
                    </div>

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
                  </div>
                )}
              </div>

              {/* Editor Preferences (Collapsed until tapped) */}
              <div className="rounded-2xl bg-[#15171c] border border-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setOpenWorkspaceSection((cur) => (cur === 'prefs' ? 'none' : 'prefs'))
                  }
                  className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#1c1f26] border border-white/10 flex items-center justify-center shrink-0">
                      <Grid className="w-4 h-4 text-[#a3e635]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#f2f4f7]">
                        Canvas Preferences
                      </div>
                      <div className="text-xs text-[#98a0ad]">
                        Grid defaults, pixel-perfect, shading
                      </div>
                    </div>
                  </div>
                  {openWorkspaceSection === 'prefs' ? (
                    <ChevronDown className="w-4 h-4 text-[#98a0ad] shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#98a0ad] shrink-0" />
                  )}
                </button>

                {openWorkspaceSection === 'prefs' && (
                  <div className="px-4 pb-4 pt-3 border-t border-white/10 flex flex-col gap-2">
                    {[
                      {
                        label: 'Default Pixel Grid',
                        desc: 'Show pixel grid lines on new projects',
                        checked: settings.defaultPixelGrid,
                        onToggle: () =>
                          onUpdateSettings({
                            ...settings,
                            defaultPixelGrid: !settings.defaultPixelGrid,
                          }),
                      },
                      {
                        label: 'Default Isometric Grid',
                        desc: 'Enable 2:1 isometric guides on new projects',
                        checked: settings.defaultIsoGrid,
                        onToggle: () =>
                          onUpdateSettings({
                            ...settings,
                            defaultIsoGrid: !settings.defaultIsoGrid,
                          }),
                      },
                      {
                        label: 'Pixel-Perfect 1px Pencil',
                        desc: 'Clean L-corners during 1px freehand strokes',
                        checked: settings.pixelPerfect,
                        onToggle: () =>
                          onUpdateSettings({
                            ...settings,
                            pixelPerfect: !settings.pixelPerfect,
                          }),
                      },
                      {
                        label: 'Auto-Shade Isometric Shapes',
                        desc: 'Shade top, left, and right faces automatically',
                        checked: settings.autoShade,
                        onToggle: () =>
                          onUpdateSettings({
                            ...settings,
                            autoShade: !settings.autoShade,
                          }),
                      },
                    ].map((pref) => (
                      <button
                        key={pref.label}
                        type="button"
                        onClick={pref.onToggle}
                        className="w-full min-h-[48px] px-3 py-2 rounded-xl bg-[#0d0e11] border border-white/10 flex items-center justify-between gap-3 text-left"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#f2f4f7]">{pref.label}</div>
                          <div className="text-[11px] text-[#98a0ad]">{pref.desc}</div>
                        </div>
                        <span
                          className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                            pref.checked
                              ? 'bg-[#a3e635] justify-end'
                              : 'bg-[#2a2e39] justify-start'
                          }`}
                        >
                          <span className="w-5 h-5 rounded-full bg-[#0d0e11]" />
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* TAB 3: OTHERS (Isometric Preview action item -> 2-step dedicated flow) */}
          {tab === 'others' && (
            <button
              type="button"
              onClick={() => setSubPage('isoSetup')}
              className="w-full min-h-[56px] px-4 py-3 rounded-2xl bg-[#15171c] border border-white/10 flex items-center justify-between gap-3 text-left hover:border-white/20 transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#1c1f26] border border-white/10 flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4 text-[#a3e635]" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#f2f4f7]">Isometric Preview</div>
                  <div className="text-xs text-[#98a0ad]">
                    Preview sprites across an elevated isometric surface
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#98a0ad] shrink-0" />
            </button>
          )}
        </div>
      </main>
    </div>
  );
};
