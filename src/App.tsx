import { Minus, Pipette, Plus, X } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { BunnyLogoSvg } from './components/BunnyLogoSvg';
import {
  ColorPickerPopover,
  recordRecentColor,
  type ColorAnchorRect,
} from './components/ColorPickerPopover';
import { OfflineIndicator } from './components/PWAInstallButton';
import { SnowCanvas } from './components/SnowCanvas';
import type { ThemeColorField } from './components/ThemeMenuModal';
import type { GifExporter } from './engine/gifExporter';
import { PlaybackController } from './engine/playback';
import { PointerDrawingController } from './engine/pointerDrawing';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DEFAULT_BG_DARK,
  DEFAULT_BG_DIM,
  DEFAULT_BG_DIM_COLOR,
  DEFAULT_BG_LIGHT,
  DEFAULT_BRUSH_SIZE,
  DEFAULT_FPS,
  DEFAULT_OUTLINE,
  DEFAULT_TEXT_DARK,
  DEFAULT_TEXT_LIGHT,
  ProjectState,
  clampFps,
  clampInt,
} from './engine/projectState';
import { CanvasRenderer } from './engine/renderer';
import type { SequenceExporter } from './engine/sequenceExporter';
import { ProjectStorage } from './engine/storage';
import { generateRandomTheme, interpolateTheme } from './engine/themeCode';
import type {
  ExportGifMode,
  LayerIndex,
  LayoutMode,
  ThemeSettings,
} from './types/animation';

const LogoMenuModal = lazy(() =>
  import('./components/LogoMenuModal').then((m) => ({
    default: m.LogoMenuModal,
  }))
);

const ThemeMenuModal = lazy(() =>
  import('./components/ThemeMenuModal').then((m) => ({
    default: m.ThemeMenuModal,
  }))
);

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    return `rgba(43, 53, 61, ${alpha})`;
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(43, 53, 61, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function applyThemeDomVariables(theme: ThemeSettings): void {
  const bgLight = theme.bgLight || DEFAULT_BG_LIGHT;
  const bgDark = theme.bgDark || DEFAULT_BG_DARK;
  const outlineColor = theme.outlineColor || DEFAULT_OUTLINE;
  const textLight = theme.textLight || DEFAULT_TEXT_LIGHT;
  const textDark = theme.textDark || DEFAULT_TEXT_DARK;
  const bgDimColor = theme.bgDimColor || DEFAULT_BG_DIM_COLOR;
  const bgDim = clampInt(theme.bgDim, 0, 100, DEFAULT_BG_DIM);

  const style = document.documentElement.style;
  style.setProperty('--bg-light', bgLight);
  style.setProperty('--bg-dark', bgDark);
  style.setProperty('--outline', outlineColor);
  style.setProperty('--text-light', textLight);
  style.setProperty('--text-dark', textDark);
  style.setProperty('--bg-dim-overlay', hexToRgba(bgDimColor, bgDim / 100));
  document.body.classList.toggle('bg-solid', Boolean(theme.solidBg));
}

interface LayerUiSnapshot {
  visible: boolean;
  frameIds: string[];
}

type LayerUiTuple = [
  LayerUiSnapshot,
  LayerUiSnapshot,
  LayerUiSnapshot,
  LayerUiSnapshot,
];

interface UiSnapshot {
  backgroundColor: string;
  brushColor: string;
  brushSize: number;
  eraserEnabled: boolean;
  fps: number;
  layoutMode: LayoutMode;
  onionEnabled: boolean;
  onionPreviousColor: string;
  onionNextColor: string;
  theme: ThemeSettings;
  layers: LayerUiTuple;
  revealedLayerCount: number;
  activeLayerIndex: LayerIndex;
  activeFrameIndex: number;
  canUndo: boolean;
  canRedo: boolean;
  canDeleteOrClear: boolean;
  isOnlyFrame: boolean;
  isPlaying: boolean;
  isExporting: boolean;
  locked: boolean;
}

function readUiSnapshot(state: ProjectState): UiSnapshot {
  return {
    backgroundColor: state.project.backgroundColor,
    brushColor: state.tools.brushColor,
    brushSize: state.tools.brushSize,
    eraserEnabled: state.tools.eraserEnabled,
    fps: state.project.fps,
    layoutMode: state.project.layoutMode,
    onionEnabled: state.tools.onionEnabled,
    onionPreviousColor: state.tools.onionPreviousColor,
    onionNextColor: state.tools.onionNextColor,
    theme: { ...state.theme },
    layers: [
      {
        visible: state.project.layers[0].visible,
        frameIds: state.project.layers[0].frames.map((f) => f.id),
      },
      {
        visible: state.project.layers[1].visible,
        frameIds: state.project.layers[1].frames.map((f) => f.id),
      },
      {
        visible: state.project.layers[2].visible,
        frameIds: state.project.layers[2].frames.map((f) => f.id),
      },
      {
        visible: state.project.layers[3].visible,
        frameIds: state.project.layers[3].frames.map((f) => f.id),
      },
    ],
    revealedLayerCount: state.project.revealedLayerCount,
    activeLayerIndex: state.project.activeLayerIndex,
    activeFrameIndex: state.project.activeFrameIndex,
    canUndo: state.history.canUndo,
    canRedo: state.history.canRedo,
    canDeleteOrClear: state.canDeleteOrClear,
    isOnlyFrame: state.activeLayer.frames.length === 1,
    isPlaying: state.isPlaying,
    isExporting: state.isExporting,
    locked: state.locked,
  };
}

function LayerEyeIcon({ visible }: { visible: boolean }) {
  return (
    <svg viewBox="0 0 44 30" aria-hidden="true">
      <path
        className="eye-sclera"
        d="M3 15 C11 3 33 3 41 15 C33 27 11 27 3 15 Z"
      />
      <circle className="eye-pupil" cx="22" cy="15" r="6" />
      {!visible && <path className="eye-slash" d="M7 25 L37 5" />}
    </svg>
  );
}

const LAYER_INDICES: readonly LayerIndex[] = [0, 1, 2, 3];
const MIN_CANVAS_ZOOM = 1;
const MAX_CANVAS_ZOOM = 8;

type ColorPickerTarget =
  | { kind: 'brush' }
  | { kind: 'background' }
  | { kind: 'onionPrev' }
  | { kind: 'onionNext' }
  | { kind: 'theme'; field: ThemeColorField };

interface ActiveColorPickerState {
  target: ColorPickerTarget;
  title: string;
  anchorRect: ColorAnchorRect;
}

interface EyedropperSession {
  target: ColorPickerTarget;
  returnToThemeModal: boolean;
}

interface EyedropperPreview {
  left: number;
  top: number;
  hex: string;
}

function rectFromTarget(el: HTMLElement): ColorAnchorRect {
  const r = el.getBoundingClientRect();
  return {
    left: r.left,
    top: r.top,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
  };
}

export default function App() {
  const appRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<HTMLElement>(null);
  const sliderTrackRef = useRef<HTMLDivElement>(null);
  const sliderThumbRef = useRef<HTMLDivElement>(null);
  const fpsBoxRef = useRef<HTMLLabelElement>(null);

  const stateRef = useRef<ProjectState | null>(null);
  const storageRef = useRef<ProjectStorage | null>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const pointerRef = useRef<PointerDrawingController | null>(null);
  const playbackRef = useRef<PlaybackController | null>(null);
  const gifExporterRef = useRef<GifExporter | null>(null);
  const seqExporterRef = useRef<SequenceExporter | null>(null);

  const bgStartRef = useRef<string | null>(null);
  const statusTimerRef = useRef<number>(0);
  const sliderPointerIdRef = useRef<number | null>(null);
  const suppressFrameClickRef = useRef(false);
  const viewRef = useRef({ zoom: 1, panX: 0, panY: 0, vw: 0, vh: 0 });
  const zoomGestureBlockRef = useRef(false);
  const spacePressedRef = useRef(false);
  const zoomResizeTimerRef = useRef<number>(0);
  const eyedropperActiveRef = useRef(false);

  const [ui, setUi] = useState<UiSnapshot>(() =>
    readUiSnapshot(new ProjectState())
  );
  const [fpsText, setFpsText] = useState(String(DEFAULT_FPS));
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [logoMenuOpen, setLogoMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [activeColorPicker, setActiveColorPicker] =
    useState<ActiveColorPickerState | null>(null);
  const [eyedropperSession, setEyedropperSession] =
    useState<EyedropperSession | null>(null);
  const [eyedropperPreview, setEyedropperPreview] =
    useState<EyedropperPreview | null>(null);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [isDrawingStroke, setIsDrawingStroke] = useState(false);
  const [isSpacePanMode, setIsSpacePanMode] = useState(false);
  const [animatedLogo, setAnimatedLogo] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('hypax-bunny-animated') === '1';
    } catch {
      return false;
    }
  });
  const [rainbowThemeActive, setRainbowThemeActive] = useState(false);
  const themeMenuOpenRef = useRef(false);
  themeMenuOpenRef.current = themeMenuOpen;

  eyedropperActiveRef.current = eyedropperSession !== null;

  const toggleAnimatedLogo = useCallback(() => {
    setAnimatedLogo((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('hypax-bunny-animated', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const toggleRainbowTheme = useCallback(() => {
    setRainbowThemeActive((prev) => !prev);
  }, []);

  const showMessage = useCallback((msg: string, autoHide = true) => {
    window.clearTimeout(statusTimerRef.current);
    setStatusMessage(msg);
    if (autoHide) {
      statusTimerRef.current = window.setTimeout(() => {
        setStatusMessage(null);
      }, 5000);
    }
  }, []);

  const syncUi = useCallback(() => {
    const state = stateRef.current;
    if (!state) return;
    setUi(readUiSnapshot(state));
    setFpsText(String(state.project.fps));
  }, []);

  const refreshView = useCallback(() => {
    const state = stateRef.current;
    const renderer = rendererRef.current;
    if (!state || !renderer) return;
    if (state.isPlaying) {
      renderer.renderPlaybackFrame();
    } else {
      renderer.renderEditingView();
    }
  }, []);

  const syncAll = useCallback(() => {
    refreshView();
    syncUi();
  }, [refreshView, syncUi]);

  const scheduleSave = useCallback(() => {
    const state = stateRef.current;
    const storage = storageRef.current;
    if (state && storage) {
      storage.schedule(state);
    }
  }, []);

  const syncCanvasBackingForZoom = useCallback(
    (zoom: number, immediate: boolean) => {
      window.clearTimeout(zoomResizeTimerRef.current);
      const applyResize = () => {
        const renderer = rendererRef.current;
        if (!renderer) return;
        if (renderer.resizeForDisplay(zoom)) {
          refreshView();
        }
      };
      if (immediate) {
        applyResize();
      } else {
        zoomResizeTimerRef.current = window.setTimeout(applyResize, 140);
      }
    },
    [refreshView]
  );

  const applyCanvasTransform = useCallback(
    (
      rawZoom: number,
      rawPanX: number,
      rawPanY: number,
      immediateBackingSync = false,
      deferBackingSync = false
    ) => {
      const viewport = viewportRef.current;
      const stage = stageRef.current;
      const prevZoom = viewRef.current.zoom;
      const zoom = Math.max(MIN_CANVAS_ZOOM, Math.min(MAX_CANVAS_ZOOM, rawZoom));
      const vw = viewport?.clientWidth || viewRef.current.vw;
      const vh = viewport?.clientHeight || viewRef.current.vh;
      const minX = vw > 0 ? vw - vw * zoom : 0;
      const minY = vh > 0 ? vh - vh * zoom : 0;
      const panX = zoom <= 1 ? 0 : Math.max(minX, Math.min(0, rawPanX));
      const panY = zoom <= 1 ? 0 : Math.max(minY, Math.min(0, rawPanY));

      viewRef.current = { zoom, panX, panY, vw, vh };

      if (stage) {
        stage.style.transform =
          zoom <= 1 && panX === 0 && panY === 0
            ? ''
            : `translate3d(${panX}px, ${panY}px, 0) scale(${zoom})`;
      }

      setZoomPercent(Math.round(zoom * 100));
      pointerRef.current?.refreshCursorSize();
      if (!deferBackingSync && (immediateBackingSync || Math.abs(zoom - prevZoom) > 0.001)) {
        syncCanvasBackingForZoom(zoom, immediateBackingSync);
      }
    },
    [syncCanvasBackingForZoom]
  );

  const zoomAtViewportPoint = useCallback(
    (
      nextZoom: number,
      anchorVx: number,
      anchorVy: number,
      immediate = false
    ) => {
      const cur = viewRef.current;
      const clamped = Math.max(
        MIN_CANVAS_ZOOM,
        Math.min(MAX_CANVAS_ZOOM, nextZoom)
      );
      const ux = (anchorVx - cur.panX) / cur.zoom;
      const uy = (anchorVy - cur.panY) / cur.zoom;
      const nextPanX = anchorVx - ux * clamped;
      const nextPanY = anchorVy - uy * clamped;
      applyCanvasTransform(clamped, nextPanX, nextPanY, immediate);
    },
    [applyCanvasTransform]
  );

  const zoomByFactor = useCallback(
    (factor: number) => {
      const viewport = viewportRef.current;
      const vw = viewport?.clientWidth || viewRef.current.vw || 1;
      const vh = viewport?.clientHeight || viewRef.current.vh || 1;
      zoomAtViewportPoint(
        viewRef.current.zoom * factor,
        vw / 2,
        vh / 2,
        true
      );
    },
    [zoomAtViewportPoint]
  );

  const resetZoom = useCallback(() => {
    applyCanvasTransform(1, 0, 0, true);
  }, [applyCanvasTransform]);

  useEffect(() => {
    let disposed = false;

    async function init() {
      const storage = new ProjectStorage();
      storageRef.current = storage;
      const loadResult = await storage.load();
      if (disposed) return;

      let state: ProjectState;
      let startupMessage = '';

      if (loadResult.kind === 'ok') {
        state = new ProjectState(loadResult.snapshot);
      } else if (loadResult.kind === 'corrupt') {
        state = new ProjectState();
        try {
          await storage.clear();
          startupMessage = `${loadResult.reason} Создан новый пустой проект.`;
        } catch (err) {
          storage.disable();
          startupMessage =
            err instanceof Error
              ? err.message
              : 'Не удалось очистить повреждённое сохранение. Автосохранение отключено.';
        }
      } else if (loadResult.kind === 'unavailable') {
        state = new ProjectState();
        storage.disable();
        startupMessage = `${loadResult.reason} Текущая сессия работает без автосохранения.`;
      } else {
        state = new ProjectState();
      }

      if (disposed) return;
      stateRef.current = state;
      document.documentElement.style.setProperty(
        '--previous',
        state.tools.onionPreviousColor
      );
      document.documentElement.style.setProperty(
        '--next',
        state.tools.onionNextColor
      );
      applyThemeDomVariables(state.theme);

      const canvas = canvasRef.current;
      const cursor = cursorRef.current;
      if (!canvas || !cursor) return;

      const renderer = new CanvasRenderer(canvas, state);
      rendererRef.current = renderer;

      const pointer = new PointerDrawingController(
        canvas,
        cursor,
        state,
        renderer,
        (stroke) => {
          if (state.commitStroke(stroke)) {
            syncAll();
            scheduleSave();
          }
        },
        {
          canStartStroke: () =>
            !zoomGestureBlockRef.current &&
            !spacePressedRef.current &&
            !eyedropperActiveRef.current,
          onDrawingChange: (active) => setIsDrawingStroke(active),
        }
      );
      pointerRef.current = pointer;

      const playback = new PlaybackController(
        state,
        () => {
          renderer.renderPlaybackFrame();
          syncUi();
        },
        () => {
          syncAll();
          scheduleSave();
        }
      );
      playbackRef.current = playback;

      storage.setErrorHandler((err) => {
        showMessage(`${err.message} Автосохранение не выполнено.`);
      });

      const handleResize = () => {
        pointer.finish();
        if (renderer.resizeForDisplay(viewRef.current.zoom)) {
          refreshView();
        }
      };
      window.addEventListener('resize', handleResize);

      syncAll();
      if (loadResult.kind === 'empty' && storage.isEnabled) {
        scheduleSave();
      }
      if (startupMessage) {
        showMessage(startupMessage, false);
      }

      return () => {
        window.removeEventListener('resize', handleResize);
        playback.stop();
        pointer.destroy();
      };
    }

    let cleanupFn: (() => void) | undefined;
    init()
      .then((fn) => {
        cleanupFn = fn;
      })
      .catch((err) => {
        showMessage(
          err instanceof Error ? err.message : 'Не удалось запустить приложение.',
          false
        );
        console.error(err);
      });

    return () => {
      disposed = true;
      window.clearTimeout(statusTimerRef.current);
      window.clearTimeout(zoomResizeTimerRef.current);
      cleanupFn?.();
    };
  }, [refreshView, scheduleSave, showMessage, syncAll, syncUi]);

  // Keep canvas crisp and re-clamp pan/zoom on viewport resizes & layout mode switches
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const syncViewportSize = () => {
      const vw = viewport.clientWidth;
      const vh = viewport.clientHeight;
      if (vw <= 0 || vh <= 0) return;
      const prev = viewRef.current;
      const scaledPanX = prev.vw > 0 ? prev.panX * (vw / prev.vw) : prev.panX;
      const scaledPanY = prev.vh > 0 ? prev.panY * (vh / prev.vh) : prev.panY;
      viewRef.current.vw = vw;
      viewRef.current.vh = vh;
      applyCanvasTransform(prev.zoom, scaledPanX, scaledPanY, true);
    };

    syncViewportSize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncViewportSize);
      ro.observe(viewport);
      return () => ro.disconnect();
    }
    return undefined;
  }, [applyCanvasTransform, ui.layoutMode]);

  // Canvas zoom & pan: pinch-to-zoom + 2-finger pan, wheel zoom, middle/right/Space-drag pan
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const activeTouches = new Map<number, { x: number; y: number }>();
    let pinchActive = false;
    let prevMidX = 0;
    let prevMidY = 0;
    let prevDist = 0;

    let mousePanPointerId: number | null = null;
    let mousePanLastX = 0;
    let mousePanLastY = 0;

    const resetAllGestures = () => {
      activeTouches.clear();
      pinchActive = false;
      prevDist = 0;
      mousePanPointerId = null;
      zoomGestureBlockRef.current = false;
    };

    const getTwoTouchMetrics = () => {
      const pts = Array.from(activeTouches.values());
      const a = pts[0];
      const b = pts[1];
      return {
        midX: (a.x + b.x) / 2,
        midY: (a.y + b.y) / 2,
        dist: Math.hypot(b.x - a.x, b.y - a.y),
      };
    };

    const onPointerDownCapture = (e: PointerEvent) => {
      if (eyedropperActiveRef.current) return;

      if (e.pointerType === 'touch') {
        // Self-heal if an earlier touch missed pointerup/pointercancel (e.g. OS gesture)
        if (e.isPrimary && activeTouches.size > 0) {
          activeTouches.clear();
          pinchActive = false;
          prevDist = 0;
          zoomGestureBlockRef.current = false;
        }
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouches.size >= 2) {
          if (!pinchActive) {
            pinchActive = true;
            zoomGestureBlockRef.current = true;
            pointerRef.current?.interruptForGesture();
            pointerRef.current?.hideCursor();
          }
          const metrics = getTwoTouchMetrics();
          prevMidX = metrics.midX;
          prevMidY = metrics.midY;
          prevDist = metrics.dist;
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }

      const isPanTrigger =
        e.button === 1 ||
        (e.button === 2 && viewRef.current.zoom > 1) ||
        (e.button === 0 && spacePressedRef.current && viewRef.current.zoom > 1);
      if (isPanTrigger && mousePanPointerId === null) {
        mousePanPointerId = e.pointerId;
        mousePanLastX = e.clientX;
        mousePanLastY = e.clientY;
        zoomGestureBlockRef.current = true;
        try {
          viewport.setPointerCapture?.(e.pointerId);
        } catch {
          // ignore
        }
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onPointerMoveCapture = (e: PointerEvent) => {
      if (eyedropperActiveRef.current) return;

      if (e.pointerType === 'touch') {
        if (!activeTouches.has(e.pointerId)) return;
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinchActive) {
          if (activeTouches.size >= 2) {
            const metrics = getTwoTouchMetrics();
            if (prevDist > 1) {
              const rect = viewport.getBoundingClientRect();
              const prevVx = prevMidX - rect.left;
              const prevVy = prevMidY - rect.top;
              const newVx = metrics.midX - rect.left;
              const newVy = metrics.midY - rect.top;
              const cur = viewRef.current;
              const nextZoom = Math.max(
                MIN_CANVAS_ZOOM,
                Math.min(MAX_CANVAS_ZOOM, cur.zoom * (metrics.dist / prevDist))
              );
              const ux = (prevVx - cur.panX) / cur.zoom;
              const uy = (prevVy - cur.panY) / cur.zoom;
              const nextPanX = newVx - ux * nextZoom;
              const nextPanY = newVy - uy * nextZoom;
              applyCanvasTransform(nextZoom, nextPanX, nextPanY, false, true);
            }
            prevMidX = metrics.midX;
            prevMidY = metrics.midY;
            prevDist = metrics.dist;
          }
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }

      if (e.pointerId === mousePanPointerId) {
        const dx = e.clientX - mousePanLastX;
        const dy = e.clientY - mousePanLastY;
        mousePanLastX = e.clientX;
        mousePanLastY = e.clientY;
        const cur = viewRef.current;
        applyCanvasTransform(cur.zoom, cur.panX + dx, cur.panY + dy, false, true);
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const finishTouchOrMousePan = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (!activeTouches.has(e.pointerId)) return;
        activeTouches.delete(e.pointerId);
        if (pinchActive) {
          if (activeTouches.size === 1) {
            prevDist = 0;
          } else if (activeTouches.size === 0) {
            pinchActive = false;
            prevDist = 0;
            zoomGestureBlockRef.current = false;
            syncCanvasBackingForZoom(viewRef.current.zoom, true);
          }
        }
        return;
      }

      if (e.pointerId === mousePanPointerId) {
        mousePanPointerId = null;
        zoomGestureBlockRef.current = false;
        if (viewport.hasPointerCapture?.(e.pointerId)) {
          viewport.releasePointerCapture(e.pointerId);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (stateRef.current?.locked || e.deltaY === 0 || eyedropperActiveRef.current) {
        return;
      }
      e.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const vx = e.clientX - rect.left;
      const vy = e.clientY - rect.top;
      const sensitivity = e.ctrlKey ? 0.01 : 0.0018;
      const factor = Math.exp(-e.deltaY * sensitivity);
      zoomAtViewportPoint(viewRef.current.zoom * factor, vx, vy, false);
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onWindowBlurOrHide = () => {
      if (document.hidden || !document.hasFocus()) {
        resetAllGestures();
      }
    };

    viewport.addEventListener('pointerdown', onPointerDownCapture, {
      capture: true,
    });
    viewport.addEventListener('pointermove', onPointerMoveCapture, {
      capture: true,
    });
    window.addEventListener('pointerup', finishTouchOrMousePan, {
      capture: true,
    });
    window.addEventListener('pointercancel', finishTouchOrMousePan, {
      capture: true,
    });
    window.addEventListener('blur', resetAllGestures);
    document.addEventListener('visibilitychange', onWindowBlurOrHide);
    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('contextmenu', onContextMenu);

    return () => {
      resetAllGestures();
      viewport.removeEventListener('pointerdown', onPointerDownCapture, {
        capture: true,
      });
      viewport.removeEventListener('pointermove', onPointerMoveCapture, {
        capture: true,
      });
      window.removeEventListener('pointerup', finishTouchOrMousePan, {
        capture: true,
      });
      window.removeEventListener('pointercancel', finishTouchOrMousePan, {
        capture: true,
      });
      window.removeEventListener('blur', resetAllGestures);
      document.removeEventListener('visibilitychange', onWindowBlurOrHide);
      viewport.removeEventListener('wheel', onWheel);
      viewport.removeEventListener('contextmenu', onContextMenu);
    };
  }, [
    applyCanvasTransform,
    syncCanvasBackingForZoom,
    ui.layoutMode,
    zoomAtViewportPoint,
  ]);

  // Auto-scroll active frame button into view horizontally inside timeline
  useEffect(() => {
    const scroller = timelineRef.current;
    if (!scroller) return;
    const activeBtn = scroller.querySelector<HTMLElement>(
      '.frame-num-btn[aria-current="true"]'
    );
    if (!activeBtn) return;
    const scrollerRect = scroller.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const left = btnRect.left - scrollerRect.left + scroller.scrollLeft;
    const right = left + btnRect.width;
    if (left < scroller.scrollLeft) {
      scroller.scrollLeft = left - 4;
    } else if (right > scroller.scrollLeft + scroller.clientWidth) {
      scroller.scrollLeft = right - scroller.clientWidth + 4;
    }
  }, [ui.activeLayerIndex, ui.activeFrameIndex, ui.layers, ui.layoutMode]);

  const runHistoryAction = useCallback(
    (action: (state: ProjectState) => boolean) => {
      const state = stateRef.current;
      if (!state) return;
      pointerRef.current?.finish();
      if (action(state)) {
        syncAll();
        scheduleSave();
      }
    },
    [scheduleSave, syncAll]
  );

  const applyBrushSize = useCallback(
    (nextSize: number) => {
      const state = stateRef.current;
      if (!state || state.locked) return;
      pointerRef.current?.finish();
      const clamped = clampInt(nextSize, 1, 100, DEFAULT_BRUSH_SIZE);
      if (state.tools.brushSize === clamped) return;
      state.tools.brushSize = clamped;
      setUi((prev) => ({ ...prev, brushSize: clamped }));
      pointerRef.current?.refreshCursorSize();
      scheduleSave();
    },
    [scheduleSave]
  );

  const applyFps = useCallback(
    (nextFps: number) => {
      const state = stateRef.current;
      if (!state) return;
      const clamped = clampFps(nextFps);
      state.project.fps = clamped;
      setUi((prev) => ({ ...prev, fps: clamped }));
      setFpsText(String(clamped));
      playbackRef.current?.retime();
      scheduleSave();
    },
    [scheduleSave]
  );

  const applyTheme = useCallback(
    (nextTheme: ThemeSettings) => {
      const state = stateRef.current;
      if (!state) return;
      setRainbowThemeActive(false);
      state.theme = { ...nextTheme };
      applyThemeDomVariables(state.theme);
      setUi((prev) => ({ ...prev, theme: { ...nextTheme } }));
      scheduleSave();
    },
    [scheduleSave]
  );

  useEffect(() => {
    if (!rainbowThemeActive) return;
    const state = stateRef.current;
    if (!state) return;

    const LEG_DURATION_MS = 7500;
    let fromTheme: ThemeSettings = { ...state.theme };
    let toTheme: ThemeSettings = generateRandomTheme(fromTheme);
    let legStart = performance.now();
    let lastDomUpdate = 0;
    let lastUiSync = 0;
    let lastSave = legStart;
    let rafId = 0;

    const tick = (now: number) => {
      if (now - lastDomUpdate >= 32) {
        lastDomUpdate = now;
        let elapsed = now - legStart;
        if (elapsed >= LEG_DURATION_MS) {
          fromTheme = toTheme;
          toTheme = generateRandomTheme(fromTheme);
          legStart = now;
          elapsed = 0;
        }
        const t = elapsed / LEG_DURATION_MS;
        const eased = 0.5 - 0.5 * Math.cos(Math.PI * t);
        const curStateTheme = state.theme;
        const next = interpolateTheme(
          fromTheme,
          { ...toTheme, solidBg: curStateTheme.solidBg },
          eased
        );
        state.theme = next;
        applyThemeDomVariables(next);

        if (themeMenuOpenRef.current && now - lastUiSync >= 120) {
          lastUiSync = now;
          setUi((prev) => ({ ...prev, theme: next }));
        }
        if (now - lastSave >= 2500) {
          lastSave = now;
          scheduleSave();
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      setUi((prev) => ({ ...prev, theme: { ...state.theme } }));
      scheduleSave();
    };
  }, [rainbowThemeActive, scheduleSave]);

  const applyLayoutMode = useCallback(
    (nextMode: LayoutMode) => {
      const state = stateRef.current;
      if (!state || state.project.layoutMode === nextMode) return;
      pointerRef.current?.finish();
      state.project.layoutMode = nextMode;
      setUi((prev) => ({ ...prev, layoutMode: nextMode }));
      scheduleSave();
    },
    [scheduleSave]
  );

  const commitBackgroundChange = useCallback(() => {
    const state = stateRef.current;
    const startColor = bgStartRef.current;
    bgStartRef.current = null;
    if (!state || startColor === null) return;
    const current = state.project.backgroundColor.toLowerCase();
    if (startColor === current) {
      state.project.backgroundColor = current;
      return;
    }
    state.project.backgroundColor = startColor;
    if (state.commitBackgroundColor(startColor, current)) {
      syncAll();
      scheduleSave();
    }
  }, [scheduleSave, syncAll]);

  const applyTargetColor = useCallback(
    (target: ColorPickerTarget, rawHex: string, commitBgImmediately = false) => {
      const state = stateRef.current;
      if (!state) return;
      const nextColor = rawHex.toLowerCase();

      if (target.kind === 'brush') {
        if (state.locked) return;
        pointerRef.current?.finish();
        state.tools.brushColor = nextColor;
        setUi((prev) => ({ ...prev, brushColor: nextColor }));
        scheduleSave();
      } else if (target.kind === 'background') {
        if (state.locked) return;
        pointerRef.current?.finish();
        if (commitBgImmediately) {
          const prevColor = bgStartRef.current ?? state.project.backgroundColor;
          bgStartRef.current = null;
          if (prevColor !== nextColor) {
            state.project.backgroundColor = prevColor;
            state.commitBackgroundColor(prevColor, nextColor);
          }
          syncAll();
          scheduleSave();
        } else {
          if (bgStartRef.current === null) {
            bgStartRef.current = state.project.backgroundColor;
          }
          state.project.backgroundColor = nextColor;
          setUi((prev) => ({ ...prev, backgroundColor: nextColor }));
          refreshView();
        }
      } else if (target.kind === 'onionPrev') {
        if (state.locked) return;
        pointerRef.current?.finish();
        state.tools.onionPreviousColor = nextColor;
        document.documentElement.style.setProperty('--previous', nextColor);
        setUi((prev) => ({ ...prev, onionPreviousColor: nextColor }));
        refreshView();
        scheduleSave();
      } else if (target.kind === 'onionNext') {
        if (state.locked) return;
        pointerRef.current?.finish();
        state.tools.onionNextColor = nextColor;
        document.documentElement.style.setProperty('--next', nextColor);
        setUi((prev) => ({ ...prev, onionNextColor: nextColor }));
        refreshView();
        scheduleSave();
      } else if (target.kind === 'theme') {
        applyTheme({
          ...state.theme,
          [target.field]: nextColor,
        });
      }
    },
    [applyTheme, refreshView, scheduleSave, syncAll]
  );

  const openColorPicker = useCallback(
    (target: ColorPickerTarget, title: string, anchorRect: ColorAnchorRect) => {
      const state = stateRef.current;
      if (!state) return;
      if (target.kind !== 'theme' && state.locked) return;
      pointerRef.current?.finish();
      pointerRef.current?.hideCursor();
      if (target.kind === 'background' && bgStartRef.current === null) {
        bgStartRef.current = state.project.backgroundColor;
      }
      setActiveColorPicker({ target, title, anchorRect });
    },
    []
  );

  const closeColorPicker = useCallback(() => {
    setActiveColorPicker((prev) => {
      if (prev?.target.kind === 'background') {
        commitBackgroundChange();
      }
      return null;
    });
  }, [commitBackgroundChange]);

  const sampleCanvasHexAt = useCallback(
    (clientX: number, clientY: number): string | null => {
      const canvas = canvasRef.current;
      const renderer = rendererRef.current;
      if (!canvas || !renderer) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const nx = (clientX - rect.left) / rect.width;
      const ny = (clientY - rect.top) / rect.height;
      if (nx < 0 || ny < 0 || nx > 1 || ny > 1) return null;
      const px = Math.min(
        canvas.width - 1,
        Math.max(0, Math.floor(nx * canvas.width))
      );
      const py = Math.min(
        canvas.height - 1,
        Math.max(0, Math.floor(ny * canvas.height))
      );
      const data = renderer.context.getImageData(px, py, 1, 1).data;
      const toHex = (v: number) => v.toString(16).padStart(2, '0');
      return `#${toHex(data[0])}${toHex(data[1])}${toHex(data[2])}`;
    },
    []
  );

  const finishEyedropper = useCallback(
    (pickedHex: string | null) => {
      setEyedropperPreview(null);
      setEyedropperSession((session) => {
        if (!session) return null;
        if (pickedHex) {
          recordRecentColor(pickedHex);
          applyTargetColor(session.target, pickedHex, true);
        } else if (session.target.kind === 'background') {
          commitBackgroundChange();
        }
        if (session.returnToThemeModal) {
          setThemeMenuOpen(true);
        }
        return null;
      });
    },
    [applyTargetColor, commitBackgroundChange]
  );

  // Non-passive wheel support for brush slider and FPS box
  useEffect(() => {
    const sliderEl = sliderTrackRef.current;
    if (!sliderEl) return;
    const onWheel = (e: WheelEvent) => {
      const state = stateRef.current;
      if (!state || state.locked || e.deltaY === 0) return;
      e.preventDefault();
      applyBrushSize(state.tools.brushSize + (e.deltaY < 0 ? 1 : -1));
    };
    sliderEl.addEventListener('wheel', onWheel, { passive: false });
    return () => sliderEl.removeEventListener('wheel', onWheel);
  }, [applyBrushSize, ui.layoutMode]);

  useEffect(() => {
    const fpsEl = fpsBoxRef.current;
    if (!fpsEl) return;
    const onWheel = (e: WheelEvent) => {
      const state = stateRef.current;
      if (!state || state.isExporting || e.deltaY === 0) return;
      e.preventDefault();
      applyFps(state.project.fps + (e.deltaY < 0 ? 1 : -1));
    };
    fpsEl.addEventListener('wheel', onWheel, { passive: false });
    return () => fpsEl.removeEventListener('wheel', onWheel);
  }, [applyFps, ui.layoutMode]);

  // Non-passive wheel support on timeline (vertical wheel pans frame strip horizontally)
  useEffect(() => {
    const tl = timelineRef.current;
    if (!tl) return;
    const onWheel = (e: WheelEvent) => {
      if (tl.scrollWidth <= tl.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        tl.scrollLeft += e.deltaY;
      }
    };
    tl.addEventListener('wheel', onWheel, { passive: false });
    return () => tl.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (eyedropperSession) {
          finishEyedropper(null);
          return;
        }
        if (activeColorPicker) {
          closeColorPicker();
          return;
        }
        if (themeMenuOpen) {
          setThemeMenuOpen(false);
          return;
        }
        if (logoMenuOpen) {
          setLogoMenuOpen(false);
          return;
        }
      }

      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable
      ) {
        return;
      }
      const appEl = appRef.current;
      if (
        appEl &&
        document.activeElement !== document.body &&
        !appEl.contains(document.activeElement)
      ) {
        return;
      }

      if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (viewRef.current.zoom > 1 && !(target instanceof HTMLButtonElement)) {
          e.preventDefault();
          if (!spacePressedRef.current) {
            spacePressedRef.current = true;
            setIsSpacePanMode(true);
          }
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.code === 'BracketLeft' || e.key === '[' || e.key === '{') {
          const state = stateRef.current;
          if (state && !state.locked) {
            e.preventDefault();
            applyBrushSize(state.tools.brushSize - 1);
          }
          return;
        }
        if (e.code === 'BracketRight' || e.key === ']' || e.key === '}') {
          const state = stateRef.current;
          if (state && !state.locked) {
            e.preventDefault();
            applyBrushSize(state.tools.brushSize + 1);
          }
          return;
        }
        if (e.code === 'KeyE') {
          const state = stateRef.current;
          if (state && !state.locked) {
            e.preventDefault();
            pointerRef.current?.finish();
            state.tools.eraserEnabled = !state.tools.eraserEnabled;
            scheduleSave();
            syncUi();
          }
          return;
        }
        return;
      }

      if (e.altKey) return;

      const code = e.code || `Key${e.key.toUpperCase()}`;
      if (code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        runHistoryAction((s) => s.undo());
      } else if (
        code === 'KeyU' ||
        code === 'KeyY' ||
        (code === 'KeyZ' && e.shiftKey)
      ) {
        e.preventDefault();
        runHistoryAction((s) => s.redo());
      } else if (code === 'Equal' || code === 'NumpadAdd' || e.key === '+') {
        e.preventDefault();
        zoomByFactor(1.25);
      } else if (code === 'Minus' || code === 'NumpadSubtract' || e.key === '-') {
        e.preventDefault();
        zoomByFactor(1 / 1.25);
      } else if (code === 'Digit0' || code === 'Numpad0') {
        e.preventDefault();
        resetZoom();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && spacePressedRef.current) {
        spacePressedRef.current = false;
        setIsSpacePanMode(false);
      }
    };

    const handleWindowBlur = () => {
      if (spacePressedRef.current) {
        spacePressedRef.current = false;
        setIsSpacePanMode(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [
    activeColorPicker,
    applyBrushSize,
    closeColorPicker,
    eyedropperSession,
    finishEyedropper,
    logoMenuOpen,
    resetZoom,
    runHistoryAction,
    scheduleSave,
    syncUi,
    themeMenuOpen,
    zoomByFactor,
  ]);

  const handleTogglePlay = () => {
    const state = stateRef.current;
    const playback = playbackRef.current;
    if (!state || !playback) return;
    pointerRef.current?.finish();
    pointerRef.current?.hideCursor();
    if (state.isPlaying) {
      playback.stop();
    } else {
      playback.start();
    }
    syncUi();
  };

  const handleToggleOnion = () => {
    const state = stateRef.current;
    if (!state || state.locked) return;
    pointerRef.current?.finish();
    state.tools.onionEnabled = !state.tools.onionEnabled;
    refreshView();
    scheduleSave();
    syncUi();
  };

  const handleToggleEraser = () => {
    const state = stateRef.current;
    if (!state || state.locked) return;
    pointerRef.current?.finish();
    state.tools.eraserEnabled = !state.tools.eraserEnabled;
    scheduleSave();
    syncUi();
  };

  const handleToggleLayerVisibility = (layerIndex: LayerIndex) => {
    const state = stateRef.current;
    if (!state || state.locked) return;
    pointerRef.current?.finish();
    if (state.toggleLayerVisibility(layerIndex)) {
      syncAll();
      scheduleSave();
    }
  };

  const handleSelectFrame = (layerIndex: LayerIndex, frameId: string) => {
    if (suppressFrameClickRef.current) return;
    const state = stateRef.current;
    if (!state || state.locked) return;
    pointerRef.current?.finish();
    if (state.selectFrame(layerIndex, frameId)) {
      syncAll();
      scheduleSave();
    }
  };

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const el = timelineRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;

    const startX = e.clientX;
    const startScrollLeft = el.scrollLeft;
    let dragged = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!dragged && Math.abs(dx) > 5) {
        dragged = true;
        suppressFrameClickRef.current = true;
        el.classList.add('timeline--dragging');
      }
      if (dragged) {
        el.scrollLeft = startScrollLeft - dx;
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      el.classList.remove('timeline--dragging');
      if (dragged) {
        window.setTimeout(() => {
          suppressFrameClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const isVertical = ui.layoutMode === 'vertical';

  const updateSliderFromPointer = (clientX: number, clientY: number) => {
    const track = sliderTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (isVertical) {
      const thumbWidth = sliderThumbRef.current?.offsetWidth || 50;
      const travel = Math.max(1, rect.width - thumbWidth);
      const offset = Math.max(
        0,
        Math.min(travel, clientX - rect.left - thumbWidth / 2)
      );
      const ratio = offset / travel;
      applyBrushSize(Math.round(1 + ratio * 99));
    } else {
      const thumbHeight = sliderThumbRef.current?.offsetHeight || 50;
      const travel = Math.max(1, rect.height - thumbHeight);
      const offset = Math.max(
        0,
        Math.min(travel, clientY - rect.top - thumbHeight / 2)
      );
      const ratio = 1 - offset / travel;
      applyBrushSize(Math.round(1 + ratio * 99));
    }
  };

  const handleExportGif = async (mode: ExportGifMode) => {
    const state = stateRef.current;
    const renderer = rendererRef.current;
    if (!state || !renderer || state.locked) return;

    pointerRef.current?.finish();
    pointerRef.current?.hideCursor();
    state.isExporting = true;
    syncAll();

    const { backgroundColor, fps } = state.project;
    const totalFrames = state.playbackFrameCount;
    const exportBg = mode === 'with-background' ? backgroundColor : null;
    const labelPrefix =
      mode === 'with-background' ? 'Сохраняем GIF' : 'Сохраняем GIF без фона';

    try {
      showMessage('Подготовка экспорта GIF…', false);
      const [{ GifExporter }, { formatTimestamp, triggerDownload }] =
        await Promise.all([
          import('./engine/gifExporter'),
          import('./engine/download'),
        ]);
      const gifExporter =
        gifExporterRef.current ??
        (gifExporterRef.current = new GifExporter(renderer));

      const buffer = await gifExporter.export(
        totalFrames,
        exportBg,
        fps,
        (completed, total) => {
          showMessage(`${labelPrefix}… ${completed} / ${total}`, false);
        }
      );
      const stamp = formatTimestamp();
      const fileName =
        mode === 'with-background'
          ? `hypax-sbs-animation-${stamp}.gif`
          : `hypax-sbs-transparent-${stamp}.gif`;
      triggerDownload(new Blob([buffer], { type: 'image/gif' }), fileName);
      showMessage(
        mode === 'with-background'
          ? 'GIF готов. Файл отправлен в загрузки.'
          : 'GIF без фона готов. Файл отправлен в загрузки.'
      );
    } catch (err) {
      showMessage(
        err instanceof Error
          ? err.message
          : 'Не удалось сохранить GIF. Попробуйте ещё раз.'
      );
    } finally {
      state.isExporting = false;
      syncAll();
    }
  };

  const handleExportSequence = async (transparentBg: boolean) => {
    const state = stateRef.current;
    const renderer = rendererRef.current;
    if (!state || !renderer || state.locked) return;

    pointerRef.current?.finish();
    pointerRef.current?.hideCursor();
    state.isExporting = true;
    syncAll();

    const { backgroundColor } = state.project;
    const totalFrames = state.playbackFrameCount;
    const exportBg = transparentBg ? null : backgroundColor;

    try {
      showMessage('Подготовка экспорта секвенции…', false);
      const [{ SequenceExporter }, { formatTimestamp, triggerDownload }] =
        await Promise.all([
          import('./engine/sequenceExporter'),
          import('./engine/download'),
        ]);
      const seqExporter =
        seqExporterRef.current ??
        (seqExporterRef.current = new SequenceExporter(renderer));

      const zipBlob = await seqExporter.exportZip(
        totalFrames,
        exportBg,
        (completed, total) => {
          showMessage(`Экспорт секвенции… ${completed} / ${total}`, false);
        }
      );
      const stamp = formatTimestamp();
      triggerDownload(zipBlob, `hypax-sbs-sequence-${stamp}.zip`);
      showMessage('Секвенция кадров готова. Архив отправлен в загрузки.');
    } catch (err) {
      showMessage(
        err instanceof Error
          ? err.message
          : 'Не удалось сохранить секвенцию кадров. Попробуйте ещё раз.'
      );
    } finally {
      state.isExporting = false;
      syncAll();
    }
  };

  const thumbFractionVertical = (100 - ui.brushSize) / 99;
  const thumbFractionHorizontal = (ui.brushSize - 1) / 99;

  const logoButton = (
    <button
      type="button"
      className="logo"
      aria-label="Меню Hypax_SBS_Animator"
      title="Hypax_SBS_Animator — меню"
      onClick={() => {
        pointerRef.current?.finish();
        pointerRef.current?.hideCursor();
        setLogoMenuOpen(true);
      }}
    >
      <BunnyLogoSvg animated={animatedLogo} buttonContour />
    </button>
  );

  const undoButton = (
    <button
      id="undo"
      type="button"
      className="tool dark-button undo-btn"
      aria-label="Отменить"
      title="Отменить · Ctrl+Z"
      disabled={ui.locked || !ui.canUndo}
      onClick={() => runHistoryAction((s) => s.undo())}
    >
      <svg viewBox="0 0 64 56" aria-hidden="true">
        <path d="M23 11 13 21 26 23 M15 21C58 18 58 46 17 41" />
      </svg>
    </button>
  );

  const redoButton = (
    <button
      id="redo"
      type="button"
      className="tool dark-button redo-btn"
      aria-label="Повторить"
      title="Повторить · Ctrl+U"
      disabled={ui.locked || !ui.canRedo}
      onClick={() => runHistoryAction((s) => s.redo())}
    >
      <svg viewBox="0 0 64 56" aria-hidden="true">
        <path d="M41 11 51 21 38 23 M49 21C6 18 6 46 47 41" />
      </svg>
    </button>
  );

  const playButton = (
    <button
      id="play"
      type="button"
      className={`tool dark-button ${isVertical ? 'play-wide-button' : 'play-pill-button'}`}
      aria-label={
        ui.isPlaying ? 'Остановить анимацию' : 'Воспроизвести анимацию'
      }
      aria-pressed={ui.isPlaying}
      disabled={ui.isExporting}
      title={ui.isPlaying ? 'Остановить анимацию' : 'Воспроизвести анимацию'}
      onClick={handleTogglePlay}
    >
      <svg viewBox={isVertical ? '0 0 100 50' : '0 0 56 96'} aria-hidden="true">
        <circle
          className="play-dot"
          cx={isVertical ? 50 : 28}
          cy={isVertical ? 25 : 48}
          r="10.5"
        />
        <rect
          className="stop-square"
          x={isVertical ? 39 : 17}
          y={isVertical ? 14 : 37}
          width="22"
          height="22"
          rx="4"
        />
      </svg>
    </button>
  );

  const onionButton = (
    <button
      id="onion"
      type="button"
      className={`tool onion-bulb-button${isVertical ? ' onion-bulb-button--plump' : ''}`}
      aria-label="Луковая кожа"
      aria-pressed={ui.onionEnabled}
      disabled={ui.locked}
      title="Показать соседние кадры текущего слоя (луковая кожа)"
      onClick={handleToggleOnion}
    >
      <svg viewBox="0 0 64 70" aria-hidden="true">
        <path
          className="bulb-glass"
          d="M21 44 C20 37 12 31 12 22 A20 19 0 0 1 52 22 C52 31 44 37 43 44 Z"
        />
        <rect
          className="bulb-base"
          x="22"
          y="45"
          width="20"
          height="16"
          rx="5"
        />
      </svg>
    </button>
  );

  const onionSplit = (
    <div className="onion-split" role="group" aria-label="Цвета луковой кожи">
      <button
        id="onion-previous-color"
        type="button"
        className="onion-half onion-half--prev"
        style={{ backgroundColor: ui.onionPreviousColor }}
        disabled={ui.locked}
        aria-label="Цвет предыдущего кадра"
        title="Цвет предыдущего кадра"
        onClick={(e) =>
          openColorPicker(
            { kind: 'onionPrev' },
            'Предыдущий кадр',
            rectFromTarget(e.currentTarget)
          )
        }
      />
      <span className="onion-split-divider" aria-hidden="true" />
      <button
        id="onion-next-color"
        type="button"
        className="onion-half onion-half--next"
        style={{ backgroundColor: ui.onionNextColor }}
        disabled={ui.locked}
        aria-label="Цвет следующего кадра"
        title="Цвет следующего кадра (на последнем кадре — первый кадр петли)"
        onClick={(e) =>
          openColorPicker(
            { kind: 'onionNext' },
            'Следующий кадр',
            rectFromTarget(e.currentTarget)
          )
        }
      />
    </div>
  );

  const addButton = (
    <button
      id="add-frame"
      type="button"
      className={isVertical ? 'dark-button frame-btn-add' : 'frame-split-btn frame-split-btn--add'}
      aria-label="Добавить кадр"
      title="Добавить пустой кадр на активный слой"
      disabled={ui.locked}
      onClick={() => runHistoryAction((s) => s.addFrame())}
    >
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <path d="M22 11 V33 M11 22 H33" />
      </svg>
    </button>
  );

  const deleteButton = (
    <button
      id="delete-frame"
      type="button"
      className={isVertical ? 'dark-button frame-btn-del' : 'frame-split-btn frame-split-btn--del'}
      aria-label={ui.isOnlyFrame ? 'Очистить кадр' : 'Удалить кадр'}
      title={
        ui.isOnlyFrame
          ? 'Очистить единственный кадр слоя'
          : 'Удалить выбранный кадр слоя'
      }
      disabled={ui.locked || !ui.canDeleteOrClear}
      onClick={() => runHistoryAction((s) => s.deleteOrClearFrame())}
    >
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <path d="M11 22 H33" />
      </svg>
    </button>
  );

  const easelControl = (
    <button
      id="background-color"
      type="button"
      className="right-tool easel-control"
      disabled={ui.locked}
      aria-label="Цвет фона"
      title="Цвет фона для всех кадров"
      onClick={(e) =>
        openColorPicker(
          { kind: 'background' },
          'Цвет фона',
          rectFromTarget(e.currentTarget)
        )
      }
    >
      <svg viewBox="0 0 74 68" aria-hidden="true">
        <path
          className="easel-wood"
          d="M37 4 V11 M25 46 L14 64 M49 46 L60 64 M37 48 V61"
        />
        <rect
          x="11"
          y="11"
          width="52"
          height="37"
          rx="4"
          fill={ui.backgroundColor}
          stroke="var(--text-dark)"
          strokeWidth="6"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );

  const jarControl = (
    <button
      id="brush-color"
      type="button"
      className="right-tool jar-control"
      disabled={ui.locked}
      aria-label="Цвет кисти"
      title="Цвет кисти"
      onClick={(e) =>
        openColorPicker(
          { kind: 'brush' },
          'Цвет кисти',
          rectFromTarget(e.currentTarget)
        )
      }
    >
      <svg viewBox="0 0 68 68" aria-hidden="true">
        <defs>
          <clipPath id="brush-jar-clip">
            <path d="M17 15 H51 L57 25 V54 Q57 62 49 62 H19 Q11 62 11 54 V25 Z" />
          </clipPath>
        </defs>
        <path
          d="M17 15 H51 L57 25 V54 Q57 62 49 62 H19 Q11 62 11 54 V25 Z"
          fill="rgba(255, 255, 255, 0.24)"
        />
        <g clipPath="url(#brush-jar-clip)">
          <path
            d="M9 31 Q22 28 34 31 T59 31 V65 H9 Z"
            fill={ui.brushColor}
          />
          <path
            d="M19 20 V28"
            stroke="rgba(255, 255, 255, 0.45)"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </g>
        <path
          className="jar-outline"
          d="M15 13 H53 M18 15 L12 25 V54 Q12 62 20 62 H48 Q56 62 56 54 V25 L50 15"
        />
      </svg>
    </button>
  );

  const eraserControl = (
    <button
      id="eraser"
      type="button"
      className="tool eraser-control"
      aria-label="Ластик"
      aria-pressed={ui.eraserEnabled}
      disabled={ui.locked}
      title={
        ui.eraserEnabled
          ? 'Ластик включён (стирает линии) · E'
          : 'Ластик (переключить режим кисти) · E'
      }
      onClick={handleToggleEraser}
    >
      <svg viewBox="0 0 68 56" aria-hidden="true">
        <g transform="translate(34 28) rotate(-28)">
          <path
            className="eraser-tip"
            d="M -4 -12 H -17 Q -22 -12 -22 -7 V 7 Q -22 12 -17 12 H -4 Z"
          />
          <path
            className="eraser-body"
            d="M -4 -12 H 17 Q 22 -12 22 -7 V 7 Q 22 12 17 12 H -4 Z"
          />
        </g>
      </svg>
    </button>
  );

  const brushSlider = (
    <div
      ref={sliderTrackRef}
      className={`brush-slider${isVertical ? ' brush-slider--horizontal' : ''}`}
      role="slider"
      tabIndex={ui.locked ? -1 : 0}
      aria-label="Толщина кисти"
      aria-valuemin={1}
      aria-valuemax={100}
      aria-valuenow={ui.brushSize}
      aria-valuetext={`${ui.brushSize} px`}
      aria-disabled={ui.locked}
      aria-orientation={isVertical ? 'horizontal' : 'vertical'}
      title="Толщина кисти · 1–100 px (перетаскивание или колёсико)"
      onPointerDown={(e) => {
        if (ui.locked || e.button !== 0) return;
        e.preventDefault();
        sliderPointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateSliderFromPointer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== sliderPointerIdRef.current) return;
        updateSliderFromPointer(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (e.pointerId === sliderPointerIdRef.current) {
          sliderPointerIdRef.current = null;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }
      }}
      onPointerCancel={(e) => {
        if (e.pointerId === sliderPointerIdRef.current) {
          sliderPointerIdRef.current = null;
        }
      }}
      onKeyDown={(e) => {
        if (ui.locked) return;
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
          e.preventDefault();
          applyBrushSize(ui.brushSize + 1);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
          e.preventDefault();
          applyBrushSize(ui.brushSize - 1);
        } else if (e.key === 'PageUp') {
          e.preventDefault();
          applyBrushSize(ui.brushSize + 10);
        } else if (e.key === 'PageDown') {
          e.preventDefault();
          applyBrushSize(ui.brushSize - 10);
        }
      }}
    >
      <div className="brush-slider-rail" aria-hidden="true" />
      <div
        ref={sliderThumbRef}
        className="brush-slider-thumb"
        style={
          isVertical
            ? { left: `calc(${thumbFractionHorizontal} * (100% - var(--thumb-w, 50px)))` }
            : { top: `calc(${thumbFractionVertical} * (100% - var(--thumb-h, 50px)))` }
        }
      >
        {ui.brushSize}
      </div>
    </div>
  );

  const fpsBox = (
    <label
      ref={fpsBoxRef}
      className="fps-box"
      title="Скорость воспроизведения · 1–60 FPS (ввод или колёсико)"
    >
      <input
        id="fps"
        type="number"
        min={1}
        max={60}
        step={1}
        value={fpsText}
        disabled={ui.isExporting}
        inputMode="numeric"
        aria-label="Частота кадров"
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          setFpsText(e.target.value);
          const parsed = e.target.valueAsNumber;
          if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 60) {
            const state = stateRef.current;
            if (state) {
              state.project.fps = parsed;
              setUi((prev) => ({ ...prev, fps: parsed }));
              playbackRef.current?.retime();
              scheduleSave();
            }
          }
        }}
        onBlur={(e) => applyFps(e.target.valueAsNumber)}
      />
      <span>FPS</span>
    </label>
  );

  return (
    <main
      id="app"
      ref={appRef}
      className={`app${isVertical ? ' app--vertical' : ' app--wide'}`}
      aria-label="Покадровая рисовалка Hypax_SBS_Animator"
      tabIndex={-1}
    >
      {rainbowThemeActive && <SnowCanvas />}
      <div className={isVertical ? 'vertical-shell' : 'wide-shell'}>
        {isVertical ? (
          <header className="top-bar" aria-label="Верхняя панель">
            {logoButton}
            {easelControl}
            {jarControl}
            {eraserControl}
            {brushSlider}
            {fpsBox}
          </header>
        ) : (
          <aside className="left-panel" aria-label="Инструменты анимации">
            {logoButton}
            {undoButton}
            {redoButton}
            {playButton}
            {onionButton}
            {onionSplit}
            <div className="frame-split" aria-label="Управление кадрами">
              {addButton}
              <span className="frame-split-divider" aria-hidden="true" />
              {deleteButton}
            </div>
          </aside>
        )}

        <div
          className="canvas-container"
          data-drawing={String(isDrawingStroke)}
          data-pan-mode={String(isSpacePanMode && zoomPercent > 100)}
          data-eyedropper={String(eyedropperSession !== null)}
        >
          <div
            ref={viewportRef}
            className="canvas-viewport"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (!eyedropperSession || e.button !== 0) return;
              e.preventDefault();
              e.stopPropagation();
              const hex = sampleCanvasHexAt(e.clientX, e.clientY);
              if (!hex) return;
              if (e.pointerType !== 'touch') {
                finishEyedropper(hex);
              } else {
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                setEyedropperPreview({
                  left: e.clientX,
                  top: e.clientY - 52,
                  hex,
                });
              }
            }}
            onPointerMove={(e) => {
              if (!eyedropperSession) return;
              const hex = sampleCanvasHexAt(e.clientX, e.clientY);
              if (!hex) {
                setEyedropperPreview(null);
                return;
              }
              setEyedropperPreview({
                left: e.clientX,
                top: e.pointerType === 'touch' ? e.clientY - 52 : e.clientY - 38,
                hex,
              });
            }}
            onPointerUp={(e) => {
              if (!eyedropperSession || e.pointerType !== 'touch') return;
              e.preventDefault();
              e.stopPropagation();
              const hex = sampleCanvasHexAt(e.clientX, e.clientY);
              finishEyedropper(hex ?? eyedropperPreview?.hex ?? null);
            }}
            onPointerCancel={() => {
              if (eyedropperSession) {
                setEyedropperPreview(null);
              }
            }}
          >
            <div ref={stageRef} className="canvas-stage">
              <canvas
                id="drawing-canvas"
                ref={canvasRef}
                width={CANVAS_WIDTH}
                height={CANVAS_HEIGHT}
                tabIndex={0}
                data-playing={String(ui.locked)}
                aria-label="Холст для рисования, 820 на 700 пикселей"
              >
                Для рисования необходим браузер с поддержкой Canvas.
              </canvas>
            </div>
            <div
              id="brush-cursor"
              ref={cursorRef}
              className={`brush-cursor${ui.eraserEnabled ? ' brush-cursor--eraser' : ''}`}
              hidden
              aria-hidden="true"
            />
          </div>

          {eyedropperSession && (
            <div className="eyedropper-banner" role="status" aria-live="polite">
              <Pipette size={15} strokeWidth={2.5} aria-hidden="true" />
              <span>Нажмите на холст для выбора цвета</span>
              <button
                type="button"
                className="eyedropper-cancel-btn"
                aria-label="Отменить пипетку"
                onClick={() => finishEyedropper(null)}
              >
                <X size={14} strokeWidth={2.75} />
              </button>
            </div>
          )}

          {!ui.locked && !eyedropperSession && (
            <div
              className={`canvas-zoom-hud${zoomPercent > 100 ? ' canvas-zoom-hud--zoomed' : ''}`}
              role="group"
              aria-label="Масштаб холста"
            >
              <button
                type="button"
                className="canvas-zoom-btn"
                disabled={zoomPercent <= 100}
                aria-label="Отдалить холст"
                title="Отдалить (Ctrl + -)"
                onClick={() => zoomByFactor(1 / 1.25)}
              >
                <Minus size={14} strokeWidth={2.75} />
              </button>
              <button
                type="button"
                className="canvas-zoom-reset"
                disabled={zoomPercent === 100}
                aria-label={`Масштаб ${zoomPercent}%, нажать для сброса на 100%`}
                title="Сбросить масштаб до 100% (Ctrl + 0)"
                onClick={resetZoom}
              >
                {zoomPercent}%
              </button>
              <button
                type="button"
                className="canvas-zoom-btn"
                disabled={zoomPercent >= MAX_CANVAS_ZOOM * 100}
                aria-label="Приблизить холст"
                title="Приблизить (Ctrl + +)"
                onClick={() => zoomByFactor(1.25)}
              >
                <Plus size={14} strokeWidth={2.75} />
              </button>
            </div>
          )}
        </div>

        {isVertical ? (
          <aside className="bottom-bar" aria-label="Инструменты анимации">
            {deleteButton}
            {addButton}
            {onionButton}
            {onionSplit}
            {playButton}
            {undoButton}
            {redoButton}
          </aside>
        ) : (
          <aside className="right-panel" aria-label="Цвет, кисть и скорость">
            {easelControl}
            {jarControl}
            {eraserControl}
            {brushSlider}
            {fpsBox}
          </aside>
        )}

        <div className="layer-eyes" aria-label="Видимость слоёв">
          {LAYER_INDICES.slice(0, ui.revealedLayerCount).map((layerIdx) => {
            const visible = ui.layers[layerIdx].visible;
            const layerNum = layerIdx + 1;
            const layerRole =
              layerIdx === 0
                ? 'передний / лайн'
                : layerIdx === 3
                  ? 'задний'
                  : 'промежуточный';
            return (
              <button
                key={layerIdx}
                type="button"
                className={`layer-eye-btn${visible ? '' : ' layer-eye-btn--hidden'}`}
                aria-pressed={visible}
                disabled={ui.locked}
                aria-label={
                  visible
                    ? `Скрыть слой ${layerNum}`
                    : `Показать слой ${layerNum}`
                }
                title={`Слой ${layerNum} (${layerRole}) — видимость`}
                onClick={() => handleToggleLayerVisibility(layerIdx)}
              >
                <LayerEyeIcon visible={visible} />
              </button>
            );
          })}
        </div>

        <nav
          id="timeline"
          ref={timelineRef}
          className="timeline"
          aria-label="Слои и кадры анимации"
          onPointerDown={handleTimelinePointerDown}
        >
          <div className="layers-tracks">
            {LAYER_INDICES.slice(0, ui.revealedLayerCount).map((layerIdx) => {
              const layer = ui.layers[layerIdx];
              const layerNum = layerIdx + 1;
              return (
                <div
                  key={layerIdx}
                  className={`layer-frames-row${layer.visible ? '' : ' layer-frames-row--hidden'}`}
                  role="group"
                  aria-label={`Слой ${layerNum}`}
                >
                  {layer.frameIds.map((frameId, idx) => {
                    const isCurrent =
                      ui.activeLayerIndex === layerIdx &&
                      ui.activeFrameIndex === idx;
                    return (
                      <button
                        key={frameId}
                        type="button"
                        className="frame-num-btn"
                        aria-current={isCurrent ? 'true' : 'false'}
                        disabled={ui.locked}
                        aria-label={`Слой ${layerNum}, кадр ${idx}`}
                        title={`Слой ${layerNum} · кадр ${idx}`}
                        onClick={() => handleSelectFrame(layerIdx, frameId)}
                      >
                        {idx}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </nav>
      </div>

      {logoMenuOpen && (
        <Suspense fallback={null}>
          <LogoMenuModal
            open={logoMenuOpen}
            locked={ui.locked}
            layoutMode={ui.layoutMode}
            onChangeLayoutMode={applyLayoutMode}
            onToggleRainbowTheme={toggleRainbowTheme}
            animatedLogo={animatedLogo}
            onOpenThemeMenu={() => setThemeMenuOpen(true)}
            onClose={() => setLogoMenuOpen(false)}
            onExportGifWithBg={() => void handleExportGif('with-background')}
            onExportGifTransparent={() => void handleExportGif('transparent')}
            onExportSequence={(transparentBg) =>
              void handleExportSequence(transparentBg)
            }
          />
        </Suspense>
      )}

      {themeMenuOpen && (
        <Suspense fallback={null}>
          <ThemeMenuModal
            open={themeMenuOpen}
            theme={ui.theme}
            onChangeTheme={applyTheme}
            onToggleRainbowTheme={toggleRainbowTheme}
            animatedLogo={animatedLogo}
            onToggleAnimatedLogo={toggleAnimatedLogo}
            onOpenColorPicker={(field, title, anchorRect) =>
              openColorPicker({ kind: 'theme', field }, title, anchorRect)
            }
            onBack={() => {
              setActiveColorPicker(null);
              setThemeMenuOpen(false);
              setLogoMenuOpen(true);
            }}
            onClose={() => {
              setActiveColorPicker(null);
              setThemeMenuOpen(false);
            }}
          />
        </Suspense>
      )}

      {activeColorPicker && (
        <ColorPickerPopover
          open={true}
          color={
            activeColorPicker.target.kind === 'brush'
              ? ui.brushColor
              : activeColorPicker.target.kind === 'background'
                ? ui.backgroundColor
                : activeColorPicker.target.kind === 'onionPrev'
                  ? ui.onionPreviousColor
                  : activeColorPicker.target.kind === 'onionNext'
                    ? ui.onionNextColor
                    : ui.theme[activeColorPicker.target.field]
          }
          title={activeColorPicker.title}
          anchorRect={activeColorPicker.anchorRect}
          onChange={(hex) => applyTargetColor(activeColorPicker.target, hex)}
          onClose={closeColorPicker}
          onStartEyedropper={() => {
            const target = activeColorPicker.target;
            const returnToThemeModal = themeMenuOpen;
            setActiveColorPicker(null);
            setThemeMenuOpen(false);
            setLogoMenuOpen(false);
            setEyedropperSession({ target, returnToThemeModal });
          }}
        />
      )}

      {eyedropperSession && eyedropperPreview && (
        <div
          className="eyedropper-loupe"
          style={{
            left: `${eyedropperPreview.left}px`,
            top: `${eyedropperPreview.top}px`,
          }}
          aria-hidden="true"
        >
          <span
            className="eyedropper-loupe-swatch"
            style={{ backgroundColor: eyedropperPreview.hex }}
          />
          <span className="eyedropper-loupe-hex">{eyedropperPreview.hex}</span>
        </div>
      )}

      <OfflineIndicator />

      <div
        id="status"
        className="status"
        role="status"
        aria-live="polite"
        hidden={statusMessage === null}
      >
        {statusMessage}
      </div>
    </main>
  );
}
