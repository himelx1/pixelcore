import { ToolId } from '../core/types';

export interface ToolContext {
  activeColor: string;
  brushSize: number;
  pixelPerfect: boolean;
  isometricGrid: boolean;
}

export interface ToolDefinition {
  id: ToolId;
  label: string;
  shortLabel: string;
  isAction?: boolean; // Opens modal/drawer/bar rather than drawing mode
  supportsSize?: boolean;
  supportsPixelPerfect?: boolean;
  supportsSubOptions?: boolean;
}

export const TOOL_REGISTRY: Record<ToolId, ToolDefinition> = {
  color: {
    id: 'color',
    label: 'Color Selector',
    shortLabel: 'Color',
    isAction: true,
  },
  pencil: {
    id: 'pencil',
    label: 'Pencil',
    shortLabel: 'Pencil',
    supportsSize: true,
    supportsPixelPerfect: true,
  },
  eyedropper: {
    id: 'eyedropper',
    label: 'Eyedropper',
    shortLabel: 'Pick',
  },
  eraser: {
    id: 'eraser',
    label: 'Eraser',
    shortLabel: 'Erase',
    supportsSize: true,
  },
  fill: {
    id: 'fill',
    label: 'Autofill',
    shortLabel: 'Fill',
  },
  select: {
    id: 'select',
    label: 'Select',
    shortLabel: 'Select',
    supportsSubOptions: true,
  },
  lasso: {
    id: 'lasso',
    label: 'Lasso Select',
    shortLabel: 'Lasso',
  },
  shape: {
    id: 'shape',
    label: 'Shapes',
    shortLabel: 'Shape',
    supportsSubOptions: true,
  },
  sprite: {
    id: 'sprite',
    label: 'Sprite Library',
    shortLabel: 'Sprites',
    isAction: true,
  },
  layers: {
    id: 'layers',
    label: 'Layers',
    shortLabel: 'Layers',
    isAction: true,
  },
  shade: {
    id: 'shade',
    label: 'Iso Shade',
    shortLabel: 'Shade',
    supportsSize: true,
    supportsSubOptions: true,
  },
  grid: {
    id: 'grid',
    label: 'Grid & Guides',
    shortLabel: 'Grid',
    isAction: true,
  },
  mirror: {
    id: 'mirror',
    label: 'Mirror Symmetry',
    shortLabel: 'Mirror',
    isAction: true,
  },
  push: {
    id: 'push',
    label: 'PUSH Cursor',
    shortLabel: 'PUSH',
    isAction: true,
  },
  pan: {
    id: 'pan',
    label: 'Pan & Zoom',
    shortLabel: 'Move',
  },
};

export function getToolDef(id: ToolId): ToolDefinition {
  return TOOL_REGISTRY[id];
}
