import type { Point, Stroke } from '../types/animation';
import { CANVAS_HEIGHT, CANVAS_WIDTH, type ProjectState } from './projectState';
import type { CanvasRenderer } from './renderer';

function toCanvasPoint(
  clientX: number,
  clientY: number,
  rect: DOMRect
): Point {
  return {
    x: ((clientX - rect.left) * CANVAS_WIDTH) / rect.width,
    y: ((clientY - rect.top) * CANVAS_HEIGHT) / rect.height,
  };
}

export interface PointerDrawingOptions {
  canStartStroke?: (e: PointerEvent) => boolean;
  onDrawingChange?: (isDrawing: boolean) => void;
}

export class PointerDrawingController {
  private pointerId: number | null = null;
  private stroke: Stroke | null = null;
  private strokeStartTime = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly cursor: HTMLElement,
    private readonly state: ProjectState,
    private readonly renderer: CanvasRenderer,
    private readonly onCommit: (stroke: Stroke) => void,
    private readonly options: PointerDrawingOptions = {}
  ) {
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointercancel', this.handlePointerCancel);
    canvas.addEventListener('lostpointercapture', this.handleLostCapture);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.removeEventListener('lostpointercapture', this.handleLostCapture);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.start(e);
  };

  private handlePointerMove = (e: PointerEvent) => {
    this.move(e);
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (e.pointerId === this.pointerId) {
      this.append(e);
      this.finish();
      if (e.pointerType === 'touch') {
        this.hideCursor();
      }
    }
  };

  private handlePointerCancel = (e: PointerEvent) => {
    if (e.pointerId === this.pointerId) {
      this.finish();
      this.hideCursor();
    }
  };

  private handleLostCapture = (e: PointerEvent) => {
    if (e.pointerId === this.pointerId) {
      this.finish();
    }
  };

  private handlePointerLeave = () => {
    this.hideCursor();
  };

  private handleWindowBlur = () => {
    this.finish();
    this.hideCursor();
  };

  private handleVisibilityChange = () => {
    if (document.hidden) {
      this.finish();
      this.hideCursor();
    }
  };

  private start(e: PointerEvent): void {
    if (this.state.locked) return;

    if (e.button !== 0) {
      if (e.pointerType === 'pen') {
        e.preventDefault();
      }
      return;
    }

    if (this.pointerId !== null) {
      if (e.isPrimary && !this.canvas.hasPointerCapture(this.pointerId)) {
        this.finish();
      } else {
        return;
      }
    }

    if (
      !e.isPrimary ||
      (this.options.canStartStroke && !this.options.canStartStroke(e))
    ) {
      return;
    }
    e.preventDefault();
    this.canvas.focus({ preventScroll: true });
    this.pointerId = e.pointerId;
    this.strokeStartTime = performance.now();
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore browsers/devices that reject pointer capture for synthetic/pen events
    }
    this.stroke = {
      color: this.state.tools.brushColor,
      size: this.state.tools.brushSize,
      ...(this.state.tools.eraserEnabled ? { erase: true } : {}),
      points: [],
    };
    this.renderer.beginActiveStroke(this.stroke);
    this.options.onDrawingChange?.(true);
    this.append(e);
    this.updateCursor(e);
  }

  private move(e: PointerEvent): void {
    this.updateCursor(e);
    if (e.pointerId !== this.pointerId) return;
    e.preventDefault();
    const events = e.getCoalescedEvents?.();
    for (const ev of events?.length ? events : [e]) {
      this.append(ev);
    }
  }

  private append(e: PointerEvent): void {
    if (!this.stroke) return;
    const pt = toCanvasPoint(e.clientX, e.clientY, this.canvas.getBoundingClientRect());
    const last = this.stroke.points.at(-1);
    if (last && Math.hypot(last.x - pt.x, last.y - pt.y) < 0.05) {
      return;
    }
    this.stroke.points.push(pt);
    this.renderer.drawIncrement(this.stroke, last, pt);
  }

  /**
   * Called when a second finger touches down (pinch-to-zoom / two-finger pan).
   * Cancels an accidental tiny initial tap without committing to history; otherwise commits the stroke.
   */
  interruptForGesture(): void {
    if (!this.stroke) return;
    const pts = this.stroke.points;
    const elapsed = performance.now() - this.strokeStartTime;
    let span = 0;
    if (pts.length > 1) {
      const first = pts[0];
      for (let i = 1; i < pts.length; i++) {
        span = Math.max(span, Math.hypot(pts[i].x - first.x, pts[i].y - first.y));
      }
    }
    if (elapsed < 240 && span < 24) {
      this.cancel();
    } else {
      this.finish();
    }
  }

  cancel(): void {
    const pointerId = this.pointerId;
    const hadStroke = this.stroke !== null;
    this.stroke = null;
    this.pointerId = null;
    this.renderer.endActiveStroke();
    if (pointerId !== null && this.canvas.hasPointerCapture(pointerId)) {
      this.canvas.releasePointerCapture(pointerId);
    }
    if (hadStroke) {
      this.options.onDrawingChange?.(false);
      this.renderer.renderEditingView();
    }
  }

  finish(): void {
    const stroke = this.stroke;
    const pointerId = this.pointerId;
    const hadStroke = stroke !== null;
    this.stroke = null;
    this.pointerId = null;
    this.renderer.endActiveStroke();
    if (pointerId !== null && this.canvas.hasPointerCapture(pointerId)) {
      this.canvas.releasePointerCapture(pointerId);
    }
    if (hadStroke) {
      this.options.onDrawingChange?.(false);
    }
    if (stroke?.points.length) {
      this.onCommit(stroke);
    }
  }

  hideCursor(): void {
    this.cursor.hidden = true;
  }

  refreshCursorSize(): void {
    if (this.cursor.hidden) return;
    const rect = this.canvas.getBoundingClientRect();
    const scale = rect.width / CANVAS_WIDTH;
    const diameter = Math.max(3, this.state.tools.brushSize * scale);
    this.cursor.style.width = `${diameter}px`;
    this.cursor.style.height = `${diameter}px`;
  }

  private updateCursor(e: PointerEvent): void {
    if (this.state.locked || e.pointerType === 'touch') {
      this.hideCursor();
      return;
    }
    const canvasRect = this.canvas.getBoundingClientRect();
    const viewportRect =
      this.cursor.parentElement?.getBoundingClientRect() ?? canvasRect;
    const pt = toCanvasPoint(e.clientX, e.clientY, canvasRect);
    const scale = canvasRect.width / CANVAS_WIDTH;
    const diameter = Math.max(3, this.state.tools.brushSize * scale);
    this.cursor.style.width = `${diameter}px`;
    this.cursor.style.height = `${diameter}px`;
    this.cursor.style.left = `${e.clientX - viewportRect.left}px`;
    this.cursor.style.top = `${e.clientY - viewportRect.top}px`;
    this.cursor.hidden =
      pt.x < 0 || pt.y < 0 || pt.x > CANVAS_WIDTH || pt.y > CANVAS_HEIGHT;
  }
}
