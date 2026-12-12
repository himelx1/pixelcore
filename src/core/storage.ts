import { DEFAULT_PALETTE } from './isometric';
import { bufferToDataUrl, cloneBuffer, compositeLayers, createBuffer } from './pixelBuffer';
import { AppSettings, EditorSessionState, Layer, Project, SpriteItem, ToolId } from './types';

const DB_NAME = 'pixelcore_db';
const DB_VERSION = 2;
const STORE_PROJECTS = 'projects';
const STORE_SPRITES = 'sprites';
const STORE_SETTINGS = 'settings';
const STORE_SESSION = 'session';
const SETTINGS_LS_KEY = 'pixelcore_settings_v1';
const ACTIVE_PROJECT_LS_KEY = 'pixelcore_active_project_id';

export const DEFAULT_TOOL_ORDER: ToolId[] = [
  'color',
  'pencil',
  'eyedropper',
  'eraser',
  'fill',
  'select',
  'shape',
  'sprite',
  'layers',
  'shade',
  'grid',
  'mirror',
  'push',
  'pan',
];

export const DEFAULT_SETTINGS: AppSettings = {
  toolOrder: DEFAULT_TOOL_ORDER,
  defaultIsoGrid: true,
  defaultPixelGrid: true,
  pushCursorMode: false,
  pixelPerfect: true,
  brushSize: 1,
  selectToolMode: 'box',
  magicSelectContiguous: true,
  shapeCategory: '2d',
  shapeKind: 'box',
  shapeFilled: true,
  shapeLineMode2D: 'horiz',
  shapeLineModeIso: 'diag',
  shapeIsoStep: 2,
  shapeTriStyle: 'isosceles',
  shapeTriDir: 'up',
  shapeCubeEdgeStyle: 'full',
  shapeStairsSteps: 4,
  shapeStairsRise: 2,
  shapeIsoFacing: 'right',
  autoShade: true,
  castShadow: false,
  lightDirection: 'top-left',
  gridStyle: 'iso',
  gridSpacing: 8,
  gridOpacity: 24,
  shadeMode: 'lighten',
  shadeToolMode: 'brush',
  symmetryEnabled: false,
  symmetryColumn: null,
};

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SPRITES)) {
        db.createObjectStore(STORE_SPRITES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SESSION)) {
        db.createObjectStore(STORE_SESSION, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function normalizeProject(raw: Project): Project {
  return {
    ...raw,
    layers: raw.layers.map((l) => ({
      ...l,
      data: l.data instanceof Uint8ClampedArray ? l.data : new Uint8ClampedArray(l.data),
    })),
  };
}

export async function getAllProjects(): Promise<Project[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = (req.result as Project[]).map(normalizeProject);
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getProject(id: string): Promise<Project | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => resolve(req.result ? normalizeProject(req.result as Project) : null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveProject(project: Project): Promise<Project> {
  const composited = compositeLayers(project.layers, project.width, project.height);
  const thumbnailDataUrl = bufferToDataUrl(composited, project.width, project.height, 1);
  const updated: Project = {
    ...project,
    updatedAt: Date.now(),
    thumbnailDataUrl,
  };
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(updated);
    tx.oncomplete = () => resolve(updated);
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function formatDefaultProjectName(date = new Date()): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const yy = String(date.getFullYear()).slice(-2);
  const hours24 = date.getHours();
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  const mins = String(date.getMinutes()).padStart(2, '0');
  return `${mm}-${dd}-${yy} ${hours12}:${mins} ${ampm}`;
}

export function createProjectObject(opts: {
  name: string;
  width: number;
  height: number;
  isometricGrid: boolean;
  pixelGrid: boolean;
  lightDirection: AppSettings['lightDirection'];
}): Project {
  const now = Date.now();
  const layerId = `layer-${now}-${Math.random().toString(36).slice(2, 6)}`;
  const layer: Layer = {
    id: layerId,
    name: 'Layer 1',
    visible: true,
    opacity: 100,
    data: createBuffer(opts.width, opts.height),
  };
  return {
    id: `proj-${now}-${Math.random().toString(36).slice(2, 7)}`,
    name: opts.name.trim() || `Scene ${opts.width}x${opts.height}`,
    width: opts.width,
    height: opts.height,
    isometricGrid: opts.isometricGrid,
    pixelGrid: opts.pixelGrid,
    lightDirection: opts.lightDirection,
    palette: [...DEFAULT_PALETTE],
    activeColor: DEFAULT_PALETTE[5], // #A3E635
    layers: [layer],
    activeLayerId: layerId,
    createdAt: now,
    updatedAt: now,
  };
}

export async function duplicateProject(source: Project): Promise<Project> {
  const now = Date.now();
  const clonedLayers: Layer[] = source.layers.map((l, idx) => ({
    ...l,
    id: `layer-${now}-${idx}`,
    data: cloneBuffer(l.data),
  }));
  const copy: Project = {
    ...source,
    id: `proj-${now}-${Math.random().toString(36).slice(2, 7)}`,
    name: `${source.name} Copy`,
    layers: clonedLayers,
    activeLayerId: clonedLayers[0]?.id ?? source.activeLayerId,
    createdAt: now,
    updatedAt: now,
  };
  return saveProject(copy);
}

// Sprites Store
export async function getAllUserSprites(): Promise<SpriteItem[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SPRITES, 'readonly');
    const req = tx.objectStore(STORE_SPRITES).getAll();
    req.onsuccess = () => {
      const items = (req.result as SpriteItem[]).map((s) => ({
        ...s,
        data: s.data instanceof Uint8ClampedArray ? s.data : new Uint8ClampedArray(s.data),
      }));
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveUserSprite(sprite: SpriteItem): Promise<SpriteItem> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SPRITES, 'readwrite');
    tx.objectStore(STORE_SPRITES).put(sprite);
    tx.oncomplete = () => resolve(sprite);
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteUserSprite(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SPRITES, 'readwrite');
    tx.objectStore(STORE_SPRITES).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Settings Store (IndexedDB + localStorage sync for instant read)
function mergeSettings(raw: Partial<AppSettings> | null | undefined): AppSettings {
  const base = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  const validSet = new Set<ToolId>(DEFAULT_TOOL_ORDER);
  const seen = new Set<ToolId>();
  const cleanedOrder: ToolId[] = [];
  for (const id of base.toolOrder) {
    if (validSet.has(id) && !seen.has(id)) {
      seen.add(id);
      cleanedOrder.push(id);
    }
  }
  for (const id of DEFAULT_TOOL_ORDER) {
    if (!seen.has(id)) {
      cleanedOrder.push(id);
    }
  }
  base.toolOrder = cleanedOrder;
  return base;
}

export function loadSettingsSync(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_LS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return mergeSettings(JSON.parse(raw) as Partial<AppSettings>);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const db = await openDB();
    const fromDb = await new Promise<Partial<AppSettings> | null>((resolve) => {
      const tx = db.transaction(STORE_SETTINGS, 'readonly');
      const req = tx.objectStore(STORE_SETTINGS).get('app_settings');
      req.onsuccess = () => resolve((req.result as { data?: Partial<AppSettings> } | undefined)?.data ?? null);
      req.onerror = () => resolve(null);
    });
    if (fromDb) {
      const merged = mergeSettings(fromDb);
      localStorage.setItem(SETTINGS_LS_KEY, JSON.stringify(merged));
      return merged;
    }
  } catch {
    // Fallback to localStorage
  }
  return loadSettingsSync();
}

export async function saveSettings(settings: AppSettings): Promise<AppSettings> {
  const merged = mergeSettings(settings);
  try {
    localStorage.setItem(SETTINGS_LS_KEY, JSON.stringify(merged));
  } catch {
    // ignore quota
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readwrite');
      tx.objectStore(STORE_SETTINGS).put({ id: 'app_settings', data: merged });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore db error if localStorage succeeded
  }
  return merged;
}

// Active Editor Session Persistence (survives page refresh)
export function getActiveProjectIdSync(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_LS_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectIdSync(id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_PROJECT_LS_KEY, id);
    else localStorage.removeItem(ACTIVE_PROJECT_LS_KEY);
  } catch {
    // ignore
  }
}

export async function saveEditorSession(session: EditorSessionState): Promise<void> {
  setActiveProjectIdSync(session.activeProjectId);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SESSION, 'readwrite');
      tx.objectStore(STORE_SESSION).put(session);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadEditorSession(): Promise<EditorSessionState | null> {
  try {
    const db = await openDB();
    return await new Promise<EditorSessionState | null>((resolve) => {
      const tx = db.transaction(STORE_SESSION, 'readonly');
      const req = tx.objectStore(STORE_SESSION).get('active_session');
      req.onsuccess = () => resolve((req.result as EditorSessionState | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function clearEditorSession(): Promise<void> {
  setActiveProjectIdSync(null);
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_SESSION, 'readwrite');
      tx.objectStore(STORE_SESSION).delete('active_session');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function clearEditorSessionHistory(activeProjectId: string, activeLayerId: string): Promise<void> {
  try {
    const existing = await loadEditorSession();
    await saveEditorSession({
      id: 'active_session',
      activeProjectId,
      activeLayerId,
      activeTool: existing?.activeTool ?? 'pencil',
      viewport: null,
      undoStack: [],
      redoStack: [],
      updatedAt: Date.now(),
    });
  } catch {
    // ignore
  }
}
