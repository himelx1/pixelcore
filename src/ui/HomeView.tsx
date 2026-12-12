import React, { useEffect, useState } from 'react';
import { Grid, Plus, Settings } from 'lucide-react';
import {
  createProjectObject,
  deleteProject,
  formatDefaultProjectName,
  getAllProjects,
  saveProject,
} from '../core/storage';
import { AppSettings, Project } from '../core/types';
import { PixelCoreEmblem } from './Icons';
import { MyWorkList } from './MyWorkList';
import { PWAInstallButton } from './usePWAInstall';

interface HomeViewProps {
  settings: AppSettings;
  onOpenProject: (project: Project) => void;
  onOpenSettings: () => void;
}

interface SizePreset {
  label: string;
  width: number;
  height: number;
  iso?: boolean;
}

const PRESETS: SizePreset[] = [
  { label: '16x16', width: 16, height: 16 },
  { label: '32x32', width: 32, height: 32 },
  { label: '64x64', width: 64, height: 64 },
  { label: '128x128', width: 128, height: 128 },
  { label: '32x16 Iso', width: 32, height: 16, iso: true },
  { label: '64x32 Iso', width: 64, height: 32, iso: true },
  { label: '64x64 Iso', width: 64, height: 64, iso: true },
];

export const HomeView: React.FC<HomeViewProps> = ({
  settings,
  onOpenProject,
  onOpenSettings,
}) => {
  const [tab, setTab] = useState<'create' | 'work'>('create');
  const [name, setName] = useState('');
  // Custom Width and Height MUST start completely empty ("") — never pre-filled with 0
  const [widthInput, setWidthInput] = useState('');
  const [heightInput, setHeightInput] = useState('');
  const [isoGrid, setIsoGrid] = useState(settings.defaultIsoGrid);
  const [formError, setFormError] = useState('');

  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  const refreshProjects = async () => {
    setLoadingProjects(true);
    try {
      const list = await getAllProjects();
      setProjects(list);
    } finally {
      setLoadingProjects(false);
    }
  };

  useEffect(() => {
    refreshProjects();
  }, []);

  const handlePreset = (p: SizePreset) => {
    setWidthInput(String(p.width));
    setHeightInput(String(p.height));
    if (p.iso !== undefined) {
      setIsoGrid(p.iso);
    }
    setFormError('');
  };

  const handleNumericChange = (setter: (v: string) => void) => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const val = e.target.value.replace(/[^0-9]/g, '');
    setter(val);
    setFormError('');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseInt(widthInput, 10);
    const h = parseInt(heightInput, 10);
    if (!widthInput || !heightInput || Number.isNaN(w) || Number.isNaN(h)) {
      setFormError('Enter Width and Height (1–512).');
      return;
    }
    if (w < 1 || w > 512 || h < 1 || h > 512) {
      setFormError('Size must be between 1 and 512.');
      return;
    }

    const proj = createProjectObject({
      name: name.trim() || formatDefaultProjectName(),
      width: w,
      height: h,
      isometricGrid: isoGrid,
      pixelGrid: settings.defaultPixelGrid,
      lightDirection: settings.lightDirection,
    });

    const saved = await saveProject(proj);
    setProjects((prev) => [saved, ...prev]);
    onOpenProject(saved);
  };

  const handleDelete = async (id: string) => {
    await deleteProject(id);
    setProjects((prev) => prev.filter((p) => p.id !== id));
  };

  const handleRename = async (proj: Project, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed || trimmed === proj.name) return;
    const saved = await saveProject({ ...proj, name: trimmed });
    setProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
  };

  return (
    <div className="min-h-full w-full bg-[#0d0e11] text-[#f2f4f7] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0d0e11]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <PixelCoreEmblem className="w-8 h-8" />
            <span className="text-base font-bold tracking-tight whitespace-nowrap">PixelCore</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#15171c] border border-white/10 text-[#cbd5e1] hover:text-white hover:bg-[#1c1f26] transition"
              aria-label="Settings"
              title="Settings"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-5 pb-10 flex flex-col gap-5">
        {/* Mode Tabs */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[#15171c] border border-white/10 max-w-md">
          <button
            type="button"
            onClick={() => setTab('create')}
            className={`min-h-[44px] rounded-lg text-sm font-semibold transition whitespace-nowrap ${
              tab === 'create'
                ? 'bg-[#a3e635] text-[#0d0e11]'
                : 'text-[#98a0ad] hover:text-white'
            }`}
          >
            Create New
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('work');
              refreshProjects();
            }}
            className={`min-h-[44px] rounded-lg text-sm font-semibold transition whitespace-nowrap ${
              tab === 'work'
                ? 'bg-[#a3e635] text-[#0d0e11]'
                : 'text-[#98a0ad] hover:text-white'
            }`}
          >
            My Work ({projects.length})
          </button>
        </div>

        {tab === 'create' ? (
          <form
            onSubmit={handleCreate}
            className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
          >
            {/* Presets Column */}
            <section className="lg:col-span-6 rounded-2xl bg-[#15171c] border border-white/10 p-4 sm:p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#f2f4f7]">Canvas Presets</h2>
                <span className="text-xs text-[#98a0ad]">Tap to apply</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {PRESETS.map((p) => {
                  const active =
                    widthInput === String(p.width) &&
                    heightInput === String(p.height) &&
                    (p.iso === undefined || isoGrid === p.iso);
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => handlePreset(p)}
                      className={`min-h-[48px] px-3 py-2 rounded-xl border text-sm font-medium tabular-nums transition flex items-center justify-center whitespace-nowrap ${
                        active
                          ? 'bg-[#a3e635]/15 border-[#a3e635] text-[#a3e635]'
                          : 'bg-[#1c1f26] border-white/10 text-[#e2e8f0] hover:border-white/25'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Custom Size & Launch Column */}
            <section className="lg:col-span-6 rounded-2xl bg-[#15171c] border border-white/10 p-4 sm:p-5 flex flex-col gap-4">
              <h2 className="text-sm font-semibold text-[#f2f4f7]">Custom Canvas</h2>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="proj-name" className="text-xs font-medium text-[#98a0ad]">
                  Project Name
                </label>
                <input
                  id="proj-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Untitled Scene"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="canvas-width" className="text-xs font-medium text-[#98a0ad]">
                    Width (px)
                  </label>
                  <input
                    id="canvas-width"
                    type="text"
                    inputMode="numeric"
                    value={widthInput}
                    onChange={handleNumericChange(setWidthInput)}
                    placeholder="e.g. 64"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white tabular-nums placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="canvas-height" className="text-xs font-medium text-[#98a0ad]">
                    Height (px)
                  </label>
                  <input
                    id="canvas-height"
                    type="text"
                    inputMode="numeric"
                    value={heightInput}
                    onChange={handleNumericChange(setHeightInput)}
                    placeholder="e.g. 64"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0d0e11] border border-white/10 text-sm text-white tabular-nums placeholder-[#525866] focus:outline-none focus:border-[#a3e635]"
                  />
                </div>
              </div>

              {/* 2:1 Isometric Grid Toggle */}
              <button
                type="button"
                onClick={() => setIsoGrid((v) => !v)}
                className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[#0d0e11] border border-white/10 flex items-center justify-between gap-3 hover:border-white/20 transition"
              >
                <div className="flex items-center gap-2.5">
                  <Grid className="w-4 h-4 text-[#a3e635]" />
                  <span className="text-sm font-medium text-[#f2f4f7]">2:1 Isometric Grid</span>
                </div>
                <span
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                    isoGrid ? 'bg-[#a3e635] justify-end' : 'bg-[#2a2e39] justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-[#0d0e11] shadow-sm" />
                </span>
              </button>

              {formError && (
                <p className="text-xs font-medium text-rose-400" role="alert">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-[#a3e635] text-[#0d0e11] text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#bef264] active:scale-[0.99] transition"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>Create</span>
              </button>
            </section>
          </form>
        ) : (
          <section>
            <MyWorkList
              projects={projects}
              loading={loadingProjects}
              onOpenProject={onOpenProject}
              onRenameProject={handleRename}
              onDeleteProject={handleDelete}
              emptyAction={{ label: 'Create New', onClick: () => setTab('create') }}
            />
          </section>
        )}
      </main>
    </div>
  );
};
