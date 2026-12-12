import { useEffect, useState } from 'react';
import {
  clearEditorSession,
  clearEditorSessionHistory,
  getActiveProjectIdSync,
  getProject,
  loadEditorSession,
  loadSettings,
  loadSettingsSync,
  saveProject,
  saveSettings,
} from './core/storage';
import { AppSettings, EditorSessionState, Project } from './core/types';
import { EditorView } from './ui/EditorView';
import { HomeView } from './ui/HomeView';
import { SettingsView } from './ui/SettingsView';
import { SplashView } from './ui/SplashView';
import { OfflineIndicator } from './ui/usePWAInstall';

type Screen = 'booting' | 'splash' | 'home' | 'editor' | 'settings';

export default function App() {
  const [screen, setScreen] = useState<Screen>(() =>
    getActiveProjectIdSync() ? 'booting' : 'splash'
  );
  const [returnScreen, setReturnScreen] = useState<'home' | 'editor'>('home');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettingsSync());
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [restoredSession, setRestoredSession] = useState<EditorSessionState | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [loadedSettings, session] = await Promise.all([
        loadSettings(),
        loadEditorSession(),
      ]);
      if (cancelled) return;
      setSettings(loadedSettings);

      const sessionProjId = session?.activeProjectId ?? getActiveProjectIdSync();
      if (sessionProjId) {
        const proj = await getProject(sessionProjId);
        if (cancelled) return;
        if (proj) {
          setActiveProject(proj);
          setRestoredSession(session);
          setScreen('editor');
          return;
        }
      }
      setScreen((cur) => (cur === 'booting' ? 'splash' : cur));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleOpenProject = (proj: Project) => {
    setRestoredSession(null);
    setActiveProject(proj);
    setScreen('editor');
  };

  const handleOpenSettings = async (from: 'home' | 'editor') => {
    setReturnScreen(from);
    if (from === 'editor') {
      const latestSession = await loadEditorSession();
      setRestoredSession(latestSession);
    }
    setScreen('settings');
  };

  const handleUpdateActiveProject = async (
    updated: Project,
    opts?: { clearHistory?: boolean }
  ): Promise<Project> => {
    const saved = await saveProject(updated);
    setActiveProject(saved);
    if (opts?.clearHistory) {
      setRestoredSession(null);
      await clearEditorSessionHistory(saved.id, saved.activeLayerId);
    }
    return saved;
  };

  const handleProjectDeleted = async (deletedId: string) => {
    if (activeProject?.id === deletedId) {
      await clearEditorSession();
      setRestoredSession(null);
      setActiveProject(null);
      setReturnScreen('home');
    }
  };

  return (
    <div className="h-full w-full bg-[#0d0e11]">
      <OfflineIndicator />

      {screen === 'booting' && <div className="h-full w-full bg-[#0d0e11]" />}

      {screen === 'splash' && <SplashView onContinue={() => setScreen('home')} />}

      {screen === 'home' && (
        <HomeView
          settings={settings}
          onOpenProject={handleOpenProject}
          onOpenSettings={() => handleOpenSettings('home')}
        />
      )}

      {screen === 'editor' && activeProject && (
        <EditorView
          key={activeProject.id}
          project={activeProject}
          initialSession={restoredSession}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onProjectSaved={(updated) => setActiveProject(updated)}
          onOpenSettings={() => handleOpenSettings('editor')}
        />
      )}

      {screen === 'settings' && (
        <SettingsView
          settings={settings}
          activeProject={activeProject}
          onUpdateSettings={handleUpdateSettings}
          onUpdateActiveProject={handleUpdateActiveProject}
          onOpenProject={handleOpenProject}
          onProjectDeleted={handleProjectDeleted}
          onBack={() => setScreen(returnScreen)}
        />
      )}
    </div>
  );
}
