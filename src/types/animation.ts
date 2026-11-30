export interface Point {
  x: number;
  y: number;
}

export interface Stroke {
  color: string;
  size: number;
  erase?: boolean;
  points: Point[];
}

export interface Frame {
  id: string;
  strokes: Stroke[];
}

export interface LayerData {
  visible: boolean;
  frames: Frame[];
}

export type LayerIndex = 0 | 1 | 2 | 3;

export type LayerTuple = [LayerData, LayerData, LayerData, LayerData];

export type LayoutMode = 'wide' | 'vertical';

export interface ProjectData {
  schemaVersion: number;
  canvasWidth: number;
  canvasHeight: number;
  backgroundColor: string;
  fps: number;
  layoutMode: LayoutMode;
  layers: LayerTuple;
  revealedLayerCount: number;
  activeLayerIndex: LayerIndex;
  activeFrameIndex: number;
}

export interface ToolsState {
  brushColor: string;
  brushSize: number;
  eraserEnabled: boolean;
  onionEnabled: boolean;
  onionPreviousColor: string;
  onionNextColor: string;
}

export interface ThemeSettings {
  bgLight: string;
  bgDark: string;
  outlineColor: string;
  textLight: string;
  textDark: string;
  bgDimColor: string;
  bgDim: number;
  solidBg: boolean;
}

export interface ProjectSnapshot {
  schemaVersion: number;
  backgroundColor: string;
  fps: number;
  layoutMode?: LayoutMode;
  brushColor: string;
  brushSize: number;
  eraserEnabled?: boolean;
  onionEnabled: boolean;
  onionPreviousColor: string;
  onionNextColor: string;
  themeBgLight?: string;
  themeBgDark?: string;
  themeOutline?: string;
  themeTextLight?: string;
  themeTextDark?: string;
  themeBgDimColor?: string;
  themeBgDim?: number;
  themeSolidBg?: boolean;
  layers?: LayerData[];
  revealedLayerCount?: number;
  activeLayerIndex?: LayerIndex;
  activeFrameIndex?: number;
  // Legacy single-layer snapshot support
  activeFrameId?: string;
  frames?: Frame[];
}

export type ExportGifMode = 'with-background' | 'transparent';
