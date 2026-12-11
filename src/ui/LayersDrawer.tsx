import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Merge,
  Plus,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { bufferToDataUrl } from '../core/pixelBuffer';
import { Layer, LightDirection } from '../core/types';

interface LayersDrawerProps {
  layers: Layer[];
  activeLayerId: string;
  width: number;
  height: number;
  lightDirection: LightDirection;
  autoShade: boolean;
  castShadow: boolean;
  onSelectLayer: (id: string) => void;
  onCreateLayer: () => void;
  onToggleVisible: (id: string) => void;
  onChangeOpacity: (id: string, opacity: number) => void;
  onMoveLayer: (id: string, delta: number) => void;
  onDuplicateLayer: (id: string) => void;
  onMergeDown: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onChangeLightDirection: (dir: LightDirection) => void;
  onToggleAutoShade: () => void;
  onToggleCastShadow: () => void;
  onApplyGroundShadow: () => void;
  onClose: () => void;
}

const LIGHT_DIRS: { id: LightDirection; label: string }[] = [
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-left', label: 'Bot Left' },
  { id: 'bottom-right', label: 'Bot Right' },
];

export const LayersDrawer: React.FC<LayersDrawerProps> = ({
  layers,
  activeLayerId,
  width,
  height,
  lightDirection,
  autoShade,
  castShadow,
  onSelectLayer,
  onCreateLayer,
  onToggleVisible,
  onChangeOpacity,
  onMoveLayer,
  onDuplicateLayer,
  onMergeDown,
  onDeleteLayer,
  onChangeLightDirection,
  onToggleAutoShade,
  onToggleCastShadow,
  onApplyGroundShadow,
  onClose,
}) => {
  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#15171c] border border-white/10 p-4 pb-6 sm:p-5 flex flex-col gap-4 max-h-[88vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#a3e635]" />
            <h2 className="text-base font-semibold text-[#f2f4f7]">Layers & Light</h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onCreateLayer}
              className="min-h-[38px] px-3 rounded-xl bg-[#a3e635] text-[#0d0e11] text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-[#1c1f26] text-[#cbd5e1]"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Layer List (top-most layer shown first) */}
        <div className="flex flex-col gap-2">
          {[...layers].reverse().map((layer) => {
            const isActive = layer.id === activeLayerId;
            const thumb = bufferToDataUrl(layer.data, width, height, 1);
            const actualIdx = layers.findIndex((l) => l.id === layer.id);
            return (
              <div
                key={layer.id}
                className={`p-2.5 rounded-xl border flex items-center gap-2.5 transition ${
                  isActive
                    ? 'bg-[#a3e635]/12 border-[#a3e635]'
                    : 'bg-[#0d0e11] border-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleVisible(layer.id)}
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg bg-[#1c1f26] text-[#cbd5e1]"
                  aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
                >
                  {layer.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 opacity-40" />}
                </button>

                <button
                  type="button"
                  onClick={() => onSelectLayer(layer.id)}
                  className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#15171c] border border-white/10 shrink-0 flex items-center justify-center p-0.5 overflow-hidden">
                    <img src={thumb} alt={layer.name} className="max-w-full max-h-full pixelated" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#f2f4f7] truncate">{layer.name}</div>
                    <div className="text-[11px] text-[#98a0ad] tabular-nums">{layer.opacity}%</div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={actualIdx === layers.length - 1}
                    onClick={() => onMoveLayer(layer.id, 1)}
                    className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg bg-[#1c1f26] text-[#cbd5e1] disabled:opacity-30"
                    aria-label="Move layer up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={actualIdx === 0}
                    onClick={() => onMoveLayer(layer.id, -1)}
                    className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg bg-[#1c1f26] text-[#cbd5e1] disabled:opacity-30"
                    aria-label="Move layer down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Active Layer Controls */}
        {activeLayer && (
          <div className="p-3 rounded-xl bg-[#0d0e11] border border-white/10 flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs text-[#98a0ad]">
              <span>Opacity ({activeLayer.name})</span>
              <span className="font-mono tabular-nums">{activeLayer.opacity}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={activeLayer.opacity}
              onChange={(e) => onChangeOpacity(activeLayer.id, Number(e.target.value))}
              className="w-full accent-[#a3e635]"
            />
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onDuplicateLayer(activeLayer.id)}
                className="min-h-[38px] rounded-lg bg-[#1c1f26] text-xs font-medium text-[#e2e8f0] flex items-center justify-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Clone</span>
              </button>
              <button
                type="button"
                disabled={layers.findIndex((l) => l.id === activeLayer.id) === 0}
                onClick={() => onMergeDown(activeLayer.id)}
                className="min-h-[38px] rounded-lg bg-[#1c1f26] text-xs font-medium text-[#e2e8f0] flex items-center justify-center gap-1 disabled:opacity-30"
              >
                <Merge className="w-3.5 h-3.5" />
                <span>Merge</span>
              </button>
              <button
                type="button"
                disabled={layers.length <= 1}
                onClick={() => onDeleteLayer(activeLayer.id)}
                className="min-h-[38px] rounded-lg bg-rose-500/15 text-xs font-medium text-rose-400 flex items-center justify-center gap-1 disabled:opacity-30"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        )}

        {/* Isometric Light & Cast Shadow Helper */}
        <div className="p-3 rounded-xl bg-[#0d0e11] border border-white/10 flex flex-col gap-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#f2f4f7]">
            <Sun className="w-4 h-4 text-[#a3e635]" />
            <span>Isometric Lighting</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {LIGHT_DIRS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onChangeLightDirection(d.id)}
                className={`min-h-[36px] rounded-lg border text-[11px] font-semibold transition ${
                  lightDirection === d.id
                    ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                    : 'bg-[#1c1f26] border-white/10 text-[#cbd5e1]'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onToggleAutoShade}
              className={`min-h-[38px] rounded-lg border text-xs font-medium ${
                autoShade
                  ? 'bg-[#a3e635]/15 border-[#a3e635] text-[#a3e635]'
                  : 'bg-[#1c1f26] border-white/10 text-[#98a0ad]'
              }`}
            >
              Auto-Shade: {autoShade ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              onClick={onToggleCastShadow}
              className={`min-h-[38px] rounded-lg border text-xs font-medium ${
                castShadow
                  ? 'bg-[#a3e635]/15 border-[#a3e635] text-[#a3e635]'
                  : 'bg-[#1c1f26] border-white/10 text-[#98a0ad]'
              }`}
            >
              Cube Shadow: {castShadow ? 'On' : 'Off'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              onApplyGroundShadow();
              onClose();
            }}
            className="min-h-[40px] rounded-lg bg-[#1c1f26] border border-white/10 text-xs font-semibold text-[#e2e8f0] hover:border-white/25"
          >
            Cast Shadow From Layer
          </button>
        </div>
      </div>
    </div>
  );
};
