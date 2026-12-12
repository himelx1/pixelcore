import React, { useEffect, useRef, useState } from 'react';
import { Download, FolderOpen, MoreVertical, Pencil, Trash2, X } from 'lucide-react';
import { compositeLayers } from '../core/pixelBuffer';
import { Project } from '../core/types';
import { ExportModal } from './ExportModal';

interface MyWorkListProps {
  projects: Project[];
  activeProjectId?: string | null;
  loading?: boolean;
  onOpenProject: (project: Project) => void;
  onRenameProject: (project: Project, newName: string) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
  emptyAction?: { label: string; onClick: () => void };
}

export const MyWorkList: React.FC<MyWorkListProps> = ({
  projects,
  activeProjectId,
  loading = false,
  onOpenProject,
  onRenameProject,
  onDeleteProject,
  emptyAction,
}) => {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<Project | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [downloadTarget, setDownloadTarget] = useState<Project | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = (e: PointerEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuId(null);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [openMenuId]);

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    return (
      d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
      ' · ' +
      d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    );
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    await onRenameProject(renameTarget, trimmed);
    setRenameTarget(null);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    await onDeleteProject(id);
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-[#98a0ad]">Loading projects...</div>;
  }

  if (projects.length === 0) {
    return (
      <div className="rounded-2xl bg-[#15171c] border border-white/10 p-8 flex flex-col items-center justify-center gap-3 text-center">
        <FolderOpen className="w-8 h-8 text-[#6f7785]" />
        <div className="text-sm font-medium text-[#cbd5e1]">No saved projects yet</div>
        {emptyAction && (
          <button
            type="button"
            onClick={emptyAction.onClick}
            className="min-h-[42px] px-5 rounded-xl bg-[#a3e635] text-[#0d0e11] text-xs font-bold"
          >
            {emptyAction.label}
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      <div ref={menuContainerRef} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {projects.map((proj) => {
          const isCurrent = proj.id === activeProjectId;
          const menuOpen = openMenuId === proj.id;
          return (
            <div
              key={proj.id}
              className="relative rounded-2xl bg-[#15171c] border border-white/10 p-3 flex items-center gap-3"
            >
              <button
                type="button"
                onClick={() => onOpenProject(proj)}
                className="w-14 h-14 shrink-0 rounded-xl bg-[#0d0e11] border border-white/10 overflow-hidden flex items-center justify-center p-1"
                style={{
                  backgroundImage:
                    'linear-gradient(45deg, #1b1e25 25%, transparent 25%), linear-gradient(-45deg, #1b1e25 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b1e25 75%), linear-gradient(-45deg, transparent 75%, #1b1e25 75%)',
                  backgroundSize: '12px 12px',
                  backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0',
                }}
                aria-label={`Open ${proj.name}`}
              >
                {proj.thumbnailDataUrl && (
                  <img
                    src={proj.thumbnailDataUrl}
                    alt={proj.name}
                    className="w-full h-full object-contain pixelated"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={() => onOpenProject(proj)}
                className="flex-1 min-w-0 text-left flex flex-col gap-0.5"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-sm font-semibold text-[#f2f4f7] truncate">
                    {proj.name}
                  </span>
                  {isCurrent && (
                    <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#a3e635]/15 border border-[#a3e635]/40 text-[10px] font-semibold text-[#a3e635]">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-xs text-[#98a0ad] tabular-nums flex items-center gap-1.5">
                  <span>
                    {proj.width}×{proj.height}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{formatTime(proj.updatedAt)}</span>
                </div>
              </button>

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenMenuId((cur) => (cur === proj.id ? null : proj.id));
                  }}
                  className="w-10 h-10 rounded-xl bg-[#1c1f26] border border-white/10 text-[#cbd5e1] hover:text-white flex items-center justify-center"
                  aria-label={`Actions for ${proj.name}`}
                  aria-expanded={menuOpen}
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                {menuOpen && (
                  <div
                    className="absolute right-0 top-11 z-30 w-40 rounded-xl bg-[#1a1d24] border border-white/15 shadow-2xl p-1 flex flex-col gap-0.5"
                    role="menu"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenuId(null);
                        setRenameTarget(proj);
                        setRenameValue(proj.name);
                      }}
                      className="w-full min-h-[38px] px-2.5 rounded-lg text-left text-xs font-medium text-[#f2f4f7] hover:bg-white/10 flex items-center gap-2"
                    >
                      <Pencil className="w-3.5 h-3.5 text-[#cbd5e1]" />
                      <span>Rename</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenuId(null);
                        setDownloadTarget(proj);
                      }}
                      className="w-full min-h-[38px] px-2.5 rounded-lg text-left text-xs font-medium text-[#f2f4f7] hover:bg-white/10 flex items-center gap-2"
                    >
                      <Download className="w-3.5 h-3.5 text-[#a3e635]" />
                      <span>Download</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenuId(null);
                        setDeleteTarget(proj);
                      }}
                      className="w-full min-h-[38px] px-2.5 rounded-lg text-left text-xs font-medium text-rose-400 hover:bg-rose-500/15 flex items-center gap-2"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Rename Confirmation Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <form
            onSubmit={handleRenameSubmit}
            className="w-full max-w-sm rounded-2xl bg-[#15171c] border border-white/15 p-4 flex flex-col gap-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#f2f4f7]">Rename Project</h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#98a0ad] hover:text-white flex items-center justify-center"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              placeholder="Project Name"
              autoFocus
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#0d0e11] border border-white/15 text-sm text-white placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="min-h-[40px] rounded-xl bg-[#1c1f26] border border-white/10 text-xs font-semibold text-[#cbd5e1]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!renameValue.trim()}
                className="min-h-[40px] rounded-xl bg-[#a3e635] text-[#0d0e11] text-xs font-bold disabled:opacity-40"
              >
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#15171c] border border-rose-500/30 p-4 flex flex-col gap-3.5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#f2f4f7]">Delete Project</h3>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="w-8 h-8 rounded-lg bg-[#1c1f26] text-[#98a0ad] hover:text-white flex items-center justify-center"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#cbd5e1] leading-relaxed">
              Delete <span className="font-semibold text-white">&ldquo;{deleteTarget.name}&rdquo;</span>{' '}
              permanently? This cannot be undone.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] rounded-xl bg-[#1c1f26] border border-white/10 text-xs font-semibold text-[#cbd5e1]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="min-h-[40px] rounded-xl bg-rose-500 text-white text-xs font-bold hover:bg-rose-400"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exact Same Download / Export Sheet as Main Workspace */}
      {downloadTarget && (
        <ExportModal
          title="Export Project"
          defaultFilename={downloadTarget.name}
          fullSheetTarget={{
            width: downloadTarget.width,
            height: downloadTarget.height,
            buffer: compositeLayers(
              downloadTarget.layers,
              downloadTarget.width,
              downloadTarget.height
            ),
            project: downloadTarget,
          }}
          onClose={() => setDownloadTarget(null)}
        />
      )}
    </>
  );
};
