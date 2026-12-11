export type ToolId =
  | 'color'
  | 'pencil'
  | 'eyedropper'
  | 'eraser'
  | 'fill'
  | 'select'
  | 'lasso'
  | 'shape'
  | 'sprite'
  | 'layers'
  | 'shade'
  | 'grid'
  | 'mirror'
  | 'push'
  | 'pan';

export type ShapeKind =
  | 'line'
  | 'isoLine'
  | 'rect'
  | 'ellipse'
  | 'isoDiamond'
  | 'isoCube';

export type CubeEdgeStyle = '1-edge' | '2-edge' | '3-edge' | '4-edge' | '5-edge' | '6-edge';

export type GridStyle = 'square' | 'iso' | 'guides';

export type LightDirection = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface ViewportTransform {
  offsetX: number;
  offsetY: number;
  scale: number;
}

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number; // 0..100
  data: Uint8ClampedArray;
}

export interface Project {
  id: string;
  name: string;
  width: number;
  height: number;
  isometricGrid: boolean;
  pixelGrid: boolean;
  lightDirection: LightDirection;
  palette: string[]; // Normalized #RRGGBBAA or #RRGGBB uppercase hex
  activeColor: string;
  layers: Layer[];
  activeLayerId: string;
  createdAt: number;
  updatedAt: number;
  thumbnailDataUrl?: string;
}

export interface FloatingBuffer {
  x: number;
  y: number;
  width: number;
  height: number;
  data: Uint8ClampedArray;
  mask?: Uint8Array; // optional 0/1 per pixel
}

export interface SelectionState {
  x: number;
  y: number;
  width: number;
  height: number;
  mask?: Uint8Array; // for lasso selections
  floating?: FloatingBuffer;
}

export interface SpriteItem {
  id: string;
  name: string;
  width: number;
  height: number;
  data: Uint8ClampedArray;
  builtIn?: boolean;
  createdAt: number;
}

export interface AppSettings {
  toolOrder: ToolId[];
  defaultIsoGrid: boolean;
  defaultPixelGrid: boolean;
  pushCursorMode: boolean;
  pixelPerfect: boolean;
  brushSize: number;
  shapeKind: ShapeKind;
  shapeFilled: boolean;
  shapeThickness: number;
  cubeEdgeStyle: CubeEdgeStyle;
  autoShade: boolean;
  castShadow: boolean;
  lightDirection: LightDirection;
  gridStyle: GridStyle;
  gridSpacing: number; // 1..32
  gridOpacity: number; // 10..100
  shadeMode: 'lighten' | 'darken';
  shadeToolMode: 'brush' | 'fill';
  symmetryEnabled: boolean;
  symmetryColumn: number | null;
}

export interface HistoryLayerSnapshot {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  data: Uint8ClampedArray;
}

export interface HistorySnapshot {
  layers: HistoryLayerSnapshot[];
  activeLayerId: string;
}

export interface EditorSessionState {
  id: 'active_session';
  activeProjectId: string | null;
  activeLayerId: string;
  activeTool: ToolId;
  viewport: ViewportTransform | null;
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];
  updatedAt: number;
}
