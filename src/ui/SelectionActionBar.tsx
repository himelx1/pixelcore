import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  BookmarkPlus,
  BoxSelect,
  Check,
  Clipboard,
  Copy,
  Download,
  Eraser,
  FlipHorizontal,
  FlipVertical,
  Move,
  RotateCcw,
  RotateCw,
  Scissors,
  SquareDashedBottom,
  Sun,
  X,
} from 'lucide-react';
import { LightDirection, SelectionState } from '../core/types';

export interface SelectionShadowConfig {
  lightDirection: LightDirection;
  distance: number;
  opacityPct: number;
}

interface SelectionActionBarProps {
  selection: SelectionState;
  selectionMode: 'bounds' | 'pixels';
  hasClipboard: boolean;
  isometricGrid: boolean;
  activeColor: string;
  palette: string[];
  lightDirection: LightDirection;
  onChangeMode: (mode: 'bounds' | 'pixels') => void;
  onNudge: (dx: number, dy: number) => void;
  onFlipH: () => void;
  onFlipV: () => void;
  onRotateCCW: () => void;
  onRotateCW: () => void;
  onCopy: () => void;
  onCut: () => void;
  onPaste: () => void;
  onClearClipboard: () => void;
  onErase: () => void;
  onOutline: (thickness: 1 | 2, colorHex: string) => void;
  onOpenColorSwap: () => void;
  onShadowPreviewChange: (cfg: SelectionShadowConfig | null) => void;
  onApplyShadow: (cfg: SelectionShadowConfig) => void;
  onSaveToFile: () => void;
  onSaveToSpriteLibrary: (name: string) => void;
  onCommitAndClose: () => void;
  onCancelSelection: () => void;
}

const LIGHT_DIRS: { id: LightDirection; label: string }[] = [
  { id: 'top-left', label: 'TL' },
  { id: 'top-right', label: 'TR' },
  { id: 'bottom-left', label: 'BL' },
  { id: 'bottom-right', label: 'BR' },
];

export const SelectionActionBar: React.FC<SelectionActionBarProps> = ({
  selection,
  selectionMode,
  hasClipboard,
  isometricGrid,
  activeColor,
  palette,
  lightDirection,
  onChangeMode,
  onNudge,
  onFlipH,
  onFlipV,
  onRotateCCW,
  onRotateCW,
  onCopy,
  onCut,
  onPaste,
  onClearClipboard,
  onErase,
  onOutline,
  onOpenColorSwap,
  onShadowPreviewChange,
  onApplyShadow,
  onSaveToFile,
  onSaveToSpriteLibrary,
  onCommitAndClose,
  onCancelSelection,
}) => {
  const [isoStep, setIsoStep] = useState(isometricGrid);
  const [subPanel, setSubPanel] = useState<'none' | 'sprite' | 'outline' | 'shadow'>('none');
  const [spriteName, setSpriteName] = useState('');

  // Outline state
  const [outlineThickness, setOutlineThickness] = useState<1 | 2>(1);
  const [outlineColor, setOutlineColor] = useState<string>('#111114');

  // Shadow state
  const [shadowCfg, setShadowCfg] = useState<SelectionShadowConfig>({
    lightDirection,
    distance: 4,
    opacityPct: 45,
  });

  useEffect(() => {
    if (subPanel === 'shadow') {
      onShadowPreviewChange(shadowCfg);
    } else {
      onShadowPreviewChange(null);
    }
  }, [subPanel, shadowCfg, onShadowPreviewChange]);

  useEffect(() => {
    return () => onShadowPreviewChange(null);
  }, [onShadowPreviewChange]);

  const stepX = isoStep ? 2 : 1;
  const stepY = 1;

  const handleSaveSprite = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveToSpriteLibrary(
      spriteName.trim() || `Sprite ${selection.width}x${selection.height}`
    );
    setSpriteName('');
    setSubPanel('none');
  };

  const outlineColors = Array.from(
    new Set(['#111114', '#FFFFFF', activeColor, ...palette.slice(0, 6)])
  );

  return (
    <div className="mx-auto w-full max-w-2xl px-2 pb-1">
      <div className="rounded-2xl bg-[#15171c] border border-white/15 p-2 shadow-xl flex flex-col gap-1.5">
        {/* Top Row: Mode Toggle + Dimensions + Nudge + Done */}
        <div className="flex items-center justify-between gap-1.5 flex-wrap">
          <div className="flex items-center gap-1">
            {/* Adjust Bounds vs Active Pixels */}
            <div className="flex items-center p-0.5 rounded-lg bg-[#0d0e11] border border-white/10">
              <button
                type="button"
                onClick={() => onChangeMode('bounds')}
                className={`h-7 px-2 rounded-md text-[11px] font-semibold flex items-center gap-1 transition ${
                  selectionMode === 'bounds'
                    ? 'bg-[#38bdf8] text-[#0d0e11]'
                    : 'text-[#98a0ad] hover:text-white'
                }`}
                title="Adjust selection frame without moving pixels"
              >
                <BoxSelect className="w-3 h-3" />
                <span>Bounds</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('pixels')}
                className={`h-7 px-2 rounded-md text-[11px] font-semibold flex items-center gap-1 transition ${
                  selectionMode === 'pixels'
                    ? 'bg-[#a3e635] text-[#0d0e11]'
                    : 'text-[#98a0ad] hover:text-white'
                }`}
                title="Transform pixels inside selection"
              >
                <Move className="w-3 h-3" />
                <span>Pixels</span>
              </button>
            </div>

            <span className="text-[11px] font-mono tabular-nums text-[#cbd5e1] px-1">
              {selection.width}×{selection.height}
            </span>

            <button
              type="button"
              onClick={() => setIsoStep((v) => !v)}
              className={`h-7 px-1.5 rounded-md text-[10px] font-semibold border ${
                isoStep
                  ? 'bg-[#a3e635]/15 border-[#a3e635]/50 text-[#a3e635]'
                  : 'bg-[#1c1f26] border-white/10 text-[#98a0ad]'
              }`}
              title="Toggle 2:1 isometric step"
            >
              {isoStep ? '2:1' : '1px'}
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onNudge(-stepX, 0)}
              className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center active:bg-[#a3e635] active:text-[#0d0e11]"
              aria-label="Nudge left"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNudge(0, -stepY)}
              className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center active:bg-[#a3e635] active:text-[#0d0e11]"
              aria-label="Nudge up"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNudge(0, stepY)}
              className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center active:bg-[#a3e635] active:text-[#0d0e11]"
              aria-label="Nudge down"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNudge(stepX, 0)}
              className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center active:bg-[#a3e635] active:text-[#0d0e11]"
              aria-label="Nudge right"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onCommitAndClose}
              className="h-8 px-2.5 rounded-lg bg-[#a3e635] text-[#0d0e11] text-xs font-bold flex items-center gap-1 ml-0.5"
              aria-label="Apply selection"
              title="Apply"
            >
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Done</span>
            </button>
            <button
              type="button"
              onClick={onCancelSelection}
              className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#98a0ad] flex items-center justify-center hover:text-white"
              aria-label="Deselect"
              title="Deselect"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Actions Strip */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={onFlipH}
            className="min-w-[36px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Flip Horizontal"
            aria-label="Flip Horizontal"
          >
            <FlipHorizontal className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onFlipV}
            className="min-w-[36px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Flip Vertical"
            aria-label="Flip Vertical"
          >
            <FlipVertical className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRotateCCW}
            className="min-w-[36px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Rotate 90° Left"
            aria-label="Rotate 90° Left"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRotateCW}
            className="min-w-[36px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Rotate 90° Right"
            aria-label="Rotate 90° Right"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="min-w-[36px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Copy"
            aria-label="Copy"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onCut}
            className="min-w-[36px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Cut"
            aria-label="Cut"
          >
            <Scissors className="w-4 h-4" />
          </button>
          {hasClipboard && (
            <div className="flex items-center rounded-lg bg-[#a3e635]/15 border border-[#a3e635]/40 overflow-hidden shrink-0">
              <button
                type="button"
                onClick={onPaste}
                className="h-9 px-2 text-xs font-semibold text-[#a3e635] flex items-center gap-1"
                title="Paste"
                aria-label="Paste"
              >
                <Clipboard className="w-3.5 h-3.5" />
                <span>Paste</span>
              </button>
              <button
                type="button"
                onClick={onClearClipboard}
                className="w-7 h-9 flex items-center justify-center text-[#98a0ad] hover:text-white border-l border-[#a3e635]/20"
                title="Clear Clipboard"
                aria-label="Clear Clipboard"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onErase}
            className="min-w-[36px] h-9 px-2 rounded-lg bg-[#1c1f26] text-rose-400 flex items-center justify-center hover:bg-rose-500/15"
            title="Erase Inside Selection"
            aria-label="Erase Inside Selection"
          >
            <Eraser className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-white/10 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={() => setSubPanel((p) => (p === 'outline' ? 'none' : 'outline'))}
            className={`h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1 shrink-0 ${
              subPanel === 'outline'
                ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11] font-bold'
                : 'bg-[#1c1f26] border-white/10 text-[#f2f4f7]'
            }`}
            title="Outline Selection"
          >
            <SquareDashedBottom className="w-3.5 h-3.5" />
            <span>Outline</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSubPanel('none');
              onOpenColorSwap();
            }}
            className="h-9 px-2.5 rounded-lg bg-[#1c1f26] border border-white/10 text-xs font-medium text-[#f2f4f7] flex items-center gap-1 shrink-0 hover:border-[#a3e635]/60"
            title="Color Swap Inside Selection"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>Color Swap</span>
          </button>

          <button
            type="button"
            onClick={() => setSubPanel((p) => (p === 'shadow' ? 'none' : 'shadow'))}
            className={`h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1 shrink-0 ${
              subPanel === 'shadow'
                ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11] font-bold'
                : 'bg-[#1c1f26] border-white/10 text-[#f2f4f7]'
            }`}
            title="Add Cast Shadow"
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Shadow</span>
          </button>

          <button
            type="button"
            onClick={onSaveToFile}
            className="h-9 px-2.5 rounded-lg bg-[#1c1f26] border border-white/10 text-xs font-medium text-[#f2f4f7] flex items-center gap-1 shrink-0 hover:border-white/25"
            title="Save Selection to File"
          >
            <Download className="w-3.5 h-3.5 text-[#a3e635]" />
            <span>File</span>
          </button>

          <button
            type="button"
            onClick={() => setSubPanel((p) => (p === 'sprite' ? 'none' : 'sprite'))}
            className={`h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1 shrink-0 ${
              subPanel === 'sprite'
                ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11] font-bold'
                : 'bg-[#1c1f26] border-white/10 text-[#f2f4f7]'
            }`}
            title="Save Selection to Sprite Library"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>Sprite</span>
          </button>
        </div>

        {/* Sub-Panel: Outline */}
        {subPanel === 'outline' && (
          <div className="pt-1.5 border-t border-white/10 flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              {([1, 2] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setOutlineThickness(w)}
                  className={`h-8 px-2.5 rounded-lg text-xs font-mono font-semibold ${
                    outlineThickness === w
                      ? 'bg-[#a3e635] text-[#0d0e11]'
                      : 'bg-[#1c1f26] text-[#cbd5e1]'
                  }`}
                >
                  {w}px
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0">
              {outlineColors.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setOutlineColor(hex)}
                  className={`w-6 h-6 rounded-md border shrink-0 ${
                    outlineColor.toUpperCase() === hex.toUpperCase()
                      ? 'ring-2 ring-[#a3e635] border-white'
                      : 'border-white/20'
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Outline color ${hex}`}
                />
              ))}
              <label
                className="w-6 h-6 rounded-md border border-white/25 shrink-0 cursor-pointer overflow-hidden relative flex items-center justify-center bg-[#1c1f26]"
                title="Custom outline color"
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-white/40"
                  style={{ backgroundColor: outlineColor }}
                />
                <input
                  type="color"
                  value={outlineColor.slice(0, 7)}
                  onChange={(e) => setOutlineColor(e.target.value.toUpperCase())}
                  className="sr-only"
                  aria-label="Pick custom outline color"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => {
                onOutline(outlineThickness, outlineColor);
                setSubPanel('none');
              }}
              className="h-8 px-3 rounded-lg bg-[#a3e635] text-[#0d0e11] text-xs font-bold shrink-0"
            >
              Apply
            </button>
          </div>
        )}

        {/* Sub-Panel: Live Shadow Preview */}
        {subPanel === 'shadow' && (
          <div className="pt-1.5 border-t border-white/10 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                {LIGHT_DIRS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() =>
                      setShadowCfg((c) => ({ ...c, lightDirection: d.id }))
                    }
                    className={`h-7 px-2 rounded-md text-[11px] font-semibold ${
                      shadowCfg.lightDirection === d.id
                        ? 'bg-[#a3e635] text-[#0d0e11]'
                        : 'bg-[#1c1f26] text-[#cbd5e1]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  onApplyShadow(shadowCfg);
                  setSubPanel('none');
                }}
                className="h-8 px-3 rounded-lg bg-[#a3e635] text-[#0d0e11] text-xs font-bold"
              >
                Apply Shadow
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-[11px] text-[#98a0ad]">
              <label className="flex items-center gap-2">
                <span className="shrink-0 tabular-nums">Offset {shadowCfg.distance}px</span>
                <input
                  type="range"
                  min={1}
                  max={12}
                  value={shadowCfg.distance}
                  onChange={(e) =>
                    setShadowCfg((c) => ({ ...c, distance: Number(e.target.value) }))
                  }
                  className="w-full accent-[#a3e635]"
                />
              </label>
              <label className="flex items-center gap-2">
                <span className="shrink-0 tabular-nums">Alpha {shadowCfg.opacityPct}%</span>
                <input
                  type="range"
                  min={20}
                  max={80}
                  step={5}
                  value={shadowCfg.opacityPct}
                  onChange={(e) =>
                    setShadowCfg((c) => ({ ...c, opacityPct: Number(e.target.value) }))
                  }
                  className="w-full accent-[#a3e635]"
                />
              </label>
            </div>
          </div>
        )}

        {/* Sub-Panel: Save Sprite Name */}
        {subPanel === 'sprite' && (
          <form onSubmit={handleSaveSprite} className="flex items-center gap-1.5 pt-1 border-t border-white/10">
            <input
              type="text"
              value={spriteName}
              onChange={(e) => setSpriteName(e.target.value)}
              placeholder={`Sprite ${selection.width}x${selection.height}`}
              autoFocus
              className="flex-1 h-9 px-2.5 rounded-lg bg-[#0d0e11] border border-[#a3e635]/60 text-xs text-white focus:outline-none"
            />
            <button
              type="submit"
              className="h-9 px-3 rounded-lg bg-[#a3e635] text-[#0d0e11] text-xs font-bold"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setSubPanel('none')}
              className="h-9 px-2.5 rounded-lg bg-[#1c1f26] text-xs text-[#98a0ad]"
            >
              Cancel
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
