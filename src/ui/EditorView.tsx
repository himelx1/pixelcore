import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BoxSelect,
  Clipboard,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Maximize2,
  Pipette,
  Plus,
  Redo2,
  Scan,
  Settings,
  Trash2,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import { HistoryManager } from '../core/history';
import {
  getIsometricFaceColors,
  getShadowOffset,
  hexToRgba,
  rgbaToHex,
} from '../core/isometric';
import {
  blendPixelOver,
  blitBuffer,
  clearRegion,
  cloneBuffer,
  compositeLayers,
  computeProjectedShadowStamps,
  createBuffer,
  cropBuffer,
  extractBufferColors,
  flipHorizontal,
  flipVertical,
  getPixel,
  outlineSelectionBuffer,
  rotate90CCW,
  rotate90CW,
  setPixel,
  swapBufferColors,
} from '../core/pixelBuffer';
import {
  computeOverlayShapePixels,
  computeTwoPointLine,
  getCubeTopHeight,
  getDefaultOverlaySize,
  getShapeOverlayBounds,
} from '../core/shapeAlgorithms';
import {
  saveEditorSession,
  saveProject,
  saveUserSprite,
} from '../core/storage';
import {
  AppSettings,
  CardinalDir,
  CubeEdgeStyle,
  EditorSessionState,
  FloatingBuffer,
  Layer,
  LightDirection,
  Project,
  SelectionState,
  SelectToolMode,
  ShapeCategory,
  ShapeKind,
  ShapeOverlayState,
  SpriteItem,
  ToolId,
  TwoPointLineState,
  ViewportTransform,
} from '../core/types';
import { getToolDef, TOOL_REGISTRY } from '../tools/toolRegistry';
import { CanvasStage } from './CanvasStage';
import { ColorPickerModal } from './ColorPickerModal';
import { ColorSwapModal } from './ColorSwapModal';
import { ExportModal } from './ExportModal';
import { ShapeIcon, ToolIcon } from './Icons';
import { LayersDrawer } from './LayersDrawer';
import { SelectionActionBar, SelectionShadowConfig } from './SelectionActionBar';
import { SpriteLibraryModal } from './SpriteLibraryModal';
import { TopPaletteBar } from './TopPaletteBar';

interface EditorViewProps {
  project: Project;
  initialSession?: EditorSessionState | null;
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onProjectSaved: (updated: Project) => void;
  onOpenSettings: () => void;
}

const SHAPES_2D: { id: ShapeKind; label: string }[] = [
  { id: 'line', label: 'Line' },
  { id: 'box', label: 'Box' },
  { id: 'round', label: 'Round' },
  { id: 'triangle', label: 'Triangle' },
];

const SHAPES_ISO: { id: ShapeKind; label: string }[] = [
  { id: 'isoLine', label: 'Iso Line' },
  { id: 'isoTile', label: 'Iso Tile' },
  { id: 'isoCube', label: 'Iso Cube' },
  { id: 'isoStairs', label: 'Iso Stairs' },
  { id: 'isoRamp', label: 'Iso Ramp' },
  { id: 'isoCylinder', label: 'Iso Cylinder' },
  { id: 'isoDome', label: 'Iso Dome' },
];

const TRI_DIRS: CardinalDir[] = ['up', 'right', 'down', 'left'];
const CUBE_EDGES: { id: CubeEdgeStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'inner', label: 'Inner' },
  { id: 'full', label: 'Full' },
];

export const EditorView: React.FC<EditorViewProps> = ({
  project: initialProject,
  initialSession,
  settings,
  onUpdateSettings,
  onProjectSaved,
  onOpenSettings,
}) => {
  const [proj, setProj] = useState<Project>(initialProject);
  const [activeTool, setActiveTool] = useState<ToolId>(
    initialSession?.activeProjectId === initialProject.id &&
      initialSession.activeTool &&
      initialSession.activeTool in TOOL_REGISTRY
      ? initialSession.activeTool
      : 'pencil'
  );
  const [openDrawerBar, setOpenDrawerBar] = useState<'none' | 'layers' | 'grid' | 'mirror'>('none');

  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [selectionMode, setSelectionMode] = useState<'bounds' | 'pixels'>('pixels');
  const [clipboard, setClipboard] = useState<FloatingBuffer | null>(null);
  const [shadowPreviewCfg, setShadowPreviewCfg] = useState<SelectionShadowConfig | null>(null);

  // Shape Tool: 2-Step Preview Overlay, Drag/Input Mode, and 2-Point Line State
  const [shapeOverlay, setShapeOverlay] = useState<ShapeOverlayState | null>(null);
  const [shapeInputMode, setShapeInputMode] = useState(false);
  const [twoPointLine, setTwoPointLine] = useState<TwoPointLineState>({ start: null, end: null });
  const [shapeInputDrafts, setShapeInputDrafts] = useState<Record<string, string>>({});
  const [focusedShapeField, setFocusedShapeField] = useState<string | null>(null);

  const shadeSwipeStartRef = useRef<{ kind: 'mode' | 'tone'; x: number } | null>(null);

  // Mirror column input (hidden/collapsed until Mirror icon is tapped)
  const [symColInput, setSymColInput] = useState(
    settings.symmetryColumn !== null ? String(settings.symmetryColumn) : ''
  );

  const [colorModalTab, setColorModalTab] = useState<'picker' | 'bulk' | null>(null);
  const [showColorSwapModal, setShowColorSwapModal] = useState(false);
  const [showSpriteModal, setShowSpriteModal] = useState(false);
  const [showLayersModal, setShowLayersModal] = useState(false);
  const [exportModalState, setExportModalState] = useState<{
    title: string;
    filename: string;
    selectionTarget?: { width: number; height: number; buffer: Uint8ClampedArray };
  } | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [confirmEraseAll, setConfirmEraseAll] = useState(false);
  const [cursorCoords, setCursorCoords] = useState({
    x: Math.floor(initialProject.width / 2),
    y: Math.floor(initialProject.height / 2),
  });
  const [pushTriggerCount, setPushTriggerCount] = useState(0);
  const [pushHolding, setPushHolding] = useState(false);

  const historyRef = useRef(new HistoryManager());
  const [, setHistoryTick] = useState(0);
  const viewportRef = useRef<ViewportTransform | null>(
    initialSession?.activeProjectId === initialProject.id ? initialSession.viewport : null
  );

  const saveTimeoutRef = useRef<number | null>(null);
  const sessionTimeoutRef = useRef<number | null>(null);

  // Hydrate undo/redo stack if restoring session
  useEffect(() => {
    if (initialSession && initialSession.activeProjectId === initialProject.id) {
      historyRef.current.load(initialSession.undoStack ?? [], initialSession.redoStack ?? []);
      setHistoryTick((t) => t + 1);
    }
  }, [initialProject.id, initialSession]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2000);
  }, []);

  const scheduleSessionPersist = useCallback(
    (targetProj: Project, tool: ToolId) => {
      if (sessionTimeoutRef.current) window.clearTimeout(sessionTimeoutRef.current);
      sessionTimeoutRef.current = window.setTimeout(() => {
        const stacks = historyRef.current.exportStacks();
        saveEditorSession({
          id: 'active_session',
          activeProjectId: targetProj.id,
          activeLayerId: targetProj.activeLayerId,
          activeTool: tool,
          viewport: viewportRef.current,
          undoStack: stacks.undoStack,
          redoStack: stacks.redoStack,
          updatedAt: Date.now(),
        });
      }, 150);
    },
    []
  );

  // Save initial active session on mount
  useEffect(() => {
    scheduleSessionPersist(proj, activeTool);
  }, [proj, activeTool, scheduleSessionPersist]);

  const scheduleSave = useCallback(
    (nextProj: Project) => {
      if (saveTimeoutRef.current) window.clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = window.setTimeout(async () => {
        const saved = await saveProject(nextProj);
        onProjectSaved(saved);
      }, 160);
    },
    [onProjectSaved]
  );

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) window.clearTimeout(saveTimeoutRef.current);
      if (sessionTimeoutRef.current) window.clearTimeout(sessionTimeoutRef.current);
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
    setConfirmEraseAll(false);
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
    setConfirmEraseAll(false);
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

  // Lift pixels from active layer into floating buffer if not already floating
  const ensureFloatingState = useCallback((): SelectionState | null => {
    if (!selection) return null;
    if (selection.floating) return selection;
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
    const nextSel: SelectionState = { ...selection, floating: fl };
    setSelection(nextSel);
    return nextSel;
  }, [handleCommitStroke, proj.activeLayerId, proj.layers, proj.height, proj.width, selection]);

  const handleChangeSelectionMode = (mode: 'bounds' | 'pixels') => {
    if (mode === selectionMode) return;
    if (mode === 'bounds' && selection?.floating) {
      // Commit floating pixels onto layer before switching to Bounds edit mode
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
      setSelection({
        x: fl.x,
        y: fl.y,
        width: fl.width,
        height: fl.height,
        mask: fl.mask,
      });
    }
    setSelectionMode(mode);
  };

  const getSelectionBuffer = useCallback((): {
    x: number;
    y: number;
    width: number;
    height: number;
    data: Uint8ClampedArray;
    mask?: Uint8Array;
  } | null => {
    if (!selection) return null;
    if (selection.floating) {
      return {
        x: selection.floating.x,
        y: selection.floating.y,
        width: selection.floating.width,
        height: selection.floating.height,
        data: cloneBuffer(selection.floating.data),
        mask: selection.floating.mask,
      };
    }
    const activeLayer = proj.layers.find((l) => l.id === proj.activeLayerId);
    if (!activeLayer) return null;
    return {
      x: selection.x,
      y: selection.y,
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
    if (!selection) return;
    if (selectionMode === 'bounds' && !selection.floating) {
      const nx = Math.max(0, Math.min(proj.width - selection.width, selection.x + dx));
      const ny = Math.max(0, Math.min(proj.height - selection.height, selection.y + dy));
      setSelection({ ...selection, x: nx, y: ny });
      return;
    }
    const lifted = ensureFloatingState();
    if (!lifted?.floating) return;
    const fl = lifted.floating;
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
    setSelectionMode('pixels');
    const lifted = ensureFloatingState();
    if (!lifted?.floating) return;
    const fl = lifted.floating;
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
    setSelectionMode('pixels');
    const lifted = ensureFloatingState();
    if (!lifted?.floating) return;
    const fl = lifted.floating;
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
    setSelectionMode('pixels');
    const lifted = ensureFloatingState();
    if (!lifted?.floating) return;
    const fl = lifted.floating;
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
    setSelectionMode('pixels');
    const lifted = ensureFloatingState();
    if (!lifted?.floating) return;
    const fl = lifted.floating;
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
    if (!buf) return;
    setClipboard({
      x: buf.x,
      y: buf.y,
      width: buf.width,
      height: buf.height,
      data: buf.data,
      mask: buf.mask,
    });
    showToast('Copied selection — tap Paste');
  };

  const handleSelectionCut = () => {
    const buf = getSelectionBuffer();
    if (!buf || !selection) return;
    setClipboard({
      x: buf.x,
      y: buf.y,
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
    setSelectionMode('pixels');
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

  const handleSelectionErase = () => {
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
    } else {
      setSelection({
        ...selection,
        floating: {
          ...selection.floating,
          data: createBuffer(selection.floating.width, selection.floating.height),
        },
      });
    }
    setSelection(null);
  };

  const handleSelectionOutline = (thickness: 1 | 2, colorHex: string) => {
    if (!selection) return;
    const buf = getSelectionBuffer();
    if (!buf) return;

    let hasOpaque = false;
    for (let row = 0; row < buf.height && !hasOpaque; row++) {
      for (let col = 0; col < buf.width; col++) {
        if (buf.mask && buf.mask[row * buf.width + col] === 0) continue;
        if (buf.data[(row * buf.width + col) * 4 + 3] > 0) {
          hasOpaque = true;
          break;
        }
      }
    }
    if (!hasOpaque) {
      showToast('No opaque pixels in selection');
      return;
    }

    const res = outlineSelectionBuffer({
      x: buf.x,
      y: buf.y,
      width: buf.width,
      height: buf.height,
      data: buf.data,
      mask: buf.mask,
      canvasW: proj.width,
      canvasH: proj.height,
      thickness,
      outlineColor: hexToRgba(colorHex),
    });

    const activeLayer = proj.layers.find((l) => l.id === proj.activeLayerId);
    if (!activeLayer) return;

    const nextLayerData = cloneBuffer(activeLayer.data);
    blitBuffer(
      nextLayerData,
      proj.width,
      proj.height,
      res.data,
      res.width,
      res.height,
      res.x,
      res.y,
      res.mask
    );
    handleCommitStroke(nextLayerData);

    setSelectionMode('pixels');
    setSelection({
      x: res.x,
      y: res.y,
      width: res.width,
      height: res.height,
      mask: res.mask,
    });
    showToast(`Applied ${thickness}px outline`);
  };

  // Live shadow preview stamps computed whenever shadow sub-panel is active
  const shadowPreviewStamps = useMemo(() => {
    if (!shadowPreviewCfg || !selection) return null;
    const buf = getSelectionBuffer();
    if (!buf) return null;
    return computeProjectedShadowStamps({
      srcX: buf.x,
      srcY: buf.y,
      srcW: buf.width,
      srcH: buf.height,
      data: buf.data,
      mask: buf.mask,
      canvasW: proj.width,
      canvasH: proj.height,
      lightDirection: shadowPreviewCfg.lightDirection,
      distance: shadowPreviewCfg.distance,
      opacityPct: shadowPreviewCfg.opacityPct,
    });
  }, [getSelectionBuffer, proj.height, proj.width, selection, shadowPreviewCfg]);

  const handleApplySelectionShadow = (cfg: SelectionShadowConfig) => {
    if (!selection) return;
    // Lift pixels first so shadow stamps neatly underneath on the active layer
    const lifted = ensureFloatingState();
    if (!lifted?.floating) return;
    const fl = lifted.floating;
    const stamps = computeProjectedShadowStamps({
      srcX: fl.x,
      srcY: fl.y,
      srcW: fl.width,
      srcH: fl.height,
      data: fl.data,
      mask: fl.mask,
      canvasW: proj.width,
      canvasH: proj.height,
      lightDirection: cfg.lightDirection,
      distance: cfg.distance,
      opacityPct: cfg.opacityPct,
    });
    if (stamps.length === 0) return;
    const activeLayer = proj.layers.find((l) => l.id === proj.activeLayerId);
    if (!activeLayer) return;
    const next = cloneBuffer(activeLayer.data);
    for (const s of stamps) {
      blendPixelOver(next, proj.width, proj.height, s.x, s.y, s.color);
    }
    handleCommitStroke(next);
    setShadowPreviewCfg(null);
    showToast('Applied cast shadow');
  };

  const colorSwapSourceColors = useMemo(() => {
    if (!showColorSwapModal || !selection) return [];
    const buf = getSelectionBuffer();
    if (!buf) return [];
    return extractBufferColors(buf.data, buf.width, buf.height, buf.mask);
  }, [getSelectionBuffer, selection, showColorSwapModal]);

  const handleOpenColorSwap = () => {
    const buf = getSelectionBuffer();
    if (!buf) return;
    const colors = extractBufferColors(buf.data, buf.width, buf.height, buf.mask);
    if (colors.length === 0) {
      showToast('No colored pixels in selection');
      return;
    }
    setShowColorSwapModal(true);
  };

  const handleApplyColorSwap = (colorMap: Record<string, string>) => {
    if (!selection) {
      setShowColorSwapModal(false);
      return;
    }
    const activeLayer = proj.layers.find((l) => l.id === proj.activeLayerId);
    if (!activeLayer) {
      setShowColorSwapModal(false);
      return;
    }

    if (selection.floating) {
      const fl = selection.floating;
      const swapped = swapBufferColors(fl.data, fl.width, fl.height, colorMap, fl.mask);
      const nextLayerData = cloneBuffer(activeLayer.data);
      blitBuffer(
        nextLayerData,
        proj.width,
        proj.height,
        swapped.next,
        fl.width,
        fl.height,
        fl.x,
        fl.y,
        fl.mask
      );
      handleCommitStroke(nextLayerData);
      setSelection({
        x: fl.x,
        y: fl.y,
        width: fl.width,
        height: fl.height,
        mask: fl.mask,
      });
      setShowColorSwapModal(false);
      showToast(
        swapped.replacedCount > 0
          ? `Swapped ${swapped.replacedCount} px`
          : 'No matching pixels changed'
      );
      return;
    }

    const swapped = swapBufferColors(
      activeLayer.data,
      proj.width,
      proj.height,
      colorMap,
      selection.mask,
      {
        x: selection.x,
        y: selection.y,
        width: selection.width,
        height: selection.height,
      }
    );
    if (swapped.replacedCount > 0) {
      handleCommitStroke(swapped.next);
      showToast(`Swapped ${swapped.replacedCount} px`);
    }
    setShowColorSwapModal(false);
  };

  const handleSaveSelectionToFile = () => {
    const buf = getSelectionBuffer();
    if (!buf) return;
    setExportModalState({
      title: 'Export Selection',
      filename: `${proj.name}-selection`,
      selectionTarget: {
        width: buf.width,
        height: buf.height,
        buffer: buf.data,
      },
    });
  };

  const handleOpenDownload = () => {
    const selBuf = selection ? getSelectionBuffer() : null;
    setExportModalState({
      title: selBuf ? 'Export Selection or Sheet' : 'Export Project',
      filename: proj.name,
      selectionTarget: selBuf
        ? {
            width: selBuf.width,
            height: selBuf.height,
            buffer: selBuf.data,
          }
        : undefined,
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
    showToast(`Saved "${name}"`);
  };

  const handleInsertSprite = (sprite: SpriteItem) => {
    commitFloatingIfNeeded();
    const px = Math.max(0, Math.floor((proj.width - sprite.width) / 2));
    const py = Math.max(0, Math.floor((proj.height - sprite.height) / 2));
    setActiveTool('select');
    setSelectionMode('pixels');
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

  // PUSH Eyedropper at crosshair
  const handlePushSampleColor = () => {
    const comp = compositeLayers(proj.layers, proj.width, proj.height);
    const px = getPixel(comp, proj.width, proj.height, cursorCoords.x, cursorCoords.y);
    if (px.a > 0) {
      const hex = rgbaToHex(px);
      handlePickColor(hex);
      showToast(`Sampled ${hex}`);
    } else {
      showToast('Empty pixel');
    }
  };

  const stampStampsToActiveLayer = useCallback(
    (stamps: { x: number; y: number; color: ReturnType<typeof hexToRgba> }[], toastMsg: string) => {
      if (stamps.length === 0) return;
      const activeLayer = proj.layers.find((l) => l.id === proj.activeLayerId);
      if (!activeLayer) return;
      const next = cloneBuffer(activeLayer.data);
      for (const p of stamps) {
        setPixel(next, proj.width, proj.height, p.x, p.y, p.color);
        if (settings.symmetryEnabled && settings.symmetryColumn !== null) {
          const mx = settings.symmetryColumn * 2 - 1 - p.x;
          if (mx >= 0 && mx < proj.width) {
            setPixel(next, proj.width, proj.height, mx, p.y, p.color);
          }
        }
      }
      handleCommitStroke(next);
      showToast(toastMsg);
    },
    [
      handleCommitStroke,
      proj.activeLayerId,
      proj.layers,
      proj.width,
      proj.height,
      settings.symmetryColumn,
      settings.symmetryEnabled,
      showToast,
    ]
  );

  const buildCenteredOverlay = useCallback(
    (kind: ShapeKind, customSettings?: Partial<AppSettings>): ShapeOverlayState => {
      const s = { ...settings, ...(customSettings ?? {}) };
      const defSize = getDefaultOverlaySize(kind, proj.width, proj.height);
      const x = Math.max(0, Math.floor((proj.width - defSize.width) / 2));
      const y = Math.max(0, Math.floor((proj.height - defSize.height) / 2));
      const lineMode = kind === 'line' ? s.shapeLineMode2D : s.shapeLineModeIso;
      let x2 = x + defSize.width - 1;
      let y2 = y + defSize.height - 1;
      if (kind === 'line' || kind === 'isoLine') {
        if (lineMode === 'horiz') y2 = y;
        else if (lineMode === 'vert') x2 = x;
        else if (kind === 'isoLine' && lineMode === 'diag') {
          const rows = Math.max(2, Math.floor(defSize.width / s.shapeIsoStep));
          x2 = x + rows * s.shapeIsoStep;
          y2 = y + rows;
        }
      }
      return {
        kind,
        x,
        y,
        width: defSize.width,
        height: defSize.height,
        x2,
        y2,
        filled: s.shapeFilled,
        lineMode,
        isoStep: s.shapeIsoStep,
        triStyle: s.shapeTriStyle,
        triDir: s.shapeTriDir,
        cubeEdgeStyle: s.shapeCubeEdgeStyle,
        stairsSteps: s.shapeStairsSteps,
        stairsRise: s.shapeStairsRise,
        isoFacing: s.shapeIsoFacing,
        autoShade: s.autoShade,
      };
    },
    [proj.height, proj.width, settings]
  );

  const handleSpawnShapeOverlay = () => {
    setTwoPointLine({ start: null, end: null });
    setShapeInputDrafts({});
    setFocusedShapeField(null);
    setShapeOverlay(buildCenteredOverlay(settings.shapeKind));
  };

  const handleCommitShapeOverlay = () => {
    if (!shapeOverlay) return;
    const stamps = computeOverlayShapePixels(
      shapeOverlay,
      hexToRgba(proj.activeColor),
      proj.lightDirection
    );
    const bounds = getShapeOverlayBounds(shapeOverlay);
    stampStampsToActiveLayer(stamps, `Stamped ${bounds.label}`);
    setShapeOverlay(null);
    setShapeInputDrafts({});
    setFocusedShapeField(null);
  };

  const handleCommitTwoPointLine = () => {
    if (
      (settings.shapeKind !== 'line' && settings.shapeKind !== 'isoLine') ||
      !twoPointLine.start ||
      !twoPointLine.end
    ) {
      return;
    }
    const lineRes = computeTwoPointLine({
      kind: settings.shapeKind,
      start: twoPointLine.start,
      end: twoPointLine.end,
      lineMode: settings.shapeKind === 'line' ? settings.shapeLineMode2D : settings.shapeLineModeIso,
      isoStep: settings.shapeIsoStep,
      color: hexToRgba(proj.activeColor),
    });
    stampStampsToActiveLayer(lineRes.stamps, `Filled ${lineRes.label}`);
    setTwoPointLine({ start: null, end: null });
  };

  const handleSwitchShapeCategory = (cat: ShapeCategory) => {
    const is2D = SHAPES_2D.some((s) => s.id === settings.shapeKind);
    let nextKind = settings.shapeKind;
    if (cat === '2d' && !is2D) nextKind = 'box';
    else if (cat === 'iso' && is2D) nextKind = 'isoCube';
    onUpdateSettings({ ...settings, shapeCategory: cat, shapeKind: nextKind });
    setTwoPointLine({ start: null, end: null });
    if (shapeOverlay && nextKind !== shapeOverlay.kind) {
      setShapeOverlay(buildCenteredOverlay(nextKind, { shapeCategory: cat, shapeKind: nextKind }));
      setShapeInputDrafts({});
    }
  };

  const handleSelectShapeKind = (kind: ShapeKind) => {
    onUpdateSettings({ ...settings, shapeKind: kind });
    setTwoPointLine({ start: null, end: null });
    if (shapeOverlay) {
      setShapeOverlay(buildCenteredOverlay(kind, { shapeKind: kind }));
      setShapeInputDrafts({});
    }
  };

  const handleToolClick = (id: ToolId) => {
    const def = getToolDef(id);
    if (def.isAction) {
      if (id === 'color') setColorModalTab('picker');
      else if (id === 'sprite') setShowSpriteModal(true);
      else if (id === 'layers') setOpenDrawerBar((b) => (b === 'layers' ? 'none' : 'layers'));
      else if (id === 'grid') setOpenDrawerBar((b) => (b === 'grid' ? 'none' : 'grid'));
      else if (id === 'mirror') {
        setOpenDrawerBar((b) => {
          if (b === 'mirror') return 'none';
          setSymColInput(
            settings.symmetryColumn !== null ? String(settings.symmetryColumn) : ''
          );
          return 'mirror';
        });
      } else if (id === 'push') {
        setOpenDrawerBar('none');
        setShapeOverlay(null);
        setTwoPointLine({ start: null, end: null });
        onUpdateSettings({ ...settings, pushCursorMode: !settings.pushCursorMode });
      }
      return;
    }
    setOpenDrawerBar('none');
    if (id !== 'select' && selection) {
      commitFloatingIfNeeded();
    }
    if (id !== 'shape') {
      setShapeOverlay(null);
      setTwoPointLine({ start: null, end: null });
    }
    setActiveTool(id);
  };

  // Symmetry column input & immediate collapse on apply
  const handleSymmetryColChange = (raw: string) => {
    setSymColInput(raw.replace(/[^0-9]/g, ''));
  };

  const handleApplyMirror = (e?: React.FormEvent) => {
    e?.preventDefault();
    const parsed = parseInt(symColInput, 10);
    const col =
      !symColInput || Number.isNaN(parsed)
        ? Math.floor(proj.width / 2)
        : Math.max(1, Math.min(proj.width, parsed));
    setSymColInput(String(col));
    onUpdateSettings({
      ...settings,
      symmetryEnabled: true,
      symmetryColumn: col,
    });
    setOpenDrawerBar('none');
    showToast(`Mirror col ${col}`);
  };

  const handleDisableMirror = () => {
    onUpdateSettings({
      ...settings,
      symmetryEnabled: false,
    });
    setOpenDrawerBar('none');
    showToast('Mirror off');
  };

  // Split dock into 2 horizontal-scrollable rows cleanly
  const colCount = Math.max(1, Math.ceil(settings.toolOrder.length / 2));
  const dockRows: ToolId[][] = [
    settings.toolOrder.slice(0, colCount),
    settings.toolOrder.slice(colCount),
  ];

  const activeLayer = proj.layers.find((l) => l.id === proj.activeLayerId) ?? proj.layers[0];
  const fullSheetComposited = useMemo(
    () => compositeLayers(proj.layers, proj.width, proj.height),
    [proj.layers, proj.width, proj.height]
  );
  const effectiveFullSheet = useMemo(() => {
    if (!selection?.floating) return fullSheetComposited;
    const out = cloneBuffer(fullSheetComposited);
    blitBuffer(
      out,
      proj.width,
      proj.height,
      selection.floating.data,
      selection.floating.width,
      selection.floating.height,
      selection.floating.x,
      selection.floating.y,
      selection.floating.mask
    );
    return out;
  }, [fullSheetComposited, proj.height, proj.width, selection]);

  return (
    <div className="h-full w-full bg-[#0d0e11] text-[#f2f4f7] flex flex-col overflow-hidden select-none">
      {/* 1. TOP BAR: Strictly Colors & Palette Controls Only */}
      <TopPaletteBar
        palette={proj.palette}
        activeColor={proj.activeColor}
        onSelectColor={(hex) => updateProject((p) => ({ ...p, activeColor: hex }))}
        onOpenColorModal={(tab) => setColorModalTab(tab)}
      />

      {/* 2. FLEXIBLE CANVAS VIEWPORT */}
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
          gridStyle={settings.gridStyle}
          gridSpacing={settings.gridSpacing}
          gridOpacity={settings.gridOpacity}
          pushCursorMode={settings.pushCursorMode}
          lightDirection={proj.lightDirection}
          shadeMode={settings.shadeMode}
          shadeToolMode={settings.shadeToolMode}
          symmetryEnabled={settings.symmetryEnabled}
          symmetryColumn={settings.symmetryColumn}
          selection={selection}
          selectionMode={selectionMode}
          selectToolMode={settings.selectToolMode}
          magicSelectContiguous={settings.magicSelectContiguous}
          shadowPreviewStamps={shadowPreviewStamps}
          shapeOverlay={activeTool === 'shape' && !settings.pushCursorMode ? shapeOverlay : null}
          shapeInputMode={shapeInputMode}
          shapeKind={settings.shapeKind}
          shapeLineMode2D={settings.shapeLineMode2D}
          shapeLineModeIso={settings.shapeLineModeIso}
          shapeIsoStep={settings.shapeIsoStep}
          twoPointLine={twoPointLine}
          initialViewport={viewportRef.current}
          pushTriggerCount={pushTriggerCount}
          pushHolding={pushHolding}
          onViewportChange={(vp) => {
            viewportRef.current = vp;
            scheduleSessionPersist(proj, activeTool);
          }}
          onCursorMove={(x, y) => setCursorCoords({ x, y })}
          onCommitStroke={handleCommitStroke}
          onPickColor={handlePickColor}
          onNotify={showToast}
          onChangeSelection={setSelection}
          onEnsureSelectionPixelsFloating={ensureFloatingState}
          onCommitFloatingIfNeeded={commitFloatingIfNeeded}
          onUpdateShapeOverlay={setShapeOverlay}
          onUpdateTwoPointLine={setTwoPointLine}
        />

        {/* Confirmation Prompt for Erase All (Scoped to Active Layer Only) */}
        {confirmEraseAll && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-24px)] max-w-sm px-3.5 py-2.5 rounded-xl bg-[#12141a]/95 backdrop-blur-md border border-rose-500/45 shadow-2xl flex items-center justify-between gap-2.5"
            role="alertdialog"
            aria-label={`Clear ${activeLayer?.name ?? 'Active Layer'}`}
          >
            <span className="text-xs font-medium text-[#f2f4f7] truncate">
              Clear &ldquo;{activeLayer?.name ?? 'Layer'}&rdquo;?
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmEraseAll(false)}
                className="h-8 px-3 rounded-lg bg-[#1c1f26] border border-white/10 text-xs font-semibold text-[#cbd5e1] hover:text-white"
              >
                No
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetName = activeLayer?.name ?? 'Layer';
                  setSelection(null);
                  setConfirmEraseAll(false);
                  handleCommitStroke(createBuffer(proj.width, proj.height));
                  showToast(`Cleared "${targetName}"`);
                }}
                className="h-8 px-3 rounded-lg bg-rose-500 text-xs font-bold text-white hover:bg-rose-400"
              >
                Yes
              </button>
            </div>
          </div>
        )}

        {/* Toast Feedback (Zero Emojis) */}
        {toast && !confirmEraseAll && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-lg bg-[#0d0e11]/92 border border-[#a3e635]/40 text-xs font-medium text-[#f2f4f7] shadow-lg pointer-events-none">
            {toast}
          </div>
        )}

        {/* Standalone Isolated Floating Controls (Bottom-Left: Undo, Redo & Erase All) */}
        {!settings.pushCursorMode && (
          <div className="absolute bottom-3 left-3 z-20 flex items-center gap-2 pointer-events-none">
            <button
              type="button"
              disabled={!historyRef.current.canUndo()}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleUndo}
              className="pointer-events-auto w-10 h-10 rounded-full bg-[#12141a]/90 backdrop-blur-md border border-white/15 text-[#f2f4f7] shadow-lg flex items-center justify-center disabled:opacity-30 active:scale-95 transition"
              aria-label="Undo"
              title="Undo"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!historyRef.current.canRedo()}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleRedo}
              className="pointer-events-auto w-10 h-10 rounded-full bg-[#12141a]/90 backdrop-blur-md border border-white/15 text-[#f2f4f7] shadow-lg flex items-center justify-center disabled:opacity-30 active:scale-95 transition"
              aria-label="Redo"
              title="Redo"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setConfirmEraseAll((v) => !v)}
              className={`pointer-events-auto w-10 h-10 rounded-full backdrop-blur-md border shadow-lg flex items-center justify-center active:scale-95 transition ${
                confirmEraseAll
                  ? 'bg-rose-500 border-rose-400 text-white'
                  : 'bg-[#12141a]/90 border-white/15 text-rose-400 hover:border-rose-400/50'
              }`}
              aria-label="Erase All on Active Layer"
              title={`Erase All (${activeLayer?.name ?? 'Active Layer'})`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Standalone Isolated Floating Controls (Bottom-Right: Download & Settings) */}
        <div className="absolute bottom-3 right-3 z-20 flex items-center gap-2.5 pointer-events-none">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleOpenDownload}
            className="pointer-events-auto w-10 h-10 rounded-full bg-[#12141a]/90 backdrop-blur-md border border-white/15 text-[#a3e635] shadow-lg flex items-center justify-center active:scale-95 transition"
            aria-label="Download / Export"
            title="Download / Export PNG"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={async () => {
              if (saveTimeoutRef.current) {
                window.clearTimeout(saveTimeoutRef.current);
                saveTimeoutRef.current = null;
              }
              if (sessionTimeoutRef.current) {
                window.clearTimeout(sessionTimeoutRef.current);
                sessionTimeoutRef.current = null;
              }
              const stacks = historyRef.current.exportStacks();
              await Promise.all([
                saveProject(proj),
                saveEditorSession({
                  id: 'active_session',
                  activeProjectId: proj.id,
                  activeLayerId: proj.activeLayerId,
                  activeTool,
                  viewport: viewportRef.current,
                  undoStack: stacks.undoStack,
                  redoStack: stacks.redoStack,
                  updatedAt: Date.now(),
                }),
              ]);
              onOpenSettings();
            }}
            className="pointer-events-auto w-10 h-10 rounded-full bg-[#12141a]/90 backdrop-blur-md border border-white/15 text-[#f2f4f7] shadow-lg flex items-center justify-center active:scale-95 transition"
            aria-label="Settings"
            title="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </main>

      {/* 3. STACKED LOWER CONTROLS (Zero Overlap With Canvas or Dock) */}
      <section className="shrink-0 bg-[#0d0e11] flex flex-col">
        {/* Contextual Sub-Bar */}
        {selection ? (
          <SelectionActionBar
            selection={selection}
            selectionMode={selectionMode}
            hasClipboard={!!clipboard}
            isometricGrid={proj.isometricGrid}
            activeColor={proj.activeColor}
            palette={proj.palette}
            lightDirection={proj.lightDirection}
            onChangeMode={handleChangeSelectionMode}
            onNudge={handleSelectionNudge}
            onFlipH={handleSelectionFlipH}
            onFlipV={handleSelectionFlipV}
            onRotateCCW={handleSelectionRotateCCW}
            onRotateCW={handleSelectionRotateCW}
            onCopy={handleSelectionCopy}
            onCut={handleSelectionCut}
            onPaste={handleSelectionPaste}
            onClearClipboard={() => setClipboard(null)}
            onErase={handleSelectionErase}
            onOutline={handleSelectionOutline}
            onOpenColorSwap={handleOpenColorSwap}
            onShadowPreviewChange={setShadowPreviewCfg}
            onApplyShadow={handleApplySelectionShadow}
            onSaveToFile={handleSaveSelectionToFile}
            onSaveToSpriteLibrary={handleSaveSelectionToSpriteLibrary}
            onCommitAndClose={commitFloatingIfNeeded}
            onCancelSelection={() => {
              setShadowPreviewCfg(null);
              setShowColorSwapModal(false);
              setSelection(null);
            }}
          />
        ) : openDrawerBar === 'layers' ? (
          <div className="mx-auto w-full max-w-2xl px-2 pb-1">
            <div className="rounded-2xl bg-[#15171c] border border-white/15 p-2 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1">
                  {proj.layers.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => updateProject((p) => ({ ...p, activeLayerId: l.id }))}
                      className={`h-8 px-2.5 rounded-lg text-xs font-semibold shrink-0 transition ${
                        l.id === proj.activeLayerId
                          ? 'bg-[#a3e635] text-[#0d0e11]'
                          : 'bg-[#1c1f26] text-[#cbd5e1]'
                      }`}
                    >
                      {l.name}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setOpenDrawerBar('none')}
                  className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#98a0ad] flex items-center justify-center shrink-0"
                  aria-label="Close layers bar"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCreateLayer}
                  className="h-8 px-2.5 rounded-lg bg-[#a3e635]/15 border border-[#a3e635]/40 text-[#a3e635] text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
                {activeLayer && (
                  <button
                    type="button"
                    onClick={() =>
                      updateProject(
                        (p) => ({
                          ...p,
                          layers: p.layers.map((l) =>
                            l.id === activeLayer.id ? { ...l, visible: !l.visible } : l
                          ),
                        }),
                        true
                      )
                    }
                    className="h-8 px-2.5 rounded-lg bg-[#1c1f26] text-xs text-[#e2e8f0] flex items-center gap-1"
                  >
                    {activeLayer.visible ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 opacity-50" />
                    )}
                    <span>{activeLayer.visible ? 'Visible' : 'Hidden'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    updateProject((p) => {
                      const idx = p.layers.findIndex((l) => l.id === p.activeLayerId);
                      if (idx < 0 || idx >= p.layers.length - 1) return p;
                      const next = [...p.layers];
                      const [item] = next.splice(idx, 1);
                      next.splice(idx + 1, 0, item);
                      return { ...p, layers: next };
                    }, true)
                  }
                  className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center"
                  title="Move layer up"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateProject((p) => {
                      const idx = p.layers.findIndex((l) => l.id === p.activeLayerId);
                      if (idx <= 0) return p;
                      const next = [...p.layers];
                      const [item] = next.splice(idx, 1);
                      next.splice(idx - 1, 0, item);
                      return { ...p, layers: next };
                    }, true)
                  }
                  className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center"
                  title="Move layer down"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenDrawerBar('none');
                    setShowLayersModal(true);
                  }}
                  className="h-8 px-2.5 rounded-lg bg-[#1c1f26] border border-white/10 text-xs font-semibold text-white flex items-center gap-1 ml-auto"
                >
                  <Maximize2 className="w-3.5 h-3.5 text-[#a3e635]" />
                  <span>Expand</span>
                </button>
              </div>
            </div>
          </div>
        ) : openDrawerBar === 'mirror' ? (
          <div className="mx-auto w-full max-w-2xl px-2 pb-1">
            <form
              onSubmit={handleApplyMirror}
              className="rounded-2xl bg-[#15171c] border border-[#f472b6]/40 p-2 flex items-center gap-2"
            >
              <FlipHorizontal2 className="w-4 h-4 text-[#f472b6] shrink-0 ml-1" />
              <input
                type="text"
                inputMode="numeric"
                value={symColInput}
                onChange={(e) => handleSymmetryColChange(e.target.value)}
                placeholder={`Col (e.g. ${Math.floor(proj.width / 2)})`}
                autoFocus
                className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[#0d0e11] border border-white/15 text-xs font-mono tabular-nums text-white placeholder-[#525866] focus:outline-none focus:border-[#f472b6]"
                aria-label="Mirror column"
              />
              <button
                type="submit"
                className="h-9 px-3 rounded-lg bg-[#a3e635] text-[#0d0e11] text-xs font-bold shrink-0"
              >
                Mirror
              </button>
              {settings.symmetryEnabled && (
                <button
                  type="button"
                  onClick={handleDisableMirror}
                  className="h-9 px-2.5 rounded-lg bg-[#1c1f26] border border-white/10 text-xs font-semibold text-rose-400 shrink-0"
                >
                  Off
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpenDrawerBar('none')}
                className="w-9 h-9 rounded-lg bg-[#1c1f26] text-[#98a0ad] flex items-center justify-center shrink-0"
                aria-label="Close mirror bar"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        ) : openDrawerBar === 'grid' ? (
          <div className="mx-auto w-full max-w-2xl px-2 pb-1">
            <div className="rounded-2xl bg-[#15171c] border border-white/15 p-2 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      updateProject((p) => ({ ...p, pixelGrid: !p.pixelGrid }));
                      onUpdateSettings({ ...settings, gridStyle: 'square' });
                    }}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold border ${
                      proj.pixelGrid && settings.gridStyle === 'square'
                        ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                        : proj.pixelGrid
                          ? 'bg-[#a3e635]/15 border-[#a3e635]/50 text-[#a3e635]'
                          : 'bg-[#1c1f26] border-white/10 text-[#cbd5e1]'
                    }`}
                  >
                    Square
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateProject((p) => ({ ...p, isometricGrid: !p.isometricGrid }));
                      onUpdateSettings({ ...settings, gridStyle: 'iso' });
                    }}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold border ${
                      proj.isometricGrid
                        ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                        : 'bg-[#1c1f26] border-white/10 text-[#cbd5e1]'
                    }`}
                  >
                    2:1 Iso
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        gridStyle: settings.gridStyle === 'guides' ? 'square' : 'guides',
                      })
                    }
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold border ${
                      settings.gridStyle === 'guides'
                        ? 'bg-[#38bdf8] border-[#38bdf8] text-[#0d0e11]'
                        : 'bg-[#1c1f26] border-white/10 text-[#cbd5e1]'
                    }`}
                  >
                    Guide Lines
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenDrawerBar('none')}
                  className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#98a0ad] flex items-center justify-center"
                  aria-label="Close grid bar"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-[11px] text-[#98a0ad]">
                <label className="flex items-center gap-2">
                  <span className="shrink-0 tabular-nums">Step {settings.gridSpacing}px</span>
                  <input
                    type="range"
                    min={1}
                    max={32}
                    value={settings.gridSpacing}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, gridSpacing: Number(e.target.value) })
                    }
                    className="w-full accent-[#a3e635]"
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span className="shrink-0 tabular-nums">Alpha {settings.gridOpacity}%</span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={settings.gridOpacity}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, gridOpacity: Number(e.target.value) })
                    }
                    className="w-full accent-[#a3e635]"
                  />
                </label>
              </div>
            </div>
          </div>
        ) : activeTool === 'shape' && !settings.pushCursorMode ? (
          <div className="mx-auto w-full max-w-2xl px-2 pb-1">
            <div className="rounded-2xl bg-[#15171c] border border-white/15 p-2 flex flex-col gap-1.5">
              {/* Row 1: 2D / Iso Switcher + Curated Shape List */}
              <div className="flex items-center gap-1.5">
                <div className="flex items-center p-0.5 rounded-lg bg-[#0d0e11] border border-white/10 shrink-0">
                  {(['2d', 'iso'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handleSwitchShapeCategory(cat)}
                      className={`h-7 px-2.5 rounded-md text-[11px] font-bold uppercase transition ${
                        settings.shapeCategory === cat
                          ? 'bg-[#a3e635] text-[#0d0e11]'
                          : 'text-[#98a0ad] hover:text-white'
                      }`}
                    >
                      {cat === '2d' ? '2D' : 'Iso'}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0">
                  {(settings.shapeCategory === '2d' ? SHAPES_2D : SHAPES_ISO).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectShapeKind(s.id)}
                      className={`h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium shrink-0 transition ${
                        settings.shapeKind === s.id
                          ? 'bg-[#a3e635] text-[#0d0e11] font-bold'
                          : 'bg-[#1c1f26] text-[#cbd5e1]'
                      }`}
                    >
                      <ShapeIcon kind={s.id} className="w-3.5 h-3.5" />
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 2: Contextual Options for Selected Shape + Add / 2-Point Fill */}
              <div className="flex items-center justify-between gap-1.5 flex-wrap pt-1 border-t border-white/5">
                {/* Shape-Specific Style Controls */}
                <div className="flex items-center gap-1 flex-wrap">
                  {settings.shapeKind === 'line' ? (
                    <div className="flex items-center p-0.5 rounded-lg bg-[#0d0e11] border border-white/10">
                      {(['horiz', 'vert', 'free'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            onUpdateSettings({ ...settings, shapeLineMode2D: m });
                            if (shapeOverlay) {
                              setShapeOverlay({
                                ...shapeOverlay,
                                lineMode: m,
                                y2: m === 'horiz' ? shapeOverlay.y : shapeOverlay.y2,
                                x2: m === 'vert' ? shapeOverlay.x : shapeOverlay.x2,
                              });
                            }
                          }}
                          className={`h-7 px-2 rounded-md text-[11px] font-semibold capitalize ${
                            settings.shapeLineMode2D === m
                              ? 'bg-[#a3e635] text-[#0d0e11]'
                              : 'text-[#cbd5e1]'
                          }`}
                        >
                          {m === 'horiz' ? 'Horiz' : m === 'vert' ? 'Vert' : 'Free'}
                        </button>
                      ))}
                    </div>
                  ) : settings.shapeKind === 'isoLine' ? (
                    <>
                      <div className="flex items-center p-0.5 rounded-lg bg-[#0d0e11] border border-white/10">
                        {(['horiz', 'vert', 'diag'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              onUpdateSettings({ ...settings, shapeLineModeIso: m });
                              if (shapeOverlay) {
                                setShapeOverlay({
                                  ...shapeOverlay,
                                  lineMode: m,
                                  y2: m === 'horiz' ? shapeOverlay.y : shapeOverlay.y2,
                                  x2: m === 'vert' ? shapeOverlay.x : shapeOverlay.x2,
                                });
                              }
                            }}
                            className={`h-7 px-2 rounded-md text-[11px] font-semibold ${
                              settings.shapeLineModeIso === m
                                ? 'bg-[#a3e635] text-[#0d0e11]'
                                : 'text-[#cbd5e1]'
                            }`}
                          >
                            {m === 'horiz' ? 'Horiz' : m === 'vert' ? 'Vert' : 'Diag'}
                          </button>
                        ))}
                      </div>
                      {settings.shapeLineModeIso === 'diag' && (
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4].map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => {
                                onUpdateSettings({ ...settings, shapeIsoStep: st });
                                if (shapeOverlay) {
                                  setShapeOverlay({ ...shapeOverlay, isoStep: st });
                                }
                              }}
                              className={`h-7 px-1.5 rounded-md text-[11px] font-mono font-semibold ${
                                settings.shapeIsoStep === st
                                  ? 'bg-[#38bdf8] text-[#0d0e11]'
                                  : 'bg-[#1c1f26] text-[#cbd5e1]'
                              }`}
                              title={`${st}px horizontal per row step`}
                            >
                              {st}px
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const nextFilled = !settings.shapeFilled;
                        onUpdateSettings({ ...settings, shapeFilled: nextFilled });
                        if (shapeOverlay) setShapeOverlay({ ...shapeOverlay, filled: nextFilled });
                      }}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border ${
                        settings.shapeFilled
                          ? 'bg-[#a3e635]/15 border-[#a3e635]/50 text-[#a3e635]'
                          : 'bg-[#1c1f26] border-white/10 text-[#cbd5e1]'
                      }`}
                    >
                      {settings.shapeFilled ? 'Fill' : 'Line'}
                    </button>
                  )}

                  {settings.shapeKind === 'triangle' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const next = settings.shapeTriStyle === 'isosceles' ? 'right' : 'isosceles';
                          onUpdateSettings({ ...settings, shapeTriStyle: next });
                          if (shapeOverlay) setShapeOverlay({ ...shapeOverlay, triStyle: next });
                        }}
                        className="h-7 px-2 rounded-lg bg-[#1c1f26] border border-white/10 text-[11px] font-semibold text-[#cbd5e1]"
                      >
                        {settings.shapeTriStyle === 'isosceles' ? 'Iso' : 'Right'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const idx = TRI_DIRS.indexOf(settings.shapeTriDir);
                          const next = TRI_DIRS[(idx + 1) % TRI_DIRS.length];
                          onUpdateSettings({ ...settings, shapeTriDir: next });
                          if (shapeOverlay) setShapeOverlay({ ...shapeOverlay, triDir: next });
                        }}
                        className="h-7 px-2 rounded-lg bg-[#1c1f26] border border-white/10 text-[11px] font-semibold text-[#cbd5e1] capitalize"
                      >
                        {settings.shapeTriDir}
                      </button>
                    </>
                  )}

                  {(settings.shapeKind === 'isoCube' ||
                    settings.shapeKind === 'isoStairs' ||
                    settings.shapeKind === 'isoRamp' ||
                    settings.shapeKind === 'isoCylinder' ||
                    settings.shapeKind === 'isoDome') && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextShade = !settings.autoShade;
                        onUpdateSettings({ ...settings, autoShade: nextShade });
                        if (shapeOverlay) setShapeOverlay({ ...shapeOverlay, autoShade: nextShade });
                      }}
                      className={`h-7 px-2 rounded-lg text-[11px] font-semibold border ${
                        settings.autoShade
                          ? 'bg-[#a3e635]/15 border-[#a3e635]/50 text-[#a3e635]'
                          : 'bg-[#1c1f26] border-white/10 text-[#98a0ad]'
                      }`}
                    >
                      Shade
                    </button>
                  )}

                  {settings.shapeKind === 'isoCube' && (
                    <div className="flex items-center p-0.5 rounded-lg bg-[#0d0e11] border border-white/10">
                      {CUBE_EDGES.map((ed) => (
                        <button
                          key={ed.id}
                          type="button"
                          onClick={() => {
                            onUpdateSettings({ ...settings, shapeCubeEdgeStyle: ed.id });
                            if (shapeOverlay) {
                              setShapeOverlay({ ...shapeOverlay, cubeEdgeStyle: ed.id });
                            }
                          }}
                          className={`h-6 px-1.5 rounded-md text-[10px] font-semibold ${
                            settings.shapeCubeEdgeStyle === ed.id
                              ? 'bg-[#a3e635] text-[#0d0e11]'
                              : 'text-[#98a0ad]'
                          }`}
                        >
                          {ed.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {(settings.shapeKind === 'isoStairs' || settings.shapeKind === 'isoRamp') && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextFacing = settings.shapeIsoFacing === 'right' ? 'left' : 'right';
                        onUpdateSettings({ ...settings, shapeIsoFacing: nextFacing });
                        if (shapeOverlay) setShapeOverlay({ ...shapeOverlay, isoFacing: nextFacing });
                      }}
                      className="h-7 px-2 rounded-lg bg-[#1c1f26] border border-white/10 text-[11px] font-semibold text-[#cbd5e1]"
                    >
                      Face: {settings.shapeIsoFacing === 'right' ? 'R' : 'L'}
                    </button>
                  )}
                </div>

                {/* Right Action Cluster: Add (Preview) OR 2-Point Line Fill */}
                {!shapeOverlay && (
                  <div className="flex items-center gap-1.5 ml-auto">
                    {(settings.shapeKind === 'line' || settings.shapeKind === 'isoLine') &&
                      twoPointLine.start && (
                        <>
                          {twoPointLine.end ? (
                            <button
                              type="button"
                              onClick={handleCommitTwoPointLine}
                              className="h-8 px-3 rounded-lg bg-[#38bdf8] text-[#0d0e11] text-xs font-bold"
                            >
                              Fill
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#38bdf8] font-medium px-1">
                              Tap End
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setTwoPointLine({ start: null, end: null })}
                            className="h-8 px-2 rounded-lg bg-[#1c1f26] border border-white/10 text-[11px] font-medium text-[#98a0ad]"
                          >
                            Reset
                          </button>
                        </>
                      )}
                    {(settings.shapeKind === 'line' || settings.shapeKind === 'isoLine') &&
                      !twoPointLine.start && (
                        <span className="text-[10px] text-[#98a0ad] px-1">Tap 2 pts or</span>
                      )}
                    <button
                      type="button"
                      onClick={handleSpawnShapeOverlay}
                      className="h-8 px-3 rounded-lg bg-[#a3e635] text-[#0d0e11] text-xs font-bold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Row 3 (Active Only When Preview Overlay Exists): Drag/Input Toggle, Dynamic Fields & + Commit */}
              {shapeOverlay && (
                <div className="flex items-center justify-between gap-2 flex-wrap pt-1.5 border-t border-white/10">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="flex items-center p-0.5 rounded-lg bg-[#0d0e11] border border-white/10 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShapeInputMode(false)}
                        className={`h-7 px-2 rounded-md text-[11px] font-semibold ${
                          !shapeInputMode ? 'bg-[#a3e635] text-[#0d0e11]' : 'text-[#98a0ad]'
                        }`}
                      >
                        Drag
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShapeInputDrafts({});
                          setFocusedShapeField(null);
                          setShapeInputMode(true);
                        }}
                        className={`h-7 px-2 rounded-md text-[11px] font-semibold ${
                          shapeInputMode ? 'bg-[#38bdf8] text-[#0d0e11]' : 'text-[#98a0ad]'
                        }`}
                      >
                        Input
                      </button>
                    </div>

                    {!shapeInputMode ? (
                      <span className="text-[11px] font-mono tabular-nums text-[#cbd5e1]">
                        {getShapeOverlayBounds(shapeOverlay).label}
                      </span>
                    ) : (
                      (() => {
                        const renderNumInput = (
                          field: string,
                          label: string,
                          liveVal: number,
                          min: number,
                          max: number,
                          onApplyVal: (num: number) => void
                        ) => {
                          const shown =
                            focusedShapeField === field
                              ? shapeInputDrafts[field] ?? String(liveVal)
                              : String(liveVal);
                          return (
                            <label key={field} className="flex items-center gap-1 text-[11px] text-[#98a0ad]">
                              <span>{label}</span>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={shown}
                                onFocus={() => {
                                  setFocusedShapeField(field);
                                  setShapeInputDrafts((d) => ({ ...d, [field]: String(liveVal) }));
                                }}
                                onChange={(e) => {
                                  const clean = e.target.value.replace(/[^0-9]/g, '');
                                  setShapeInputDrafts((d) => ({ ...d, [field]: clean }));
                                  const parsed = parseInt(clean, 10);
                                  if (clean && !Number.isNaN(parsed)) {
                                    onApplyVal(Math.max(min, Math.min(max, parsed)));
                                  }
                                }}
                                onBlur={() => setFocusedShapeField((cur) => (cur === field ? null : cur))}
                                className="w-11 h-7 px-1.5 rounded-md bg-[#0d0e11] border border-white/15 text-xs font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#38bdf8]"
                              />
                            </label>
                          );
                        };

                        const k = shapeOverlay.kind;
                        if (k === 'line' || k === 'isoLine') {
                          const curX2 = shapeOverlay.x2 ?? shapeOverlay.x + shapeOverlay.width - 1;
                          const curY2 = shapeOverlay.y2 ?? shapeOverlay.y + shapeOverlay.height - 1;
                          if (shapeOverlay.lineMode === 'horiz') {
                            const len = Math.abs(curX2 - shapeOverlay.x) + 1;
                            const dir = curX2 >= shapeOverlay.x ? 1 : -1;
                            return renderNumInput('len', 'Len', len, 1, proj.width, (n) =>
                              setShapeOverlay({ ...shapeOverlay, x2: shapeOverlay.x + dir * (n - 1), y2: shapeOverlay.y })
                            );
                          }
                          if (shapeOverlay.lineMode === 'vert') {
                            const len = Math.abs(curY2 - shapeOverlay.y) + 1;
                            const dir = curY2 >= shapeOverlay.y ? 1 : -1;
                            return renderNumInput('len', 'Len', len, 1, proj.height, (n) =>
                              setShapeOverlay({ ...shapeOverlay, y2: shapeOverlay.y + dir * (n - 1), x2: shapeOverlay.x })
                            );
                          }
                          if (k === 'isoLine' && shapeOverlay.lineMode === 'diag') {
                            const rows = Math.max(
                              1,
                              Math.round(
                                (Math.abs(curX2 - shapeOverlay.x) / shapeOverlay.isoStep +
                                  Math.abs(curY2 - shapeOverlay.y)) /
                                  2
                              ) + 1
                            );
                            const sx = curX2 >= shapeOverlay.x ? 1 : -1;
                            const sy = curY2 >= shapeOverlay.y ? 1 : -1;
                            return renderNumInput('rows', 'Rows', rows, 1, 256, (n) =>
                              setShapeOverlay({
                                ...shapeOverlay,
                                x2: shapeOverlay.x + sx * (n - 1) * shapeOverlay.isoStep,
                                y2: shapeOverlay.y + sy * (n - 1),
                              })
                            );
                          }
                          const dx = Math.abs(curX2 - shapeOverlay.x) + 1;
                          const dy = Math.abs(curY2 - shapeOverlay.y) + 1;
                          const sx = curX2 >= shapeOverlay.x ? 1 : -1;
                          const sy = curY2 >= shapeOverlay.y ? 1 : -1;
                          return (
                            <>
                              {renderNumInput('dx', 'W', dx, 1, proj.width, (n) =>
                                setShapeOverlay({ ...shapeOverlay, x2: shapeOverlay.x + sx * (n - 1) })
                              )}
                              {renderNumInput('dy', 'H', dy, 1, proj.height, (n) =>
                                setShapeOverlay({ ...shapeOverlay, y2: shapeOverlay.y + sy * (n - 1) })
                              )}
                            </>
                          );
                        }

                        if (k === 'isoCube') {
                          const topH = getCubeTopHeight(shapeOverlay.width);
                          const wallH = Math.max(2, shapeOverlay.height - topH);
                          return (
                            <>
                              {renderNumInput('w', 'W', shapeOverlay.width, 4, 256, (n) =>
                                setShapeOverlay({
                                  ...shapeOverlay,
                                  width: n,
                                  height: getCubeTopHeight(n) + wallH,
                                })
                              )}
                              {renderNumInput('wallH', 'Wall', wallH, 2, 256, (n) =>
                                setShapeOverlay({
                                  ...shapeOverlay,
                                  height: topH + n,
                                })
                              )}
                            </>
                          );
                        }

                        if (k === 'isoStairs') {
                          return (
                            <>
                              {renderNumInput('w', 'W', shapeOverlay.width, 6, 256, (n) =>
                                setShapeOverlay({
                                  ...shapeOverlay,
                                  width: n,
                                  height:
                                    getCubeTopHeight(n) +
                                    shapeOverlay.stairsSteps * shapeOverlay.stairsRise,
                                })
                              )}
                              {renderNumInput('steps', 'Steps', shapeOverlay.stairsSteps, 2, 8, (n) => {
                                onUpdateSettings({ ...settings, shapeStairsSteps: n });
                                setShapeOverlay({
                                  ...shapeOverlay,
                                  stairsSteps: n,
                                  height:
                                    getCubeTopHeight(shapeOverlay.width) +
                                    n * shapeOverlay.stairsRise,
                                });
                              })}
                              {renderNumInput('rise', 'Rise', shapeOverlay.stairsRise, 1, 6, (n) => {
                                onUpdateSettings({ ...settings, shapeStairsRise: n });
                                setShapeOverlay({
                                  ...shapeOverlay,
                                  stairsRise: n,
                                  height:
                                    getCubeTopHeight(shapeOverlay.width) +
                                    shapeOverlay.stairsSteps * n,
                                });
                              })}
                            </>
                          );
                        }

                        if (k === 'isoRamp') {
                          const topH = getCubeTopHeight(shapeOverlay.width);
                          const slopeH = Math.max(3, shapeOverlay.height - topH);
                          return (
                            <>
                              {renderNumInput('w', 'W', shapeOverlay.width, 6, 256, (n) =>
                                setShapeOverlay({
                                  ...shapeOverlay,
                                  width: n,
                                  height: getCubeTopHeight(n) + slopeH,
                                })
                              )}
                              {renderNumInput('slope', 'Slope', slopeH, 3, 256, (n) =>
                                setShapeOverlay({
                                  ...shapeOverlay,
                                  height: topH + n,
                                })
                              )}
                            </>
                          );
                        }

                        const minW = k === 'isoDome' ? 5 : k === 'isoCylinder' ? 4 : 2;
                        const minH = k === 'isoCylinder' ? 6 : k === 'isoDome' ? 5 : 2;
                        return (
                          <>
                            {renderNumInput('w', 'W', shapeOverlay.width, minW, 256, (n) =>
                              setShapeOverlay({ ...shapeOverlay, width: n })
                            )}
                            {renderNumInput('h', 'H', shapeOverlay.height, minH, 256, (n) =>
                              setShapeOverlay({ ...shapeOverlay, height: n })
                            )}
                          </>
                        );
                      })()
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setShapeOverlay(null);
                        setShapeInputDrafts({});
                      }}
                      className="w-8 h-8 rounded-lg bg-[#1c1f26] border border-white/10 text-[#98a0ad] hover:text-white flex items-center justify-center"
                      aria-label="Discard shape preview"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleCommitShapeOverlay}
                      className="h-8 px-3 rounded-lg bg-[#a3e635] text-[#0d0e11] text-xs font-bold flex items-center gap-1"
                      aria-label="Stamp shape onto layer"
                      title="Stamp onto active layer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Stamp</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : activeTool === 'shade' && !settings.pushCursorMode ? (
          <div className="mx-auto w-full max-w-2xl px-2 pb-1">
            <div className="rounded-2xl bg-[#15171c] border border-white/15 p-2 flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                {/* 2-Option Swipeable Mode Switch: Brush / Fill */}
                <div
                  className="flex items-center p-0.5 rounded-lg bg-[#0d0e11] border border-white/10 touch-none-canvas"
                  onPointerDown={(e) => {
                    shadeSwipeStartRef.current = { kind: 'mode', x: e.clientX };
                  }}
                  onPointerUp={(e) => {
                    const start = shadeSwipeStartRef.current;
                    shadeSwipeStartRef.current = null;
                    if (!start || start.kind !== 'mode') return;
                    const dx = e.clientX - start.x;
                    if (dx > 14) {
                      onUpdateSettings({ ...settings, shadeToolMode: 'fill' });
                    } else if (dx < -14) {
                      onUpdateSettings({ ...settings, shadeToolMode: 'brush' });
                    }
                  }}
                >
                  {(['brush', 'fill'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, shadeToolMode: m })}
                      className={`h-7 px-2.5 rounded-md text-xs font-semibold capitalize transition ${
                        settings.shadeToolMode === m
                          ? 'bg-[#a3e635] text-[#0d0e11]'
                          : 'text-[#cbd5e1]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                {/* 2-Option Swipeable Tone Switch: Lighten / Darken */}
                <div
                  className="flex items-center p-0.5 rounded-lg bg-[#0d0e11] border border-white/10 touch-none-canvas"
                  onPointerDown={(e) => {
                    shadeSwipeStartRef.current = { kind: 'tone', x: e.clientX };
                  }}
                  onPointerUp={(e) => {
                    const start = shadeSwipeStartRef.current;
                    shadeSwipeStartRef.current = null;
                    if (!start || start.kind !== 'tone') return;
                    const dx = e.clientX - start.x;
                    if (dx > 14) {
                      onUpdateSettings({ ...settings, shadeMode: 'darken' });
                    } else if (dx < -14) {
                      onUpdateSettings({ ...settings, shadeMode: 'lighten' });
                    }
                  }}
                >
                  {(['lighten', 'darken'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, shadeMode: t })}
                      className={`h-7 px-2.5 rounded-md text-xs font-semibold capitalize transition ${
                        settings.shadeMode === t
                          ? 'bg-[#a3e635] text-[#0d0e11]'
                          : 'text-[#cbd5e1]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1">
                {[1, 2, 3, 4].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, brushSize: sz })}
                    className={`w-8 h-8 rounded-lg text-xs font-mono tabular-nums font-semibold ${
                      settings.brushSize === sz
                        ? 'bg-[#a3e635] text-[#0d0e11]'
                        : 'bg-[#1c1f26] text-[#cbd5e1]'
                    }`}
                    title={`Size & strength ${sz}`}
                  >
                    {sz}px
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : activeTool === 'select' && !settings.pushCursorMode ? (
          <div className="mx-auto w-full max-w-2xl px-2 pb-1">
            <div className="rounded-2xl bg-[#15171c] border border-white/15 px-2 py-1.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center p-0.5 rounded-lg bg-[#0d0e11] border border-white/10">
                {(
                  [
                    { id: 'box' as SelectToolMode, label: 'Box', Icon: BoxSelect },
                    { id: 'magic' as SelectToolMode, label: 'Magic', Icon: Wand2 },
                    { id: 'autofit' as SelectToolMode, label: 'Auto-Fit', Icon: Scan },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, selectToolMode: mode.id })
                    }
                    className={`h-8 px-2.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition ${
                      settings.selectToolMode === mode.id
                        ? 'bg-[#a3e635] text-[#0d0e11]'
                        : 'text-[#cbd5e1] hover:text-white'
                    }`}
                  >
                    <mode.Icon className="w-3.5 h-3.5" />
                    <span>{mode.label}</span>
                  </button>
                ))}
              </div>

              {settings.selectToolMode === 'magic' ? (
                <div className="flex items-center p-0.5 rounded-lg bg-[#0d0e11] border border-white/10">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, magicSelectContiguous: true })
                    }
                    className={`h-7 px-2 rounded-md text-[11px] font-semibold transition ${
                      settings.magicSelectContiguous
                        ? 'bg-[#38bdf8] text-[#0d0e11]'
                        : 'text-[#98a0ad] hover:text-white'
                    }`}
                    title="Select connected matching-color pixels"
                  >
                    Connected
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, magicSelectContiguous: false })
                    }
                    className={`h-7 px-2 rounded-md text-[11px] font-semibold transition ${
                      !settings.magicSelectContiguous
                        ? 'bg-[#38bdf8] text-[#0d0e11]'
                        : 'text-[#98a0ad] hover:text-white'
                    }`}
                    title="Select all pixels on active layer matching tapped color"
                  >
                    Match Color
                  </button>
                </div>
              ) : settings.selectToolMode === 'autofit' ? (
                <span className="text-[11px] text-[#98a0ad] px-1">
                  Drag around artwork to snap tight
                </span>
              ) : null}
            </div>
          </div>
        ) : (activeTool === 'pencil' || activeTool === 'eraser') && !settings.pushCursorMode ? (
          <div className="mx-auto w-full max-w-2xl px-2 pb-1">
            <div className="rounded-2xl bg-[#15171c] border border-white/15 px-2 py-1.5 flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, brushSize: sz })}
                    className={`w-8 h-8 rounded-lg text-xs font-mono tabular-nums font-semibold ${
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
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold border ${
                      settings.pixelPerfect
                        ? 'bg-[#a3e635]/15 border-[#a3e635]/50 text-[#a3e635]'
                        : 'bg-[#1c1f26] border-white/10 text-[#98a0ad]'
                    }`}
                  >
                    Perfect
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : clipboard && !settings.pushCursorMode ? (
          <div className="mx-auto w-fit px-2 pb-1">
            <div className="rounded-xl bg-[#15171c] border border-[#a3e635]/40 p-1 flex items-center gap-1">
              <button
                type="button"
                onClick={handleSelectionPaste}
                className="h-8 px-3 rounded-lg bg-[#a3e635] text-[#0d0e11] text-xs font-bold flex items-center gap-1.5"
              >
                <Clipboard className="w-3.5 h-3.5" />
                <span>Paste</span>
              </button>
              <button
                type="button"
                onClick={() => setClipboard(null)}
                className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#98a0ad] hover:text-white flex items-center justify-center"
                aria-label="Clear clipboard"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        {/* 4. BOTTOM DOCK: Dedicated PUSH Controls OR Customizable Tool Dock */}
        <footer className="bg-[#12141a] border-t border-white/10 pb-[env(safe-area-inset-bottom)]">
          {settings.pushCursorMode ? (
            <div className="p-2 max-w-xl mx-auto flex flex-col gap-1.5">
              {/* Top PUSH Strip: Brush Sizes + Undo / Redo + Exit */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, brushSize: sz })}
                      className={`w-9 h-8 rounded-lg text-xs font-mono tabular-nums font-semibold ${
                        settings.brushSize === sz
                          ? 'bg-[#a3e635] text-[#0d0e11]'
                          : 'bg-[#1c1f26] text-[#cbd5e1]'
                      }`}
                    >
                      {sz}px
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!historyRef.current.canUndo()}
                    onClick={handleUndo}
                    className="w-9 h-8 rounded-lg bg-[#1c1f26] border border-white/10 text-[#e2e8f0] flex items-center justify-center disabled:opacity-30"
                    aria-label="Undo"
                  >
                    <Undo2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={!historyRef.current.canRedo()}
                    onClick={handleRedo}
                    className="w-9 h-8 rounded-lg bg-[#1c1f26] border border-white/10 text-[#e2e8f0] flex items-center justify-center disabled:opacity-30"
                    aria-label="Redo"
                  >
                    <Redo2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, pushCursorMode: false })}
                    className="w-9 h-8 rounded-lg bg-[#1c1f26] border border-white/10 text-[#cbd5e1] flex items-center justify-center"
                    aria-label="Exit PUSH mode"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Main PUSH Action Pad Row */}
              <div className="grid grid-cols-[56px_1fr_56px] gap-2 items-stretch">
                <button
                  type="button"
                  onClick={() =>
                    setActiveTool((t) => (t === 'eraser' ? 'pencil' : 'eraser'))
                  }
                  className={`min-h-[64px] rounded-xl border flex flex-col items-center justify-center gap-0.5 transition ${
                    activeTool === 'eraser'
                      ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                      : 'bg-[#1c1f26] border-white/10 text-[#e2e8f0]'
                  }`}
                  aria-label="Toggle Eraser"
                  title="Eraser"
                >
                  <Eraser className="w-5 h-5" />
                  <span className="text-[10px] font-medium">Erase</span>
                </button>

                <button
                  type="button"
                  onPointerDown={() => {
                    setPushHolding(true);
                    setPushTriggerCount((c) => c + 1);
                  }}
                  onPointerUp={() => setPushHolding(false)}
                  onPointerCancel={() => setPushHolding(false)}
                  onPointerLeave={() => setPushHolding(false)}
                  className={`min-h-[64px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition touch-none-canvas ${
                    pushHolding
                      ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11] scale-[0.99]'
                      : 'bg-[#f2f4f7] border-white text-[#0d0e11]'
                  }`}
                >
                  <span className="text-base font-bold tracking-[0.35em] pl-[0.35em]">
                    PUSH
                  </span>
                  <span className="text-[11px] font-mono tabular-nums opacity-75">
                    {cursorCoords.x} : {cursorCoords.y} · {getToolDef(activeTool).shortLabel}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handlePushSampleColor}
                  className="min-h-[64px] rounded-xl bg-[#1c1f26] border border-white/10 text-[#e2e8f0] hover:border-white/25 flex flex-col items-center justify-center gap-0.5"
                  aria-label="Copy color under cursor"
                  title="Sample Pixel Color"
                >
                  <Pipette className="w-5 h-5 text-[#a3e635]" />
                  <span className="text-[10px] font-medium">Copy</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="px-2 py-1.5 max-w-3xl mx-auto overflow-x-auto overflow-y-auto max-h-[112px] no-scrollbar">
              <div className="flex flex-col gap-1.5 min-w-max sm:min-w-full">
                {dockRows.map((row, rIdx) => (
                  <div
                    key={rIdx}
                    className="grid gap-1.5"
                    style={{ gridTemplateColumns: `repeat(${colCount}, minmax(50px, 1fr))` }}
                  >
                    {row.map((toolId) => {
                      const def = getToolDef(toolId);
                      const isActive =
                        activeTool === toolId ||
                        (toolId === 'layers' && openDrawerBar === 'layers') ||
                        (toolId === 'grid' && openDrawerBar === 'grid') ||
                        (toolId === 'mirror' && (openDrawerBar === 'mirror' || settings.symmetryEnabled)) ||
                        (toolId === 'push' && settings.pushCursorMode);
                      const isMirrorAccent =
                        toolId === 'mirror' && settings.symmetryEnabled && openDrawerBar !== 'mirror';
                      return (
                        <button
                          key={toolId}
                          type="button"
                          onClick={() => handleToolClick(toolId)}
                          className={`min-h-[44px] rounded-xl border flex flex-col items-center justify-center gap-0.5 transition ${
                            isMirrorAccent
                              ? 'bg-[#f472b6]/15 border-[#f472b6]/60 text-[#f472b6]'
                              : isActive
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
                          <span className="text-[10px] font-medium leading-none truncate max-w-full px-0.5">
                            {def.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </footer>
      </section>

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

      {showLayersModal && (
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
          onClose={() => setShowLayersModal(false)}
        />
      )}

      {showColorSwapModal && selection && (
        <ColorSwapModal
          sourceColors={colorSwapSourceColors}
          palette={proj.palette}
          onApplySwap={handleApplyColorSwap}
          onClose={() => setShowColorSwapModal(false)}
        />
      )}

      {exportModalState && (
        <ExportModal
          title={exportModalState.title}
          defaultFilename={exportModalState.filename}
          selectionTarget={exportModalState.selectionTarget}
          fullSheetTarget={{
            width: proj.width,
            height: proj.height,
            buffer: effectiveFullSheet,
            project: proj,
          }}
          onClose={() => setExportModalState(null)}
        />
      )}
    </div>
  );
};
