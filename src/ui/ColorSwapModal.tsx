import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  getContrastDotColor,
  getSwatchShades,
  hexToRgba,
  hsvToRgb,
  normalizeHex,
  rgbaToHex,
  rgbToHsv,
} from '../core/isometric';

export interface SelectionColorEntry {
  hex: string;
  count: number;
}

interface ColorSwapModalProps {
  sourceColors: SelectionColorEntry[];
  palette: string[];
  onApplySwap: (colorMap: Record<string, string>) => void;
  onClose: () => void;
}

interface DedicatedSlotPickerProps {
  valueHex: string;
  palette: string[];
  onChange: (nextHex: string) => void;
}

const DedicatedSlotPicker: React.FC<DedicatedSlotPickerProps> = ({
  valueHex,
  palette,
  onChange,
}) => {
  const initRgba = hexToRgba(valueHex);
  const initHsv = rgbToHsv(initRgba.r, initRgba.g, initRgba.b);

  const [hue, setHue] = useState(initHsv.h);
  const [sat, setSat] = useState(initHsv.s);
  const [val, setVal] = useState(initHsv.v);
  const [alpha, setAlpha] = useState(initRgba.a);
  const [hexInput, setHexInput] = useState(normalizeHex(valueHex) ?? valueHex);

  const svRef = useRef<HTMLDivElement | null>(null);
  const draggingSv = useRef(false);

  // Sync internal sliders if external swatch / reset changed valueHex
  useEffect(() => {
    const norm = normalizeHex(valueHex);
    if (!norm) return;
    const curRgb = hsvToRgb(hue, sat, val);
    const curHex = rgbaToHex({ ...curRgb, a: alpha });
    if (norm !== curHex) {
      const rgba = hexToRgba(norm);
      const hsv = rgbToHsv(rgba.r, rgba.g, rgba.b);
      setHue(hsv.h);
      setSat(hsv.s);
      setVal(hsv.v);
      setAlpha(rgba.a);
      setHexInput(norm);
    }
  }, [valueHex, hue, sat, val, alpha]);

  const emitHsv = (nextH: number, nextS: number, nextV: number, nextA: number) => {
    setHue(nextH);
    setSat(nextS);
    setVal(nextV);
    setAlpha(nextA);
    const rgb = hsvToRgb(nextH, nextS, nextV);
    const nextHex = rgbaToHex({ ...rgb, a: nextA });
    setHexInput(nextHex);
    onChange(nextHex);
  };

  const updateSvFromPointer = (clientX: number, clientY: number) => {
    const el = svRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nextS = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * 100;
    const nextV = (1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))) * 100;
    emitHsv(hue, nextS, nextV, alpha);
  };

  const handleHexChange = (raw: string) => {
    setHexInput(raw);
    const norm = normalizeHex(raw);
    if (norm) {
      const rgba = hexToRgba(norm);
      const hsv = rgbToHsv(rgba.r, rgba.g, rgba.b);
      setHue(hsv.h);
      setSat(hsv.s);
      setVal(hsv.v);
      setAlpha(rgba.a);
      onChange(norm);
    }
  };

  const huePureHex = rgbaToHex({ ...hsvToRgb(hue, 100, 100), a: 255 });
  const currentHex = rgbaToHex({ ...hsvToRgb(hue, sat, val), a: alpha });
  const shades = getSwatchShades(currentHex, 3);

  return (
    <div className="pt-2.5 mt-2 border-t border-white/10 flex flex-col gap-2.5">
      {/* Top Header Palette Swatch Strip */}
      <div className="flex flex-col gap-1">
        <span className="text-[10px] font-medium uppercase tracking-wider text-[#98a0ad]">
          Palette Swatches
        </span>
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
          {palette.map((hex) => {
            const norm = normalizeHex(hex) ?? hex;
            const active = norm === currentHex;
            return (
              <button
                key={hex}
                type="button"
                onClick={() => onChange(norm)}
                className="w-7 h-7 rounded-md border border-white/15 shrink-0 relative flex items-center justify-center transition active:scale-95"
                style={{ backgroundColor: norm }}
                title={norm}
                aria-label={`Use palette color ${norm}`}
              >
                {active && (
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: getContrastDotColor(norm) }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tone / Shade 2D Pad */}
      <div
        ref={svRef}
        onPointerDown={(e) => {
          draggingSv.current = true;
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          updateSvFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (draggingSv.current) updateSvFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingSv.current = false;
        }}
        className="relative w-full h-24 rounded-lg overflow-hidden border border-white/15 touch-none-canvas cursor-crosshair"
        style={{
          backgroundColor: huePureHex,
          backgroundImage:
            'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
        }}
      >
        <div
          className="absolute w-3.5 h-3.5 -ml-[7px] -mt-[7px] rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.8)] pointer-events-none"
          style={{
            left: `${sat}%`,
            top: `${100 - val}%`,
            backgroundColor: currentHex,
          }}
        />
      </div>

      {/* Hue, Tone (Sat), and Shade (Val) Sliders */}
      <div className="flex flex-col gap-1.5 text-[10px] text-[#98a0ad]">
        <label className="flex items-center gap-2">
          <span className="w-10 shrink-0">Hue</span>
          <input
            type="range"
            min={0}
            max={359}
            value={Math.round(hue)}
            onChange={(e) => emitHsv(Number(e.target.value), sat, val, alpha)}
            className="w-full h-2.5 rounded-md appearance-none cursor-pointer"
            style={{
              background:
                'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)',
            }}
          />
          <span className="w-8 text-right font-mono tabular-nums">{Math.round(hue)}°</span>
        </label>

        <label className="flex items-center gap-2">
          <span className="w-10 shrink-0">Tone</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(sat)}
            onChange={(e) => emitHsv(hue, Number(e.target.value), val, alpha)}
            className="w-full h-2 rounded-md accent-[#a3e635] bg-[#15171c]"
          />
          <span className="w-8 text-right font-mono tabular-nums">{Math.round(sat)}%</span>
        </label>

        <label className="flex items-center gap-2">
          <span className="w-10 shrink-0">Shade</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(val)}
            onChange={(e) => emitHsv(hue, sat, Number(e.target.value), alpha)}
            className="w-full h-2 rounded-md accent-[#38bdf8] bg-[#15171c]"
          />
          <span className="w-8 text-right font-mono tabular-nums">{Math.round(val)}%</span>
        </label>
      </div>

      {/* Quick Shade Steps + Hex Input */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1">
          {shades.map((shHex, i) => (
            <button
              key={`${shHex}-${i}`}
              type="button"
              onClick={() => onChange(shHex)}
              className="w-6 h-6 rounded-md border border-white/15 relative flex items-center justify-center"
              style={{ backgroundColor: shHex }}
              title={`Shade ${shHex}`}
              aria-label={`Select shade ${shHex}`}
            >
              {shHex === currentHex && (
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: getContrastDotColor(shHex) }}
                />
              )}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={hexInput}
          onChange={(e) => handleHexChange(e.target.value)}
          placeholder="#RRGGBB"
          className="ml-auto w-24 h-8 px-2 rounded-lg bg-[#15171c] border border-white/15 text-xs font-mono uppercase text-white focus:outline-none focus:border-[#a3e635]"
          aria-label="Replacement hex code"
        />
      </div>
    </div>
  );
};

export const ColorSwapModal: React.FC<ColorSwapModalProps> = ({
  sourceColors,
  palette,
  onApplySwap,
  onClose,
}) => {
  const [mappings, setMappings] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const c of sourceColors) {
      init[c.hex] = c.hex;
    }
    return init;
  });

  const [openPickers, setOpenPickers] = useState<Set<string>>(() =>
    sourceColors[0] ? new Set([sourceColors[0].hex]) : new Set()
  );

  const togglePicker = (srcHex: string) => {
    setOpenPickers((prev) => {
      const next = new Set(prev);
      if (next.has(srcHex)) next.delete(srcHex);
      else next.add(srcHex);
      return next;
    });
  };

  const changedCount = sourceColors.filter(
    (c) => (mappings[c.hex] ?? c.hex).toUpperCase() !== c.hex.toUpperCase()
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#15171c] border border-white/10 p-4 pb-5 sm:p-5 flex flex-col gap-3 max-h-[90vh] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[#f2f4f7]">Color Swap</h2>
            <span className="px-2 py-0.5 rounded-md bg-[#0d0e11] border border-white/10 text-[11px] font-mono tabular-nums text-[#98a0ad]">
              {sourceColors.length} {sourceColors.length === 1 ? 'color' : 'colors'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#1c1f26] text-[#cbd5e1] hover:text-white"
            aria-label="Close color swap"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two-Column Header */}
        {sourceColors.length > 0 && (
          <div className="grid grid-cols-[1fr_20px_1.25fr] items-center gap-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#98a0ad] shrink-0">
            <div className="flex items-center gap-1">
              <Lock className="w-3 h-3" />
              <span>Source (Locked)</span>
            </div>
            <div />
            <div>Replace With</div>
          </div>
        )}

        {/* Two-Column Color List */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 pr-0.5">
          {sourceColors.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#98a0ad]">
              No colored pixels found in the active selection.
            </div>
          ) : (
            sourceColors.map((entry) => {
              const targetHex = mappings[entry.hex] ?? entry.hex;
              const isChanged = targetHex.toUpperCase() !== entry.hex.toUpperCase();
              const isPickerOpen = openPickers.has(entry.hex);

              return (
                <div
                  key={entry.hex}
                  className={`rounded-xl bg-[#0d0e11] border p-2.5 transition ${
                    isChanged ? 'border-[#a3e635]/50' : 'border-white/10'
                  }`}
                >
                  <div className="grid grid-cols-[1fr_20px_1.25fr] items-center gap-2">
                    {/* Left Column: Locked Source Swatch */}
                    <div className="flex items-center gap-2 min-w-0 opacity-95 select-none">
                      <div
                        className="w-9 h-9 rounded-lg border border-white/15 shrink-0 relative flex items-center justify-center"
                        style={{ backgroundColor: entry.hex }}
                        title={`Locked source color ${entry.hex}`}
                      >
                        <Lock
                          className="w-3 h-3 opacity-75"
                          style={{ color: getContrastDotColor(entry.hex) }}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-semibold text-[#cbd5e1] truncate">
                          {entry.hex}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-[#98a0ad]">
                          {entry.count} px
                        </div>
                      </div>
                    </div>

                    <ArrowRight
                      className={`w-4 h-4 mx-auto shrink-0 ${
                        isChanged ? 'text-[#a3e635]' : 'text-[#525866]'
                      }`}
                    />

                    {/* Right Column: Replacement Target Slot */}
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => togglePicker(entry.hex)}
                        className={`flex-1 min-w-0 h-10 px-2 rounded-lg border flex items-center gap-2 transition ${
                          isPickerOpen
                            ? 'bg-[#1c1f26] border-[#a3e635]/60'
                            : 'bg-[#15171c] border-white/10 hover:border-white/25'
                        }`}
                        aria-expanded={isPickerOpen}
                        aria-label={`Edit replacement for ${entry.hex}`}
                      >
                        <span
                          className="w-6 h-6 rounded-md border border-white/20 shrink-0"
                          style={{ backgroundColor: targetHex }}
                        />
                        <span className="text-xs font-mono font-semibold text-white truncate">
                          {targetHex}
                        </span>
                        <span className="ml-auto text-[#98a0ad] shrink-0 flex items-center gap-0.5">
                          <SlidersHorizontal className="w-3 h-3" />
                          {isPickerOpen ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </span>
                      </button>

                      {isChanged && (
                        <button
                          type="button"
                          onClick={() =>
                            setMappings((m) => ({ ...m, [entry.hex]: entry.hex }))
                          }
                          className="w-8 h-10 rounded-lg bg-[#1c1f26] border border-white/10 text-[#98a0ad] hover:text-white flex items-center justify-center shrink-0"
                          title="Reset to original color"
                          aria-label={`Reset ${entry.hex}`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Per-Row Dedicated Color Picker */}
                  {isPickerOpen && (
                    <DedicatedSlotPicker
                      valueHex={targetHex}
                      palette={palette}
                      onChange={(nextHex) =>
                        setMappings((m) => ({ ...m, [entry.hex]: nextHex }))
                      }
                    />
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl bg-[#1c1f26] border border-white/10 text-xs font-semibold text-[#cbd5e1]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={changedCount === 0}
            onClick={() => onApplySwap(mappings)}
            className="min-h-[44px] rounded-xl bg-[#a3e635] text-[#0d0e11] text-xs font-bold disabled:opacity-40"
          >
            {changedCount > 0 ? `Swap (${changedCount})` : 'Swap'}
          </button>
        </div>
      </div>
    </div>
  );
};
