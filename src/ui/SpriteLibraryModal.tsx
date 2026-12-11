import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ImagePlus, Trash2, X } from 'lucide-react';
import { bufferToDataUrl } from '../core/pixelBuffer';
import { BUILTIN_SPRITES } from '../core/starterSprites';
import { deleteUserSprite, getAllUserSprites, saveUserSprite } from '../core/storage';
import { SpriteItem } from '../core/types';

interface SpriteLibraryModalProps {
  onInsertSprite: (sprite: SpriteItem) => void;
  onClose: () => void;
}

export const SpriteLibraryModal: React.FC<SpriteLibraryModalProps> = ({
  onInsertSprite,
  onClose,
}) => {
  const [userSprites, setUserSprites] = useState<SpriteItem[]>([]);
  const [collection, setCollection] = useState<'all' | 'user' | 'starter'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    getAllUserSprites().then((items) => {
      setUserSprites(items);
      if (items.length > 0) {
        setSelectedId(items[0].id);
      } else if (BUILTIN_SPRITES.length > 0) {
        setSelectedId(BUILTIN_SPRITES[0].id);
      }
    });
  }, []);

  const displayedSprites = useMemo(() => {
    if (collection === 'user') return userSprites;
    if (collection === 'starter') return BUILTIN_SPRITES;
    return [...userSprites, ...BUILTIN_SPRITES];
  }, [collection, userSprites]);

  const selectedSprite = useMemo(
    () => displayedSprites.find((s) => s.id === selectedId) ?? null,
    [displayedSprites, selectedId]
  );

  const handleDelete = async (id: string) => {
    await deleteUserSprite(id);
    setUserSprites((prev) => prev.filter((s) => s.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const handleImportFromDevice = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = async () => {
      const maxDim = 128;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const sprite: SpriteItem = {
          id: `sprite-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name.replace(/\.[^.]+$/, '') || 'Imported Sprite',
          width: w,
          height: h,
          data: new Uint8ClampedArray(imgData.data),
          createdAt: Date.now(),
        };
        await saveUserSprite(sprite);
        setUserSprites((prev) => [sprite, ...prev]);
        setSelectedId(sprite.id);
        setCollection('all');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#15171c] border border-white/10 p-4 pb-6 sm:p-5 flex flex-col gap-3.5 max-h-[88vh] shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#f2f4f7]">Sprite Library</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#1c1f26] text-[#cbd5e1] hover:text-white"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="grid grid-cols-3 p-1 rounded-xl bg-[#0d0e11] border border-white/10">
          {[
            { id: 'all' as const, label: 'All' },
            { id: 'user' as const, label: `Saved (${userSprites.length})` },
            { id: 'starter' as const, label: 'Starter' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setCollection(t.id)}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
                collection === t.id ? 'bg-[#a3e635] text-[#0d0e11]' : 'text-[#98a0ad]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Grid */}
        <div className="flex-1 min-h-[200px] overflow-y-auto grid grid-cols-3 sm:grid-cols-4 gap-2.5 pr-1">
          {displayedSprites.length === 0 ? (
            <div className="col-span-full py-10 text-center text-xs text-[#98a0ad]">
              No saved sprites yet. Select an area on canvas and tap Save to Sprite Library.
            </div>
          ) : (
            displayedSprites.map((sp) => {
              const url = bufferToDataUrl(sp.data, sp.width, sp.height, 1);
              const isSelected = sp.id === selectedId;
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => setSelectedId(sp.id)}
                  className={`p-2 rounded-xl border flex flex-col items-center gap-1.5 transition ${
                    isSelected
                      ? 'bg-[#a3e635]/15 border-[#a3e635]'
                      : 'bg-[#0d0e11] border-white/10 hover:border-white/25'
                  }`}
                >
                  <div
                    className="w-16 h-16 rounded-lg flex items-center justify-center p-1 overflow-hidden"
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
            })
          )}
        </div>

        {/* Selected Details + Import from Device */}
        <div className="flex items-center justify-between gap-2 text-xs text-[#98a0ad] pt-2 border-t border-white/10">
          <span className="truncate tabular-nums">
            {selectedSprite
              ? `${selectedSprite.name} · ${selectedSprite.width}×${selectedSprite.height} px`
              : 'Select a sprite'}
          </span>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/webp,image/gif"
            onChange={handleImportFromDevice}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[38px] px-3 rounded-xl bg-[#1c1f26] border border-white/10 text-xs font-medium text-[#e2e8f0] flex items-center gap-1.5 shrink-0"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>From Device</span>
          </button>
        </div>

        {/* Bottom Actions */}
        <div className="flex items-center gap-2">
          {selectedSprite && !selectedSprite.builtIn && (
            <button
              type="button"
              onClick={() => handleDelete(selectedSprite.id)}
              className="min-w-[48px] min-h-[48px] rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-400 flex items-center justify-center"
              aria-label="Delete Sprite"
              title="Delete Sprite"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            disabled={!selectedSprite}
            onClick={() => {
              if (selectedSprite) {
                onInsertSprite(selectedSprite);
                onClose();
              }
            }}
            className="flex-1 min-h-[48px] rounded-xl bg-[#a3e635] text-[#0d0e11] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-40"
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>Add</span>
          </button>
        </div>
      </div>
    </div>
  );
};
