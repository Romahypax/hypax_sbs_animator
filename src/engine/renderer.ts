import type { Frame, LayerTuple, Point, Stroke } from '../types/animation';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  getOnionSkinFrames,
  type ProjectState,
} from './projectState';

function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  overrideColor?: string
): void {
  const first = stroke.points[0];
  if (!first) return;

  ctx.save();
  if (stroke.erase) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = ctx.strokeStyle = '#000000';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = ctx.strokeStyle = overrideColor ?? stroke.color;
  }
  ctx.lineWidth = stroke.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();

  if (stroke.points.length === 1) {
    ctx.arc(first.x, first.y, stroke.size / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export class CanvasRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly state: ProjectState;
  readonly context: CanvasRenderingContext2D;
  private onionCanvas = document.createElement('canvas');
  private layerCanvas = document.createElement('canvas');
  private activeLayerCanvas = document.createElement('canvas');
  private exportCanvas = document.createElement('canvas');
  private activeEraserReady = false;

  constructor(canvas: HTMLCanvasElement, state: ProjectState) {
    this.canvas = canvas;
    this.state = state;
    this.context = CanvasRenderer.contextOf(canvas);
    this.exportCanvas.width = CANVAS_WIDTH;
    this.exportCanvas.height = CANVAS_HEIGHT;
    this.resizeForDisplay();
  }

  static contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Браузер не поддерживает Canvas 2D.');
    }
    return ctx;
  }

  resizeForDisplay(zoomScale = 1): boolean {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const effectiveZoom = Math.max(1, Math.min(2.5, zoomScale));
    const totalScale = Math.min(3, dpr * effectiveZoom);
    const width = Math.round(CANVAS_WIDTH * totalScale);
    const height = Math.round(CANVAS_HEIGHT * totalScale);
    if (this.canvas.width === width && this.canvas.height === height) {
      return false;
    }
    this.canvas.width = width;
    this.canvas.height = height;
    return true;
  }

  prepare(ctx: CanvasRenderingContext2D, backgroundColor: string | null): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(
      ctx.canvas.width / CANVAS_WIDTH,
      0,
      0,
      ctx.canvas.height / CANVAS_HEIGHT,
      0,
      0
    );
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (backgroundColor !== null) {
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }
  }

  private renderStrokesToSurface(
    ctx: CanvasRenderingContext2D,
    strokes: Stroke[],
    overrideColor?: string
  ): void {
    for (const stroke of strokes) {
      drawStroke(ctx, stroke, overrideColor);
    }
  }

  drawFrameStrokes(
    ctx: CanvasRenderingContext2D,
    frame: Frame | undefined,
    overrideColor?: string
  ): void {
    if (!frame?.strokes.length) return;

    const hasErase = frame.strokes.some((s) => s.erase);
    if (!hasErase || ctx.canvas === this.onionCanvas || ctx.canvas === this.layerCanvas || ctx.canvas === this.activeLayerCanvas) {
      this.renderStrokesToSurface(ctx, frame.strokes, overrideColor);
      return;
    }

    const scratch = this.layerCanvas;
    if (scratch.width !== ctx.canvas.width || scratch.height !== ctx.canvas.height) {
      scratch.width = ctx.canvas.width;
      scratch.height = ctx.canvas.height;
    }
    const scratchCtx = CanvasRenderer.contextOf(scratch);
    this.prepare(scratchCtx, null);
    this.renderStrokesToSurface(scratchCtx, frame.strokes, overrideColor);

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(scratch, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.restore();
  }

  private drawGhost(frame: Frame | undefined, color: string): void {
    if (!frame?.strokes.length) return;
    const onion = this.onionCanvas;
    if (onion.width !== this.canvas.width || onion.height !== this.canvas.height) {
      onion.width = this.canvas.width;
      onion.height = this.canvas.height;
    }
    const onionCtx = CanvasRenderer.contextOf(onion);
    this.prepare(onionCtx, null);
    this.drawFrameStrokes(onionCtx, frame, color);
    this.context.save();
    this.context.globalAlpha = 0.35;
    this.context.drawImage(onion, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    this.context.restore();
  }

  /**
   * Composites layers in visual editing mode from bottom to top:
   * Layer 4 (index 3, back) -> ... -> Layer 1 (index 0, front).
   * Onion skin ONLY applies to the currently selected layer and frame index.
   */
  renderEditingView(): void {
    const { project, tools } = this.state;
    const activeLayerIdx = project.activeLayerIndex;
    const activeFrameIdx = project.activeFrameIndex;

    this.prepare(this.context, project.backgroundColor);

    for (let layerIdx = project.layers.length - 1; layerIdx >= 0; layerIdx--) {
      const layer = project.layers[layerIdx];
      if (!layer.visible) continue;
      if (layerIdx === activeLayerIdx && tools.onionEnabled) {
        const { previous, next } = getOnionSkinFrames(layer.frames, activeFrameIdx);
        this.drawGhost(previous, tools.onionPreviousColor);
        this.drawGhost(next, tools.onionNextColor);
      }
      this.drawFrameStrokes(this.context, layer.frames[activeFrameIdx]);
    }
  }

  renderCleanAt(
    ctx: CanvasRenderingContext2D,
    layers: LayerTuple,
    frameIndex: number,
    backgroundColor: string | null
  ): void {
    this.prepare(ctx, backgroundColor);
    for (let layerIdx = layers.length - 1; layerIdx >= 0; layerIdx--) {
      const layer = layers[layerIdx];
      if (layer.visible) {
        this.drawFrameStrokes(ctx, layer.frames[frameIndex]);
      }
    }
  }

  renderPlaybackFrame(): void {
    this.renderCleanAt(
      this.context,
      this.state.project.layers,
      this.state.project.activeFrameIndex,
      this.state.project.backgroundColor
    );
  }

  renderExportFrameAt(
    frameIndex: number,
    backgroundColor: string | null
  ): ImageData {
    const ctx = CanvasRenderer.contextOf(this.exportCanvas);
    this.renderCleanAt(ctx, this.state.project.layers, frameIndex, backgroundColor);
    const imageData = ctx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    if (backgroundColor === null) {
      // GIF only supports 1-bit transparency: snap alpha cleanly so anti-aliased edges have no dark fringe
      const data = imageData.data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) {
          data[i] = 0;
          data[i + 1] = 0;
          data[i + 2] = 0;
          data[i + 3] = 0;
        } else {
          data[i + 3] = 255;
        }
      }
    }
    return imageData;
  }

  renderPngBlobAt(
    frameIndex: number,
    backgroundColor: string | null
  ): Promise<Blob> {
    const ctx = CanvasRenderer.contextOf(this.exportCanvas);
    this.renderCleanAt(ctx, this.state.project.layers, frameIndex, backgroundColor);
    return new Promise((resolve, reject) => {
      this.exportCanvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Не удалось сформировать PNG-файл кадра.'));
          }
        },
        'image/png'
      );
    });
  }

  beginActiveStroke(stroke: Pick<Stroke, 'erase'>): void {
    if (!stroke.erase || !this.state.activeLayer.visible) {
      this.activeEraserReady = false;
      return;
    }

    const active = this.activeLayerCanvas;
    if (active.width !== this.canvas.width || active.height !== this.canvas.height) {
      active.width = this.canvas.width;
      active.height = this.canvas.height;
    }
    const activeCtx = CanvasRenderer.contextOf(active);
    this.prepare(activeCtx, null);
    this.drawFrameStrokes(activeCtx, this.state.activeFrame);
    this.activeEraserReady = true;
  }

  endActiveStroke(): void {
    this.activeEraserReady = false;
  }

  drawIncrement(
    stroke: Pick<Stroke, 'color' | 'size' | 'erase'>,
    prev: Point | undefined,
    next: Point
  ): void {
    const { project, tools } = this.state;
    const activeLayer = this.state.activeLayer;
    if (!activeLayer.visible) {
      return;
    }

    if (stroke.erase) {
      if (!this.activeEraserReady) {
        this.beginActiveStroke(stroke);
      }
      const activeCtx = CanvasRenderer.contextOf(this.activeLayerCanvas);
      drawStroke(activeCtx, {
        color: stroke.color,
        size: stroke.size,
        erase: true,
        points: prev ? [prev, next] : [next],
      });

      const activeLayerIdx = project.activeLayerIndex;
      const activeFrameIdx = project.activeFrameIndex;

      this.prepare(this.context, project.backgroundColor);

      for (let layerIdx = project.layers.length - 1; layerIdx >= 0; layerIdx--) {
        const layer = project.layers[layerIdx];
        if (!layer.visible) continue;
        if (layerIdx === activeLayerIdx) {
          if (tools.onionEnabled) {
            const { previous, next: nextGhost } = getOnionSkinFrames(
              layer.frames,
              activeFrameIdx
            );
            this.drawGhost(previous, tools.onionPreviousColor);
            this.drawGhost(nextGhost, tools.onionNextColor);
          }
          this.context.drawImage(
            this.activeLayerCanvas,
            0,
            0,
            CANVAS_WIDTH,
            CANVAS_HEIGHT
          );
        } else {
          this.drawFrameStrokes(this.context, layer.frames[activeFrameIdx]);
        }
      }
      return;
    }

    this.context.setTransform(
      this.canvas.width / CANVAS_WIDTH,
      0,
      0,
      this.canvas.height / CANVAS_HEIGHT,
      0,
      0
    );
    drawStroke(this.context, {
      color: stroke.color,
      size: stroke.size,
      points: prev ? [prev, next] : [next],
    });

    // When painting on a lower layer, keep visible front layers crisp on top
    for (let layerIdx = project.activeLayerIndex - 1; layerIdx >= 0; layerIdx--) {
      const upperLayer = project.layers[layerIdx];
      const upperFrame = upperLayer.frames[project.activeFrameIndex];
      if (upperLayer.visible && upperFrame?.strokes.length) {
        this.drawFrameStrokes(this.context, upperFrame);
      }
    }
  }
}
