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

export type ShapeCategory = '2d' | 'iso';

export type ShapeKind =
  | 'line'
  | 'box'
  | 'round'
  | 'triangle'
  | 'isoLine'
  | 'isoTile'
  | 'isoCube'
  | 'isoStairs'
  | 'isoRamp'
  | 'isoCylinder'
  | 'isoDome';

export type LineDirectionMode = 'horiz' | 'vert' | 'free' | 'diag';
export type TriangleStyle = 'isosceles' | 'right';
export type CardinalDir = 'up' | 'right' | 'down' | 'left';
export type CubeEdgeStyle = 'none' | 'inner' | 'full';
export type IsoFacing = 'left' | 'right';

export interface ShapeOverlayState {
  kind: ShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  // For line / isoLine overlay endpoints relative to (x, y) or explicit p0/p1
  x2?: number;
  y2?: number;
  // Shape-specific params
  filled: boolean;
  lineMode: LineDirectionMode;
  isoStep: number; // 1..4 horizontal pixels per row
  triStyle: TriangleStyle;
  triDir: CardinalDir;
  cubeEdgeStyle: CubeEdgeStyle;
  stairsSteps: number; // 2..8
  stairsRise: number; // 1..6
  isoFacing: IsoFacing;
  autoShade: boolean;
}

export interface TwoPointLineState {
  start: Point | null;
  end: Point | null;
}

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

export type SelectToolMode = 'box' | 'magic' | 'autofit';

export interface AppSettings {
  toolOrder: ToolId[];
  defaultIsoGrid: boolean;
  defaultPixelGrid: boolean;
  pushCursorMode: boolean;
  pixelPerfect: boolean;
  brushSize: number;
  selectToolMode: SelectToolMode;
  magicSelectContiguous: boolean;
  shapeCategory: ShapeCategory;
  shapeKind: ShapeKind;
  shapeFilled: boolean;
  shapeLineMode2D: 'horiz' | 'vert' | 'free';
  shapeLineModeIso: 'horiz' | 'vert' | 'diag';
  shapeIsoStep: number;
  shapeTriStyle: TriangleStyle;
  shapeTriDir: CardinalDir;
  shapeCubeEdgeStyle: CubeEdgeStyle;
  shapeStairsSteps: number;
  shapeStairsRise: number;
  shapeIsoFacing: IsoFacing;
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
