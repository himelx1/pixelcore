import { cloneBuffer } from './pixelBuffer';
import { HistorySnapshot, Layer } from './types';

export class HistoryManager {
  private undoStack: HistorySnapshot[] = [];
  private redoStack: HistorySnapshot[] = [];
  private maxSteps = 50;

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  load(undo: HistorySnapshot[], redo: HistorySnapshot[]): void {
    this.undoStack = undo.slice(-this.maxSteps).map((s) => ({
      activeLayerId: s.activeLayerId,
      layers: s.layers.map((l) => ({
        ...l,
        data: l.data instanceof Uint8ClampedArray ? cloneBuffer(l.data) : new Uint8ClampedArray(l.data),
      })),
    }));
    this.redoStack = redo.slice(-this.maxSteps).map((s) => ({
      activeLayerId: s.activeLayerId,
      layers: s.layers.map((l) => ({
        ...l,
        data: l.data instanceof Uint8ClampedArray ? cloneBuffer(l.data) : new Uint8ClampedArray(l.data),
      })),
    }));
  }

  exportStacks(): { undoStack: HistorySnapshot[]; redoStack: HistorySnapshot[] } {
    return {
      undoStack: this.undoStack.slice(-25),
      redoStack: this.redoStack.slice(-25),
    };
  }

  snapshotFrom(layers: Layer[], activeLayerId: string): HistorySnapshot {
    return {
      activeLayerId,
      layers: layers.map((l) => ({
        id: l.id,
        name: l.name,
        visible: l.visible,
        opacity: l.opacity,
        data: cloneBuffer(l.data),
      })),
    };
  }

  push(snapshot: HistorySnapshot): void {
    this.undoStack.push(snapshot);
    if (this.undoStack.length > this.maxSteps) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(currentLayers: Layer[], currentActiveId: string): HistorySnapshot | null {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    this.redoStack.push(this.snapshotFrom(currentLayers, currentActiveId));
    return prev;
  }

  redo(currentLayers: Layer[], currentActiveId: string): HistorySnapshot | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push(this.snapshotFrom(currentLayers, currentActiveId));
    return next;
  }
}
