import React, { useEffect, useRef, useState } from 'react';
import { Hash, Plus } from 'lucide-react';
import { getContrastDotColor, getSwatchShades } from '../core/isometric';

interface TopPaletteBarProps {
  palette: string[];
  activeColor: string;
  onSelectColor: (hex: string) => void;
  onOpenColorModal: (tab: 'picker' | 'bulk') => void;
}

export const TopPaletteBar: React.FC<TopPaletteBarProps> = ({
  palette,
  activeColor,
  onSelectColor,
  onOpenColorModal,
}) => {
  const [shadeMenu, setShadeMenu] = useState<{
    baseHex: string;
    shades: string[];
    anchorLeft: number;
    anchorTop: number;
  } | null>(null);

  const lastTapRef = useRef<{ hex: string; time: number } | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!shadeMenu) return;
    const handleOutside = (e: PointerEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShadeMenu(null);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [shadeMenu]);

  const openShadeDropdown = (hex: string, btn: HTMLButtonElement) => {
    const rect = btn.getBoundingClientRect();
    const shades = getSwatchShades(hex, 3);
    const estWidth = shades.length * 30 + 16;
    const left = Math.max(8, Math.min(window.innerWidth - estWidth - 8, rect.left + rect.width / 2 - estWidth / 2));
    setShadeMenu({
      baseHex: hex,
      shades,
      anchorLeft: left,
      anchorTop: rect.bottom + 6,
    });
  };

  const handleSwatchTap = (hex: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && prev.hex === hex && now - prev.time < 360) {
      lastTapRef.current = null;
      openShadeDropdown(hex, e.currentTarget);
      return;
    }
    lastTapRef.current = { hex, time: now };
    onSelectColor(hex);
  };

  const halfPal = Math.ceil(palette.length / 2);
  const row1 = palette.slice(0, halfPal);
  const row2 = palette.slice(halfPal);

  return (
    <header className="shrink-0 bg-[#12141a] border-b border-white/10 z-30">
      <div className="px-2 py-1.5 flex items-center gap-1.5">
        <div className="flex-1 flex flex-col gap-1 overflow-x-auto no-scrollbar">
          {[row1, row2].map((row, rIdx) => (
            <div key={rIdx} className="flex items-center gap-1">
              {row.map((hex) => {
                const isActive = activeColor.toUpperCase() === hex.toUpperCase();
                const dotColor = getContrastDotColor(hex);
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={(e) => handleSwatchTap(hex, e)}
                    onDoubleClick={(e) => openShadeDropdown(hex, e.currentTarget)}
                    className="w-7 h-6 shrink-0 rounded-md relative flex items-center justify-center border border-white/12 transition-transform active:scale-95"
                    style={{ backgroundColor: hex }}
                    aria-label={`Color ${hex}`}
                    title={`${hex} (double-tap for shades)`}
                  >
                    {isActive && (
                      <span
                        className="w-2 h-2 rounded-full pointer-events-none"
                        style={{ backgroundColor: dotColor }}
                      />
                    )}
                  </button>
                );
              })}
              {rIdx === 1 && (
                <button
                  type="button"
                  onClick={() => onOpenColorModal('picker')}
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
          onClick={() => onOpenColorModal('bulk')}
          className="h-[52px] px-2.5 shrink-0 rounded-xl bg-[#1c1f26] border border-white/10 text-[#cbd5e1] hover:text-white flex flex-col items-center justify-center gap-0.5"
          title="Bulk Hex Import"
          aria-label="Bulk Hex Import"
        >
          <Hash className="w-4 h-4 text-[#a3e635]" />
          <span className="text-[10px] font-semibold">Hex</span>
        </button>
      </div>

      {/* Double-Tap Shade Dropdown */}
      {shadeMenu && (
        <div
          ref={dropdownRef}
          style={{ left: shadeMenu.anchorLeft, top: shadeMenu.anchorTop }}
          className="fixed z-50 p-1.5 rounded-xl bg-[#15171c]/98 backdrop-blur-md border border-white/20 shadow-2xl flex items-center gap-1"
        >
          {shadeMenu.shades.map((shade, idx) => {
            const isCenter = idx === Math.floor(shadeMenu.shades.length / 2);
            const dotColor = getContrastDotColor(shade);
            return (
              <button
                key={`${shade}-${idx}`}
                type="button"
                onClick={() => {
                  onSelectColor(shade);
                  setShadeMenu(null);
                }}
                className={`w-7 h-7 rounded-lg flex items-center justify-center border transition-transform hover:scale-105 ${
                  isCenter ? 'border-white/50' : 'border-white/15'
                }`}
                style={{ backgroundColor: shade }}
                title={shade}
                aria-label={`Shade ${shade}`}
              >
                {isCenter && (
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: dotColor }}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
