import React, { useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, RotateCcw } from 'lucide-react';
import { DEFAULT_TOOL_ORDER } from '../core/storage';
import { AppSettings, LightDirection, ToolId } from '../core/types';
import { getToolDef } from '../tools/toolRegistry';
import { ToolIcon } from './Icons';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onBack: () => void;
}

const LIGHT_DIRECTIONS: { id: LightDirection; label: string }[] = [
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onBack,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);

  const moveTool = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= settings.toolOrder.length) return;
    const nextOrder = [...settings.toolOrder];
    const [item] = nextOrder.splice(index, 1);
    nextOrder.splice(target, 0, item);
    onUpdateSettings({ ...settings, toolOrder: nextOrder });
    setSelectedSlot(target);
  };

  const swapOrSelect = (index: number) => {
    if (selectedSlot === null) {
      setSelectedSlot(index);
      return;
    }
    if (selectedSlot === index) {
      setSelectedSlot(null);
      return;
    }
    const nextOrder = [...settings.toolOrder];
    const tmp = nextOrder[selectedSlot];
    nextOrder[selectedSlot] = nextOrder[index];
    nextOrder[index] = tmp;
    onUpdateSettings({ ...settings, toolOrder: nextOrder });
    setSelectedSlot(null);
  };

  const resetOrder = () => {
    onUpdateSettings({ ...settings, toolOrder: [...DEFAULT_TOOL_ORDER] });
    setSelectedSlot(null);
  };

  const toggleSetting = (
    key: 'defaultIsoGrid' | 'defaultPixelGrid' | 'pushCursorMode' | 'pixelPerfect' | 'autoShade'
  ) => {
    onUpdateSettings({ ...settings, [key]: !settings[key] });
  };

  // Split preview into 2 dock rows of 6 tools
  const row1 = settings.toolOrder.slice(0, 6);
  const row2 = settings.toolOrder.slice(6, 12);

  return (
    <div className="min-h-full w-full bg-[#0d0e11] text-[#f2f4f7] flex flex-col">
      <header className="sticky top-0 z-30 bg-[#0d0e11]/90 backdrop-blur-md border-b border-white/10">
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
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-5 pb-12 flex flex-col gap-6">
        {/* Editor Preferences */}
        <section className="rounded-2xl bg-[#15171c] border border-white/10 p-4 flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-[#f2f4f7] mb-1">Workspace Defaults</h2>

          {[
            {
              key: 'defaultIsoGrid' as const,
              label: '2:1 Isometric Grid',
              val: settings.defaultIsoGrid,
            },
            {
              key: 'defaultPixelGrid' as const,
              label: 'Pixel Grid Overlay',
              val: settings.defaultPixelGrid,
            },
            {
              key: 'pushCursorMode' as const,
              label: 'Trackpad Cursor (PUSH)',
              val: settings.pushCursorMode,
            },
            {
              key: 'pixelPerfect' as const,
              label: 'Pixel-Perfect Pencil',
              val: settings.pixelPerfect,
            },
            {
              key: 'autoShade' as const,
              label: 'Auto-Shade Isometric',
              val: settings.autoShade,
            },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => toggleSetting(item.key)}
              className="min-h-[48px] px-3 py-2 rounded-xl bg-[#0d0e11] border border-white/10 flex items-center justify-between gap-3 hover:border-white/20 transition"
            >
              <span className="text-sm text-[#e2e8f0]">{item.label}</span>
              <span
                className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                  item.val ? 'bg-[#a3e635] justify-end' : 'bg-[#2a2e39] justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-[#0d0e11]" />
              </span>
            </button>
          ))}

          <div className="pt-2 flex flex-col gap-2">
            <span className="text-xs font-medium text-[#98a0ad]">Light Direction</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {LIGHT_DIRECTIONS.map((dir) => (
                <button
                  key={dir.id}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, lightDirection: dir.id })}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold transition ${
                    settings.lightDirection === dir.id
                      ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                      : 'bg-[#0d0e11] border-white/10 text-[#cbd5e1] hover:border-white/25'
                  }`}
                >
                  {dir.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Reorder Tools */}
        <section className="rounded-2xl bg-[#15171c] border border-white/10 p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#f2f4f7]">Reorder Tools</h2>
              <p className="text-xs text-[#98a0ad] mt-0.5">
                Tap two tools to swap or use arrows
              </p>
            </div>
            <button
              type="button"
              onClick={resetOrder}
              className="min-h-[40px] px-3 rounded-xl bg-[#1c1f26] border border-white/10 text-xs font-medium text-[#cbd5e1] hover:text-white flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          {/* Live 2-Row Dock Preview */}
          <div className="rounded-xl bg-[#0d0e11] border border-white/10 p-2.5 flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-[#6f7785] px-1">Dock Preview</span>
            {[row1, row2].map((row, rIdx) => (
              <div key={rIdx} className="grid grid-cols-6 gap-1.5">
                {row.map((toolId, cIdx) => {
                  const globalIdx = rIdx * 6 + cIdx;
                  const isSel = selectedSlot === globalIdx;
                  const def = getToolDef(toolId);
                  return (
                    <button
                      key={toolId}
                      type="button"
                      onClick={() => swapOrSelect(globalIdx)}
                      className={`min-h-[46px] rounded-lg border flex flex-col items-center justify-center gap-0.5 transition ${
                        isSel
                          ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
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

          {/* Ordered List with Up/Down controls */}
          <div className="flex flex-col gap-1.5">
            {settings.toolOrder.map((toolId: ToolId, idx: number) => {
              const def = getToolDef(toolId);
              const isSel = selectedSlot === idx;
              const rowNum = idx < 6 ? 'Row 1' : 'Row 2';
              return (
                <div
                  key={toolId}
                  className={`min-h-[48px] px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2 transition ${
                    isSel
                      ? 'bg-[#a3e635]/15 border-[#a3e635]'
                      : 'bg-[#0d0e11] border-white/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => swapOrSelect(idx)}
                    className="flex items-center gap-3 flex-1 text-left min-h-[40px]"
                  >
                    <span className="text-xs font-mono tabular-nums text-[#6f7785] w-5">
                      {idx + 1}
                    </span>
                    <ToolIcon id={toolId} className="w-4 h-4 text-[#a3e635]" />
                    <span className="text-sm font-medium text-[#f2f4f7]">{def.label}</span>
                    <span className="text-xs text-[#6f7785] ml-auto">{rowNum}</span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveTool(idx, -1)}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-[#1c1f26] text-[#cbd5e1] disabled:opacity-30 hover:text-white"
                      aria-label={`Move ${def.label} up`}
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === settings.toolOrder.length - 1}
                      onClick={() => moveTool(idx, 1)}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-[#1c1f26] text-[#cbd5e1] disabled:opacity-30 hover:text-white"
                      aria-label={`Move ${def.label} down`}
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
};
