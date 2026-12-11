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
  | 'pan';

export type ShapeKind = 'line' | 'rect' | 'ellipse' | 'isoDiamond' | 'isoCube';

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
  autoShade: boolean;
  castShadow: boolean;
  lightDirection: LightDirection;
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
