import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookmarkPlus,
  Check,
  Clipboard,
  Copy,
  Download,
  FlipHorizontal,
  FlipVertical,
  RotateCcw,
  RotateCw,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import { SelectionState } from '../core/types';

interface SelectionActionBarProps {
  selection: SelectionState;
  hasClipboard: boolean;
  isometricGrid: boolean;
  onNudge: (dx: number, dy: number) => void;
  onFlipH: () => void;
  onFlipV: () => void;
  onRotateCCW: () => void;
  onRotateCW: () => void;
  onCopy: () => void;
  onCut: () => void;
  onPaste: () => void;
  onClear: () => void;
  onSaveToFile: () => void;
  onSaveToSpriteLibrary: (name: string) => void;
  onCommitAndClose: () => void;
  onCancelSelection: () => void;
}

export const SelectionActionBar: React.FC<SelectionActionBarProps> = ({
  selection,
  hasClipboard,
  isometricGrid,
  onNudge,
  onFlipH,
  onFlipV,
  onRotateCCW,
  onRotateCW,
  onCopy,
  onCut,
  onPaste,
  onClear,
  onSaveToFile,
  onSaveToSpriteLibrary,
  onCommitAndClose,
  onCancelSelection,
}) => {
  const [isoStep, setIsoStep] = useState(isometricGrid);
  const [namingSprite, setNamingSprite] = useState(false);
  const [spriteName, setSpriteName] = useState('');

  const stepX = isoStep ? 2 : 1;
  const stepY = 1;

  const handleSaveSprite = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveToSpriteLibrary(
      spriteName.trim() || `Sprite ${selection.width}x${selection.height}`
    );
    setSpriteName('');
    setNamingSprite(false);
  };

  return (
    <div className="mx-auto w-full max-w-xl px-2 pb-1.5 z-20">
      <div className="rounded-2xl bg-[#15171c]/95 backdrop-blur-md border border-white/15 p-2 shadow-2xl flex flex-col gap-1.5">
        {/* Info + Nudge + Commit Row */}
        <div className="flex items-center justify-between gap-1.5 flex-wrap">
          <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#cbd5e1] px-1.5">
            <span>
              {selection.width}×{selection.height}
            </span>
            <button
              type="button"
              onClick={() => setIsoStep((v) => !v)}
              className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold border ${
                isoStep
                  ? 'bg-[#a3e635]/15 border-[#a3e635]/50 text-[#a3e635]'
                  : 'bg-[#1c1f26] border-white/10 text-[#98a0ad]'
              }`}
              title="Toggle 2:1 isometric nudge step"
            >
              {isoStep ? '2:1 Step' : '1px Step'}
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
              className="h-8 px-2.5 rounded-lg bg-[#a3e635] text-[#0d0e11] text-xs font-bold flex items-center gap-1 ml-1"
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

        {/* Transform / Clipboard / Save Actions */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={onFlipH}
            className="min-w-[38px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Flip Horizontal"
            aria-label="Flip Horizontal"
          >
            <FlipHorizontal className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onFlipV}
            className="min-w-[38px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Flip Vertical"
            aria-label="Flip Vertical"
          >
            <FlipVertical className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRotateCCW}
            className="min-w-[38px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Rotate 90° Left"
            aria-label="Rotate 90° Left"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRotateCW}
            className="min-w-[38px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Rotate 90° Right"
            aria-label="Rotate 90° Right"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="min-w-[38px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Copy"
            aria-label="Copy"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onCut}
            className="min-w-[38px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#e2e8f0] flex items-center justify-center hover:bg-[#252932]"
            title="Cut"
            aria-label="Cut"
          >
            <Scissors className="w-4 h-4" />
          </button>
          {hasClipboard && (
            <button
              type="button"
              onClick={onPaste}
              className="min-w-[38px] h-9 px-2 rounded-lg bg-[#1c1f26] text-[#a3e635] flex items-center justify-center hover:bg-[#252932]"
              title="Paste"
              aria-label="Paste"
            >
              <Clipboard className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClear}
            className="min-w-[38px] h-9 px-2 rounded-lg bg-[#1c1f26] text-rose-400 flex items-center justify-center hover:bg-rose-500/15"
            title="Delete Selection Pixels"
            aria-label="Delete Selection Pixels"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-white/10 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={onSaveToFile}
            className="h-9 px-2.5 rounded-lg bg-[#1c1f26] border border-white/10 text-xs font-medium text-[#f2f4f7] flex items-center gap-1.5 shrink-0 hover:border-white/25"
            title="Save Selection to File"
          >
            <Download className="w-3.5 h-3.5 text-[#a3e635]" />
            <span>File</span>
          </button>
          <button
            type="button"
            onClick={() => setNamingSprite((v) => !v)}
            className="h-9 px-2.5 rounded-lg bg-[#1c1f26] border border-white/10 text-xs font-medium text-[#f2f4f7] flex items-center gap-1.5 shrink-0 hover:border-white/25"
            title="Save Selection to Sprite Library"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-[#a3e635]" />
            <span>Sprite</span>
          </button>
        </div>

        {/* Inline Sprite Name Form */}
        {namingSprite && (
          <form onSubmit={handleSaveSprite} className="flex items-center gap-1.5 pt-1">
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
              onClick={() => setNamingSprite(false)}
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
