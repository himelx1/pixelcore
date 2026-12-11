import { useEffect, useState } from 'react';
import { loadSettings, loadSettingsSync, saveSettings } from './core/storage';
import { AppSettings, Project } from './core/types';
import { EditorView } from './ui/EditorView';
import { HomeView } from './ui/HomeView';
import { SettingsView } from './ui/SettingsView';
import { SplashView } from './ui/SplashView';
import { OfflineIndicator } from './ui/usePWAInstall';

type Screen = 'splash' | 'home' | 'editor' | 'settings';

export default function App() {
  const [screen, setScreen] = useState<Screen>('splash');
  const [returnScreen, setReturnScreen] = useState<'home' | 'editor'>('home');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettingsSync());
  const [activeProject, setActiveProject] = useState<Project | null>(null);

  useEffect(() => {
    loadSettings().then(setSettings);
  }, []);

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleOpenProject = (proj: Project) => {
    setActiveProject(proj);
    setScreen('editor');
  };

  const handleOpenSettings = (from: 'home' | 'editor') => {
    setReturnScreen(from);
    setScreen('settings');
  };

  return (
    <div className="h-full w-full bg-[#0d0e11]">
      <OfflineIndicator />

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
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onProjectSaved={(updated) => setActiveProject(updated)}
          onBackHome={() => setScreen('home')}
          onOpenSettings={() => handleOpenSettings('editor')}
        />
      )}

      {screen === 'settings' && (
        <SettingsView
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onBack={() => setScreen(returnScreen)}
        />
      )}
    </div>
  );
}
