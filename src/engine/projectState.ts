import type {
  Frame,
  LayerData,
  LayerIndex,
  LayerTuple,
  ProjectData,
  ProjectSnapshot,
  Stroke,
  ThemeSettings,
  ToolsState,
} from '../types/animation';
import { HistoryStack } from './history';

export const CANVAS_WIDTH = 820;
export const CANVAS_HEIGHT = 700;
export const SCHEMA_VERSION = 1;
export const DEFAULT_BRUSH_SIZE = 5;
export const DEFAULT_FPS = 8;
export const DEFAULT_BG_LIGHT = '#30c081';
export const DEFAULT_BG_DARK = '#137663';
export const DEFAULT_OUTLINE = '#2c2621';
export const DEFAULT_TEXT_LIGHT = '#e189ac';
export const DEFAULT_TEXT_DARK = '#280606';
export const DEFAULT_BG_DIM_COLOR = '#632e2c';
export const DEFAULT_BG_DIM = 79;
export const DEFAULT_SOLID_BG = false;

export const DEFAULT_THEME: ThemeSettings = {
  bgLight: DEFAULT_BG_LIGHT,
  bgDark: DEFAULT_BG_DARK,
  outlineColor: DEFAULT_OUTLINE,
  textLight: DEFAULT_TEXT_LIGHT,
  textDark: DEFAULT_TEXT_DARK,
  bgDimColor: DEFAULT_BG_DIM_COLOR,
  bgDim: DEFAULT_BG_DIM,
  solidBg: DEFAULT_SOLID_BG,
};

export const LEGACY_DEFAULT_THEME: ThemeSettings = {
  bgLight: '#5d6f7b',
  bgDark: '#475765',
  outlineColor: '#2b353d',
  textLight: '#d39348',
  textDark: '#1f272e',
  bgDimColor: '#2b353d',
  bgDim: 70,
  solidBg: false,
};

export function clampInt(
  value: number,
  min: number,
  max: number,
  fallback: number
): number {
  return Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value)))
    : fallback;
}

export function clampFps(value: number): number {
  return clampInt(value, 1, 60, DEFAULT_FPS);
}

/**
 * Computes onion-skin neighbors for the active layer only (with seamless loop wrap).
 * When a layer has only 2 frames and is on frame 1, next === previous so next is omitted
 * to prevent overlapping both onion-skin tint colors on the same frame.
 */
export function getOnionSkinFrames(
  frames: Frame[],
  activeIndex: number
): { previous: Frame | undefined; next: Frame | undefined } {
  if (frames.length <= 1 || activeIndex < 0 || activeIndex >= frames.length) {
    return { previous: undefined, next: undefined };
  }
  const previous = activeIndex > 0 ? frames[activeIndex - 1] : undefined;
  let next: Frame | undefined =
    activeIndex < frames.length - 1 ? frames[activeIndex + 1] : frames[0];
  if (next === previous) {
    next = undefined;
  }
  return { previous, next };
}

function createEmptyFrame(): Frame {
  const id =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
          n.toString(16).padStart(8, '0')
        ).join('');
  return { id, strokes: [] };
}

function cloneFrame(frame: Frame): Frame {
  return {
    id: frame.id,
    strokes: frame.strokes.map((stroke) => ({
      color: stroke.color,
      size: stroke.size,
      ...(stroke.erase ? { erase: true } : {}),
      points: stroke.points.map((pt) => ({ x: pt.x, y: pt.y })),
    })),
  };
}

function cloneLayer(layer: LayerData): LayerData {
  const frames = layer.frames.length
    ? layer.frames.map(cloneFrame)
    : [createEmptyFrame()];
  return {
    visible: layer.visible,
    frames,
  };
}

export class ProjectState {
  readonly history = new HistoryStack();
  project: ProjectData;
  tools: ToolsState;
  theme: ThemeSettings;
  isPlaying = false;
  isExporting = false;

  constructor(snapshot?: ProjectSnapshot) {
    if (snapshot) {
      let layers: LayerTuple;
      let activeLayerIndex: LayerIndex = 0;
      let activeFrameIndex = 0;

      if (snapshot.layers && (snapshot.layers.length === 2 || snapshot.layers.length === 4)) {
        const cloned = snapshot.layers.map(cloneLayer);
        while (cloned.length < 4) {
          cloned.push({ visible: false, frames: [createEmptyFrame()] });
        }
        layers = [cloned[0], cloned[1], cloned[2], cloned[3]];
        const rawLayer = snapshot.activeLayerIndex ?? 0;
        activeLayerIndex =
          rawLayer === 1 || rawLayer === 2 || rawLayer === 3 ? rawLayer : 0;
        const targetFrames = layers[activeLayerIndex].frames;
        activeFrameIndex = clampInt(
          snapshot.activeFrameIndex ?? 0,
          0,
          Math.max(0, targetFrames.length - 1),
          0
        );
      } else {
        const legacyFrames = snapshot.frames?.length
          ? snapshot.frames.map(cloneFrame)
          : [createEmptyFrame()];
        const legacyIdx = snapshot.activeFrameId
          ? Math.max(
              0,
              legacyFrames.findIndex((f) => f.id === snapshot.activeFrameId)
            )
          : 0;
        layers = [
          { visible: true, frames: legacyFrames },
          { visible: false, frames: [createEmptyFrame()] },
          { visible: false, frames: [createEmptyFrame()] },
          { visible: false, frames: [createEmptyFrame()] },
        ];
        activeLayerIndex = 0;
        activeFrameIndex = legacyIdx;
      }

      let inferredRevealed = 2;
      if (layers[3].visible || activeLayerIndex === 3 || layers[3].frames.length > 1 || layers[3].frames.some((f) => f.strokes.length > 0)) {
        inferredRevealed = 4;
      } else if (layers[2].visible || activeLayerIndex === 2 || layers[2].frames.length > 1 || layers[2].frames.some((f) => f.strokes.length > 0)) {
        inferredRevealed = 3;
      }
      const revealedLayerCount =
        snapshot.revealedLayerCount !== undefined
          ? Math.max(inferredRevealed, clampInt(snapshot.revealedLayerCount, 2, 4, 2))
          : inferredRevealed;

      this.project = {
        schemaVersion: SCHEMA_VERSION,
        canvasWidth: CANVAS_WIDTH,
        canvasHeight: CANVAS_HEIGHT,
        backgroundColor: snapshot.backgroundColor,
        fps: clampFps(snapshot.fps),
        layoutMode: snapshot.layoutMode === 'vertical' ? 'vertical' : 'wide',
        layers,
        revealedLayerCount,
        activeLayerIndex,
        activeFrameIndex,
      };
      this.tools = {
        brushColor: snapshot.brushColor,
        brushSize: clampInt(snapshot.brushSize, 1, 100, DEFAULT_BRUSH_SIZE),
        eraserEnabled: Boolean(snapshot.eraserEnabled),
        onionEnabled: snapshot.onionEnabled,
        onionPreviousColor: snapshot.onionPreviousColor,
        onionNextColor: snapshot.onionNextColor,
      };
      this.theme = {
        bgLight: snapshot.themeBgLight ?? DEFAULT_BG_LIGHT,
        bgDark: snapshot.themeBgDark ?? DEFAULT_BG_DARK,
        outlineColor: snapshot.themeOutline ?? DEFAULT_OUTLINE,
        textLight: snapshot.themeTextLight ?? DEFAULT_TEXT_LIGHT,
        textDark: snapshot.themeTextDark ?? DEFAULT_TEXT_DARK,
        bgDimColor: snapshot.themeBgDimColor ?? DEFAULT_BG_DIM_COLOR,
        bgDim:
          snapshot.themeBgDim !== undefined
            ? clampInt(snapshot.themeBgDim, 0, 100, DEFAULT_BG_DIM)
            : DEFAULT_BG_DIM,
        solidBg: snapshot.themeSolidBg ?? DEFAULT_SOLID_BG,
      };
    } else {
      this.project = {
        schemaVersion: SCHEMA_VERSION,
        canvasWidth: CANVAS_WIDTH,
        canvasHeight: CANVAS_HEIGHT,
        backgroundColor: '#ffffff',
        fps: DEFAULT_FPS,
        layoutMode: 'wide',
        layers: [
          { visible: true, frames: [createEmptyFrame()] },
          { visible: false, frames: [createEmptyFrame()] },
          { visible: false, frames: [createEmptyFrame()] },
          { visible: false, frames: [createEmptyFrame()] },
        ],
        revealedLayerCount: 2,
        activeLayerIndex: 0,
        activeFrameIndex: 0,
      };
      this.tools = {
        brushColor: '#000000',
        brushSize: DEFAULT_BRUSH_SIZE,
        eraserEnabled: false,
        onionEnabled: false,
        onionPreviousColor: '#d36a48',
        onionNextColor: '#96b062',
      };
      this.theme = { ...DEFAULT_THEME };
    }
  }

  get locked(): boolean {
    return this.isPlaying || this.isExporting;
  }

  get activeLayer(): LayerData {
    return this.project.layers[this.project.activeLayerIndex];
  }

  get activeFrame(): Frame {
    const frames = this.activeLayer.frames;
    const index = Math.min(this.project.activeFrameIndex, frames.length - 1);
    return frames[Math.max(0, index)];
  }

  get playbackFrameCount(): number {
    return Math.max(...this.project.layers.map((layer) => layer.frames.length));
  }

  get canDeleteOrClear(): boolean {
    return this.activeLayer.frames.length > 1 || this.activeFrame.strokes.length > 0;
  }

  selectFrame(layerIndex: LayerIndex, frameId: string): boolean {
    if (this.locked) return false;
    const frames = this.project.layers[layerIndex].frames;
    const index = frames.findIndex((frame) => frame.id === frameId);
    if (index < 0) return false;
    if (layerIndex + 1 > this.project.revealedLayerCount) {
      this.project.revealedLayerCount = Math.min(4, layerIndex + 1);
    }
    if (
      layerIndex === this.project.activeLayerIndex &&
      index === this.project.activeFrameIndex
    ) {
      return false;
    }
    this.project.activeLayerIndex = layerIndex;
    this.project.activeFrameIndex = index;
    return true;
  }

  toggleLayerVisibility(layerIndex: LayerIndex): boolean {
    if (this.locked) return false;
    const nextVisible = !this.project.layers[layerIndex].visible;
    this.project.layers[layerIndex].visible = nextVisible;
    if (nextVisible) {
      if (layerIndex === 1 && this.project.revealedLayerCount < 3) {
        this.project.revealedLayerCount = 3;
      } else if (layerIndex === 2 && this.project.revealedLayerCount < 4) {
        this.project.revealedLayerCount = 4;
      }
    }
    return true;
  }

  commitStroke(stroke: Stroke): boolean {
    if (this.locked || !stroke.points.length) return false;
    const layerIndex = this.project.activeLayerIndex;
    const frame = this.activeFrame;
    this.history.execute({
      redo: () => {
        frame.strokes.push(stroke);
        this.forceSelect(layerIndex, frame.id);
      },
      undo: () => {
        frame.strokes.pop();
        this.forceSelect(layerIndex, frame.id);
      },
    });
    return true;
  }

  addFrame(): boolean {
    if (this.locked) return false;
    const layerIndex = this.project.activeLayerIndex;
    const layer = this.project.layers[layerIndex];
    const newFrame = createEmptyFrame();
    const prevFrameId = this.activeFrame.id;
    const insertIndex =
      Math.min(this.project.activeFrameIndex, layer.frames.length - 1) + 1;
    this.history.execute({
      redo: () => {
        layer.frames.splice(insertIndex, 0, newFrame);
        this.forceSelect(layerIndex, newFrame.id);
      },
      undo: () => {
        layer.frames.splice(insertIndex, 1);
        this.forceSelect(layerIndex, prevFrameId);
      },
    });
    return true;
  }

  deleteOrClearFrame(): boolean {
    if (this.locked) return false;
    const layerIndex = this.project.activeLayerIndex;
    const layer = this.project.layers[layerIndex];
    if (layer.frames.length === 1) {
      return this.clearOnlyFrame();
    }
    const removedIndex = Math.min(
      this.project.activeFrameIndex,
      layer.frames.length - 1
    );
    const removedFrame = layer.frames[removedIndex];
    this.history.execute({
      redo: () => {
        layer.frames.splice(removedIndex, 1);
        this.project.activeLayerIndex = layerIndex;
        this.project.activeFrameIndex = Math.min(
          removedIndex,
          layer.frames.length - 1
        );
      },
      undo: () => {
        layer.frames.splice(removedIndex, 0, removedFrame);
        this.forceSelect(layerIndex, removedFrame.id);
      },
    });
    return true;
  }

  clearOnlyFrame(): boolean {
    const layerIndex = this.project.activeLayerIndex;
    const frame = this.activeFrame;
    if (!frame.strokes.length) return false;
    const backup = frame.strokes.slice();
    this.history.execute({
      redo: () => {
        frame.strokes.length = 0;
        this.forceSelect(layerIndex, frame.id);
      },
      undo: () => {
        frame.strokes.splice(0, frame.strokes.length, ...backup);
        this.forceSelect(layerIndex, frame.id);
      },
    });
    return true;
  }

  commitBackgroundColor(previousColor: string, nextColor: string): boolean {
    if (this.locked || previousColor === nextColor) return false;
    const layerIndex = this.project.activeLayerIndex;
    const frameId = this.activeFrame.id;
    this.history.execute({
      redo: () => {
        this.project.backgroundColor = nextColor;
        this.forceSelect(layerIndex, frameId);
      },
      undo: () => {
        this.project.backgroundColor = previousColor;
        this.forceSelect(layerIndex, frameId);
      },
    });
    return true;
  }

  undo(): boolean {
    return !this.locked && this.history.undo();
  }

  redo(): boolean {
    return !this.locked && this.history.redo();
  }

  private forceSelect(layerIndex: LayerIndex, frameId: string): void {
    const frames = this.project.layers[layerIndex].frames;
    const index = frames.findIndex((frame) => frame.id === frameId);
    if (index >= 0) {
      this.project.activeLayerIndex = layerIndex;
      this.project.activeFrameIndex = index;
    }
  }
}
