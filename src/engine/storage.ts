import type { LayerData, ProjectSnapshot } from '../types/animation';
import { ProjectState, SCHEMA_VERSION } from './projectState';

const DB_NAME = 'hypax-sbs-animator';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const CURRENT_KEY = 'current';
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

function isValidPoint(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const pt = value as Record<string, unknown>;
  return Number.isFinite(pt.x) && Number.isFinite(pt.y);
}

function isValidStroke(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const stroke = value as Record<string, unknown>;
  return (
    typeof stroke.color === 'string' &&
    HEX_COLOR_RE.test(stroke.color) &&
    (stroke.erase === undefined || typeof stroke.erase === 'boolean') &&
    Number.isFinite(stroke.size) &&
    (stroke.size as number) >= 1 &&
    (stroke.size as number) <= 100 &&
    Array.isArray(stroke.points) &&
    stroke.points.length > 0 &&
    stroke.points.every(isValidPoint)
  );
}

function isValidFrame(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const frame = value as Record<string, unknown>;
  return (
    typeof frame.id === 'string' &&
    frame.id.length > 0 &&
    Array.isArray(frame.strokes) &&
    frame.strokes.every(isValidStroke)
  );
}

function isValidLayer(value: unknown): value is LayerData {
  if (!value || typeof value !== 'object') return false;
  const layer = value as Record<string, unknown>;
  return (
    typeof layer.visible === 'boolean' &&
    Array.isArray(layer.frames) &&
    layer.frames.length > 0 &&
    layer.frames.every(isValidFrame)
  );
}

function isValidSnapshot(value: unknown): value is ProjectSnapshot {
  if (!value || typeof value !== 'object') return false;
  const snap = value as Record<string, unknown>;
  const baseValid =
    snap.schemaVersion === SCHEMA_VERSION &&
    typeof snap.backgroundColor === 'string' &&
    HEX_COLOR_RE.test(snap.backgroundColor) &&
    Number.isInteger(snap.fps) &&
    (snap.fps as number) >= 1 &&
    (snap.fps as number) <= 60 &&
    (snap.layoutMode === undefined ||
      snap.layoutMode === 'wide' ||
      snap.layoutMode === 'vertical') &&
    typeof snap.brushColor === 'string' &&
    HEX_COLOR_RE.test(snap.brushColor) &&
    Number.isInteger(snap.brushSize) &&
    (snap.brushSize as number) >= 1 &&
    (snap.brushSize as number) <= 100 &&
    (snap.eraserEnabled === undefined || typeof snap.eraserEnabled === 'boolean') &&
    typeof snap.onionEnabled === 'boolean' &&
    typeof snap.onionPreviousColor === 'string' &&
    HEX_COLOR_RE.test(snap.onionPreviousColor) &&
    typeof snap.onionNextColor === 'string' &&
    HEX_COLOR_RE.test(snap.onionNextColor) &&
    (snap.themeBgLight === undefined ||
      (typeof snap.themeBgLight === 'string' && HEX_COLOR_RE.test(snap.themeBgLight))) &&
    (snap.themeBgDark === undefined ||
      (typeof snap.themeBgDark === 'string' && HEX_COLOR_RE.test(snap.themeBgDark))) &&
    (snap.themeOutline === undefined ||
      (typeof snap.themeOutline === 'string' && HEX_COLOR_RE.test(snap.themeOutline))) &&
    (snap.themeTextLight === undefined ||
      (typeof snap.themeTextLight === 'string' && HEX_COLOR_RE.test(snap.themeTextLight))) &&
    (snap.themeTextDark === undefined ||
      (typeof snap.themeTextDark === 'string' && HEX_COLOR_RE.test(snap.themeTextDark))) &&
    (snap.themeBgDimColor === undefined ||
      (typeof snap.themeBgDimColor === 'string' && HEX_COLOR_RE.test(snap.themeBgDimColor))) &&
    (snap.themeBgDim === undefined ||
      (Number.isInteger(snap.themeBgDim) &&
        (snap.themeBgDim as number) >= 0 &&
        (snap.themeBgDim as number) <= 100)) &&
    (snap.themeSolidBg === undefined || typeof snap.themeSolidBg === 'boolean');

  if (!baseValid) return false;

  if (Array.isArray(snap.layers)) {
    return (
      (snap.layers.length === 2 || snap.layers.length === 4) &&
      snap.layers.every(isValidLayer) &&
      (snap.revealedLayerCount === undefined ||
        (Number.isInteger(snap.revealedLayerCount) &&
          (snap.revealedLayerCount as number) >= 2 &&
          (snap.revealedLayerCount as number) <= 4)) &&
      Number.isInteger(snap.activeLayerIndex) &&
      (snap.activeLayerIndex as number) >= 0 &&
      (snap.activeLayerIndex as number) < snap.layers.length &&
      Number.isInteger(snap.activeFrameIndex) &&
      (snap.activeFrameIndex as number) >= 0
    );
  }

  return (
    typeof snap.activeFrameId === 'string' &&
    Array.isArray(snap.frames) &&
    snap.frames.length > 0 &&
    snap.frames.every(isValidFrame) &&
    snap.frames.some((f) => (f as { id: string }).id === snap.activeFrameId)
  );
}

function serializeLayer(layer: LayerData): LayerData {
  return {
    visible: layer.visible,
    frames: layer.frames.map((frame) => ({
      id: frame.id,
      strokes: frame.strokes.map((stroke) => ({
        color: stroke.color,
        size: stroke.size,
        ...(stroke.erase ? { erase: true } : {}),
        points: stroke.points.map((pt) => ({ x: pt.x, y: pt.y })),
      })),
    })),
  };
}

function serializeState(state: ProjectState): ProjectSnapshot {
  return {
    schemaVersion: SCHEMA_VERSION,
    backgroundColor: state.project.backgroundColor,
    fps: state.project.fps,
    layoutMode: state.project.layoutMode,
    brushColor: state.tools.brushColor,
    brushSize: state.tools.brushSize,
    eraserEnabled: state.tools.eraserEnabled,
    onionEnabled: state.tools.onionEnabled,
    onionPreviousColor: state.tools.onionPreviousColor,
    onionNextColor: state.tools.onionNextColor,
    themeBgLight: state.theme.bgLight,
    themeBgDark: state.theme.bgDark,
    themeOutline: state.theme.outlineColor,
    themeTextLight: state.theme.textLight,
    themeTextDark: state.theme.textDark,
    themeBgDimColor: state.theme.bgDimColor,
    themeBgDim: state.theme.bgDim,
    themeSolidBg: state.theme.solidBg,
    layers: state.project.layers.map(serializeLayer),
    revealedLayerCount: state.project.revealedLayerCount,
    activeLayerIndex: state.project.activeLayerIndex,
    activeFrameIndex: state.project.activeFrameIndex,
  };
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Ошибка IndexedDB.'));
  });
}

export type LoadResult =
  | { kind: 'empty' }
  | { kind: 'ok'; snapshot: ProjectSnapshot }
  | { kind: 'corrupt'; reason: string }
  | { kind: 'unavailable'; reason: string };

export class ProjectStorage {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private saveTimer = 0;
  private enabled = true;
  private errorHandler: ((error: Error) => void) | null = null;

  setErrorHandler(handler: (error: Error) => void): void {
    this.errorHandler = handler;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  disable(): void {
    this.enabled = false;
    window.clearTimeout(this.saveTimer);
  }

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error ?? new Error('Не удалось открыть локальное хранилище.'));
      req.onblocked = () =>
        reject(new Error('Локальное хранилище заблокировано другой вкладкой.'));
    });
    return this.dbPromise;
  }

  async load(): Promise<LoadResult> {
    try {
      const db = await this.open();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const data = await requestToPromise(tx.objectStore(STORE_NAME).get(CURRENT_KEY));
      if (data === undefined) {
        return { kind: 'empty' };
      }
      if (isValidSnapshot(data)) {
        return { kind: 'ok', snapshot: data };
      }
      return {
        kind: 'corrupt',
        reason: 'Сохранённый проект имеет повреждённую или неподдерживаемую структуру.',
      };
    } catch (error) {
      return {
        kind: 'unavailable',
        reason:
          error instanceof Error ? error.message : 'Локальное хранилище недоступно.',
      };
    }
  }

  async clear(): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(CURRENT_KEY);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Не удалось очистить локальное хранилище.'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('Очистка локального хранилища отменена.'));
    });
  }

  schedule(state: ProjectState, delay = 250): void {
    if (!this.enabled) return;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.save(state).catch((err) => {
        this.errorHandler?.(
          err instanceof Error ? err : new Error('Не удалось сохранить проект.')
        );
      });
    }, delay);
  }

  async save(state: ProjectState): Promise<void> {
    if (!this.enabled) return;
    const db = await this.open();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(serializeState(state), CURRENT_KEY);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Не удалось сохранить проект.'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('Сохранение проекта отменено.'));
    });
  }
}
