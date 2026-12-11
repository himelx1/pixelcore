import React, { useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import { bufferToDataUrl, exportScaledPngBlob } from '../core/pixelBuffer';
import { Project } from '../core/types';

interface ExportModalProps {
  title: string;
  defaultFilename: string;
  selectionTarget?: {
    width: number;
    height: number;
    buffer: Uint8ClampedArray;
  };
  fullSheetTarget: {
    width: number;
    height: number;
    buffer: Uint8ClampedArray;
    project: Project;
  };
  onClose: () => void;
}

const SCALES = [1, 2, 4, 8, 16];

export const ExportModal: React.FC<ExportModalProps> = ({
  title,
  defaultFilename,
  selectionTarget,
  fullSheetTarget,
  onClose,
}) => {
  const [scope, setScope] = useState<'selection' | 'sheet'>(
    selectionTarget ? 'selection' : 'sheet'
  );
  const [scale, setScale] = useState(4);
  const [format, setFormat] = useState<'png' | 'json'>('png');
  const [filename, setFilename] = useState(defaultFilename);
  const [saving, setSaving] = useState(false);

  const activeTarget =
    scope === 'selection' && selectionTarget ? selectionTarget : fullSheetTarget;

  const previewUrl = useMemo(
    () => bufferToDataUrl(activeTarget.buffer, activeTarget.width, activeTarget.height, 1),
    [activeTarget.buffer, activeTarget.width, activeTarget.height]
  );

  const handleDownload = async () => {
    setSaving(true);
    try {
      const safeName = (filename.trim() || 'pixelcore-export').replace(/[^a-zA-Z0-9_-]/g, '_');

      if (format === 'png') {
        const blob = await exportScaledPngBlob(
          activeTarget.buffer,
          activeTarget.width,
          activeTarget.height,
          scale
        );
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}_${activeTarget.width * scale}x${activeTarget.height * scale}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        const p = fullSheetTarget.project;
        const payload =
          scope === 'sheet'
            ? {
                format: 'pixelcore-v1',
                name: safeName,
                width: p.width,
                height: p.height,
                isometricGrid: p.isometricGrid,
                palette: p.palette,
                layers: p.layers.map((l) => ({
                  id: l.id,
                  name: l.name,
                  visible: l.visible,
                  opacity: l.opacity,
                  rgba: Array.from(l.data),
                })),
              }
            : {
                format: 'pixelcore-sprite-v1',
                name: safeName,
                width: activeTarget.width,
                height: activeTarget.height,
                rgba: Array.from(activeTarget.buffer),
              };
        const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#15171c] border border-white/10 p-4 pb-6 sm:p-5 flex flex-col gap-3.5 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#f2f4f7]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#1c1f26] text-[#cbd5e1] hover:text-white"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selection Only vs Full Sheet */}
        {selectionTarget && (
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0d0e11] border border-white/10">
            <button
              type="button"
              onClick={() => setScope('selection')}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
                scope === 'selection' ? 'bg-[#a3e635] text-[#0d0e11]' : 'text-[#98a0ad]'
              }`}
            >
              Selection ({selectionTarget.width}×{selectionTarget.height})
            </button>
            <button
              type="button"
              onClick={() => setScope('sheet')}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
                scope === 'sheet' ? 'bg-[#a3e635] text-[#0d0e11]' : 'text-[#98a0ad]'
              }`}
            >
              Full Sheet ({fullSheetTarget.width}×{fullSheetTarget.height})
            </button>
          </div>
        )}

        {/* Live Pixel Preview */}
        <div
          className="w-full h-44 rounded-xl border border-white/10 flex items-center justify-center p-3 overflow-hidden"
          style={{
            backgroundImage:
              'linear-gradient(45deg, #1b1e25 25%, transparent 25%), linear-gradient(-45deg, #1b1e25 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b1e25 75%), linear-gradient(-45deg, transparent 75%, #1b1e25 75%)',
            backgroundSize: '16px 16px',
            backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
          }}
        >
          {previewUrl && (
            <img
              src={previewUrl}
              alt="Export preview"
              className="max-w-full max-h-full object-contain pixelated"
            />
          )}
        </div>

        {/* Dimensions */}
        <div className="flex items-center justify-between text-xs text-[#98a0ad] tabular-nums">
          <span>
            Source: {activeTarget.width}×{activeTarget.height} px
          </span>
          {format === 'png' && (
            <span className="text-[#a3e635] font-medium">
              Output: {activeTarget.width * scale}×{activeTarget.height * scale} px
            </span>
          )}
        </div>

        {/* Format */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#98a0ad]">Format</span>
          <div className="grid grid-cols-2 gap-2">
            {(['png', 'json'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormat(fmt)}
                className={`min-h-[40px] rounded-xl border text-xs font-bold uppercase transition ${
                  format === fmt
                    ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                    : 'bg-[#0d0e11] border-white/10 text-[#cbd5e1]'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>
        </div>

        {/* Scale */}
        {format === 'png' && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#98a0ad]">Scale</span>
            <div className="grid grid-cols-5 gap-1.5">
              {SCALES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setScale(s)}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold tabular-nums transition ${
                    scale === s
                      ? 'bg-[#a3e635] border-[#a3e635] text-[#0d0e11]'
                      : 'bg-[#0d0e11] border-white/10 text-[#cbd5e1]'
                  }`}
                >
                  x{s}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Filename */}
        <input
          type="text"
          value={filename}
          onChange={(e) => setFilename(e.target.value)}
          placeholder="Filename"
          className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#a3e635]"
        />

        <button
          type="button"
          disabled={saving}
          onClick={handleDownload}
          className="w-full min-h-[48px] rounded-xl bg-[#a3e635] text-[#0d0e11] text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#bef264] transition"
        >
          <Download className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save'}</span>
        </button>
      </div>
    </div>
  );
};
