import React, { useEffect, useRef, useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import {
  hexToRgba,
  hsvToRgb,
  normalizeHex,
  PALETTE_PRESETS,
  parseHexPalette,
  rgbaToHex,
  rgbToHsv,
} from '../core/isometric';

interface ColorPickerModalProps {
  initialColor: string;
  palette: string[];
  initialTab?: 'picker' | 'bulk';
  onSelectColor: (hex: string) => void;
  onAddSwatch: (hex: string) => void;
  onUpdateSelectedSwatch: (oldHex: string, newHex: string) => void;
  onDeleteSwatch: (hex: string) => void;
  onBulkApply: (colors: string[], mode: 'append' | 'replace') => void;
  onClose: () => void;
}

export const ColorPickerModal: React.FC<ColorPickerModalProps> = ({
  initialColor,
  palette,
  initialTab = 'picker',
  onSelectColor,
  onAddSwatch,
  onUpdateSelectedSwatch,
  onDeleteSwatch,
  onBulkApply,
  onClose,
}) => {
  const [tab, setTab] = useState<'picker' | 'bulk'>(initialTab);

  const initRgba = hexToRgba(initialColor);
  const initHsv = rgbToHsv(initRgba.r, initRgba.g, initRgba.b);

  const [hue, setHue] = useState(initHsv.h);
  const [sat, setSat] = useState(initHsv.s);
  const [val, setVal] = useState(initHsv.v);
  const [alpha, setAlpha] = useState(initRgba.a);
  const [hexInput, setHexInput] = useState(normalizeHex(initialColor) ?? '#A3E635');
  const [bulkText, setBulkText] = useState('');
  const [bulkStatus, setBulkStatus] = useState('');

  const svRef = useRef<HTMLDivElement | null>(null);
  const draggingSv = useRef(false);

  const currentRgb = hsvToRgb(hue, sat, val);
  const currentHex = rgbaToHex({ ...currentRgb, a: alpha });

  useEffect(() => {
    setHexInput(currentHex);
  }, [currentHex]);

  const updateSvFromPointer = (clientX: number, clientY: number) => {
    const el = svRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * 100;
    const v = (1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))) * 100;
    setSat(s);
    setVal(v);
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
    }
  };

  const parsedBulk = parseHexPalette(bulkText);

  const handleBulkImport = (mode: 'append' | 'replace') => {
    if (parsedBulk.length === 0) {
      setBulkStatus('No valid hex codes found.');
      return;
    }
    onBulkApply(parsedBulk, mode);
    setBulkStatus(`Loaded ${parsedBulk.length} colors.`);
    setBulkText('');
    onClose();
  };

  const huePureHex = rgbaToHex({ ...hsvToRgb(hue, 100, 100), a: 255 });
  const isInPalette = palette.includes(initialColor);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#15171c] border border-white/10 p-4 pb-6 sm:p-5 flex flex-col gap-4 max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0d0e11] border border-white/10">
            <button
              type="button"
              onClick={() => setTab('picker')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition ${
                tab === 'picker' ? 'bg-[#a3e635] text-[#0d0e11]' : 'text-[#98a0ad]'
              }`}
            >
              Color Picker
            </button>
            <button
              type="button"
              onClick={() => setTab('bulk')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition ${
                tab === 'bulk' ? 'bg-[#a3e635] text-[#0d0e11]' : 'text-[#98a0ad]'
              }`}
            >
              Palette & Hex
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#1c1f26] text-[#cbd5e1] hover:text-white"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {tab === 'picker' ? (
          <div className="flex flex-col gap-3.5">
            {/* Saturation / Value Square */}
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
              className="relative w-full h-44 rounded-xl overflow-hidden border border-white/15 touch-none-canvas cursor-crosshair"
              style={{
                backgroundColor: huePureHex,
                backgroundImage:
                  'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
              }}
            >
              <div
                className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.8)] pointer-events-none"
                style={{
                  left: `${sat}%`,
                  top: `${100 - val}%`,
                  backgroundColor: currentHex,
                }}
              />
            </div>

            {/* Hue Slider */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs text-[#98a0ad]">
                <span>Hue</span>
                <span className="font-mono tabular-nums">{Math.round(hue)}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={359}
                value={Math.round(hue)}
                onChange={(e) => setHue(Number(e.target.value))}
                className="w-full h-3 rounded-lg appearance-none cursor-pointer"
                style={{
                  background:
                    'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)',
                }}
              />
            </div>

            {/* Alpha Slider */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs text-[#98a0ad]">
                <span>Alpha</span>
                <span className="font-mono tabular-nums">{Math.round((alpha / 255) * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={255}
                value={alpha}
                onChange={(e) => setAlpha(Number(e.target.value))}
                className="w-full h-3 rounded-lg accent-[#a3e635] bg-[#0d0e11]"
              />
            </div>

            {/* Preview + Hex Input */}
            <div className="flex items-center gap-2.5">
              <div
                className="w-11 h-11 rounded-xl border border-white/15 shrink-0"
                style={{ backgroundColor: currentHex }}
              />
              <input
                type="text"
                value={hexInput}
                onChange={(e) => handleHexChange(e.target.value)}
                placeholder="#RRGGBB"
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#0d0e11] border border-white/10 text-sm font-mono uppercase text-white focus:outline-none focus:border-[#a3e635]"
              />
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onAddSwatch(currentHex);
                  onSelectColor(currentHex);
                  onClose();
                }}
                className="min-h-[44px] px-3 rounded-xl bg-[#a3e635] text-[#0d0e11] text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Add Swatch</span>
              </button>

              {isInPalette ? (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSelectedSwatch(initialColor, currentHex);
                    onSelectColor(currentHex);
                    onClose();
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-[#1c1f26] border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 hover:border-white/25"
                >
                  <Check className="w-4 h-4 text-[#a3e635]" />
                  <span>Update Swatch</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onSelectColor(currentHex);
                    onClose();
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-[#1c1f26] border border-white/10 text-xs font-semibold text-white"
                >
                  Use Color
                </button>
              )}
            </div>

            {isInPalette && palette.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  onDeleteSwatch(initialColor);
                  onClose();
                }}
                className="min-h-[40px] rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Swatch</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Bulk Hex Importer */}
            <div className="flex flex-col gap-2">
              <label htmlFor="bulk-hex" className="text-xs font-medium text-[#cbd5e1]">
                Bulk Hex Import
              </label>
              <textarea
                id="bulk-hex"
                rows={4}
                value={bulkText}
                onChange={(e) => {
                  setBulkText(e.target.value);
                  setBulkStatus('');
                }}
                placeholder="#727627, #626261, #727272"
                className="w-full p-3 rounded-xl bg-[#0d0e11] border border-white/10 text-xs font-mono text-white placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
              />

              {parsedBulk.length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-2 rounded-xl bg-[#0d0e11] border border-white/10">
                  {parsedBulk.map((hex) => (
                    <span
                      key={hex}
                      title={hex}
                      className="w-6 h-6 rounded-md border border-white/15"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <span className="text-xs text-[#98a0ad] ml-auto self-center tabular-nums">
                    {parsedBulk.length} valid
                  </span>
                </div>
              )}

              {bulkStatus && <p className="text-xs text-rose-400">{bulkStatus}</p>}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleBulkImport('append')}
                  className="min-h-[44px] rounded-xl bg-[#a3e635] text-[#0d0e11] text-xs font-bold"
                >
                  Append Swatches
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkImport('replace')}
                  className="min-h-[44px] rounded-xl bg-[#1c1f26] border border-white/10 text-xs font-semibold text-white"
                >
                  Replace Palette
                </button>
              </div>
            </div>

            {/* Presets */}
            <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
              <span className="text-xs font-medium text-[#98a0ad]">Presets</span>
              <div className="flex flex-col gap-2">
                {PALETTE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onBulkApply(preset.colors, 'replace');
                      onClose();
                    }}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0d0e11] border border-white/10 flex items-center justify-between gap-2 hover:border-white/25 transition"
                  >
                    <span className="text-xs font-medium text-[#f2f4f7]">{preset.name}</span>
                    <div className="flex items-center gap-1">
                      {preset.colors.slice(0, 6).map((c) => (
                        <span
                          key={c}
                          className="w-4 h-4 rounded-sm border border-white/10"
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
