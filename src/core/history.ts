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
