import { Pipette, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';

const RECENT_COLORS_KEY = 'hypax-recent-colors';
const DEFAULT_SWATCHES = [
  '#000000',
  '#ffffff',
  '#e189ac',
  '#30c081',
  '#137663',
  '#d39348',
  '#d36a48',
  '#96b062',
];
const MAX_SWATCHES = 8;

interface HsvColor {
  h: number;
  s: number;
  v: number;
}

const HEX_RE = /^#?[0-9a-f]{6}$/i;

function normalizeHex(raw: string): string | null {
  const trimmed = raw.trim();
  if (!HEX_RE.test(trimmed)) return null;
  const clean = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  return `#${clean.toLowerCase()}`;
}

function hexToHsv(hex: string): HsvColor {
  const normalized = normalizeHex(hex) ?? '#000000';
  const r = parseInt(normalized.slice(1, 3), 16) / 255;
  const g = parseInt(normalized.slice(3, 5), 16) / 255;
  const b = parseInt(normalized.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) {
      h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    } else if (max === g) {
      h = ((b - r) / d + 2) * 60;
    } else {
      h = ((r - g) / d + 4) * 60;
    }
  }
  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const val = Math.max(0, Math.min(1, v));

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) {
    r1 = c;
    g1 = x;
  } else if (hue < 120) {
    r1 = x;
    g1 = c;
  } else if (hue < 180) {
    g1 = c;
    b1 = x;
  } else if (hue < 240) {
    g1 = x;
    b1 = c;
  } else if (hue < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

export function loadRecentColors(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_COLORS_KEY);
    if (!raw) return DEFAULT_SWATCHES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_SWATCHES;
    const valid = parsed
      .map((item) => (typeof item === 'string' ? normalizeHex(item) : null))
      .filter((item): item is string => item !== null);
    const merged = [...valid];
    for (const fallback of DEFAULT_SWATCHES) {
      if (merged.length >= MAX_SWATCHES) break;
      if (!merged.includes(fallback)) {
        merged.push(fallback);
      }
    }
    return merged.slice(0, MAX_SWATCHES);
  } catch {
    return DEFAULT_SWATCHES;
  }
}

export function recordRecentColor(hex: string): string[] {
  const normalized = normalizeHex(hex);
  const current = loadRecentColors();
  if (!normalized) return current;
  const next = [normalized, ...current.filter((c) => c !== normalized)].slice(
    0,
    MAX_SWATCHES
  );
  try {
    window.localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export interface ColorAnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface ColorPickerPopoverProps {
  open: boolean;
  color: string;
  title: string;
  anchorRect: ColorAnchorRect | null;
  onChange: (hex: string) => void;
  onClose: () => void;
  onStartEyedropper: () => void;
}

export function ColorPickerPopover({
  open,
  color,
  title,
  anchorRect,
  onChange,
  onClose,
  onStartEyedropper,
}: ColorPickerPopoverProps) {
  const normalizedColor = normalizeHex(color) ?? '#000000';
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(normalizedColor));
  const [hexInput, setHexInput] = useState(normalizedColor);
  const [swatches, setSwatches] = useState<string[]>(() => loadRecentColors());
  const [posStyle, setPosStyle] = useState<CSSProperties>({
    visibility: 'hidden',
  });

  const popoverRef = useRef<HTMLDivElement>(null);
  const svRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);
  const svPointerIdRef = useRef<number | null>(null);
  const huePointerIdRef = useRef<number | null>(null);
  const latestColorRef = useRef(normalizedColor);
  latestColorRef.current = normalizedColor;

  useEffect(() => {
    setHexInput(normalizedColor);
    setHsv((prev) => {
      const prevHex = hsvToHex(prev.h, prev.s, prev.v);
      if (prevHex === normalizedColor) {
        return prev;
      }
      const next = hexToHsv(normalizedColor);
      return {
        h: next.s === 0 ? prev.h : next.h,
        s: next.v === 0 ? prev.s : next.s,
        v: next.v,
      };
    });
  }, [normalizedColor]);

  useEffect(() => {
    if (open) {
      setSwatches(loadRecentColors());
    }
  }, [open]);

  const finishAndClose = useCallback(() => {
    setSwatches(recordRecentColor(latestColorRef.current));
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        finishAndClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [finishAndClose, open]);

  useLayoutEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const el = popoverRef.current;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 10;
      const popW = el?.offsetWidth || Math.min(276, vw - margin * 2);
      const popH = el?.offsetHeight || 310;

      let left = Math.round((vw - popW) / 2);
      let top = Math.round((vh - popH) / 2);

      if (anchorRect) {
        // Prefer placing beside the anchor on wide viewports, or below/above on narrow screens
        if (anchorRect.left > popW + margin + 10) {
          left = anchorRect.left - popW - 10;
          top = anchorRect.top;
        } else if (vw - anchorRect.right > popW + margin + 10) {
          left = anchorRect.right + 10;
          top = anchorRect.top;
        } else {
          left = anchorRect.left + anchorRect.width / 2 - popW / 2;
          if (vh - anchorRect.bottom >= popH + margin + 8) {
            top = anchorRect.bottom + 8;
          } else {
            top = anchorRect.top - popH - 8;
          }
        }
      }

      left = Math.max(margin, Math.min(vw - popW - margin, left));
      top = Math.max(margin, Math.min(vh - popH - margin, top));

      setPosStyle({
        left: `${Math.round(left)}px`,
        top: `${Math.round(top)}px`,
        visibility: 'visible',
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [anchorRect, open]);

  if (!open) return null;

  const updateSvFromClient = (clientX: number, clientY: number) => {
    const el = svRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const v = Math.max(
      0,
      Math.min(1, 1 - (clientY - rect.top) / Math.max(1, rect.height))
    );
    const nextHsv = { h: hsv.h, s, v };
    setHsv(nextHsv);
    const nextHex = hsvToHex(nextHsv.h, nextHsv.s, nextHsv.v);
    setHexInput(nextHex);
    onChange(nextHex);
  };

  const updateHueFromClient = (clientX: number) => {
    const el = hueRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(
      0,
      Math.min(1, (clientX - rect.left) / Math.max(1, rect.width))
    );
    const h = Math.round(ratio * 360) % 360;
    const nextHsv = { h, s: hsv.s, v: hsv.v };
    setHsv(nextHsv);
    const nextHex = hsvToHex(nextHsv.h, nextHsv.s, nextHsv.v);
    setHexInput(nextHex);
    onChange(nextHex);
  };

  return (
    <div
      className="color-picker-backdrop"
      role="presentation"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          finishAndClose();
        }
      }}
    >
      <div
        ref={popoverRef}
        className="color-picker-popover"
        style={posStyle}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="color-picker-header">
          <span className="color-picker-title">{title}</span>
          <button
            type="button"
            className="color-picker-close"
            aria-label="Закрыть выбор цвета"
            onClick={finishAndClose}
          >
            <X size={16} strokeWidth={2.75} />
          </button>
        </div>

        <div
          ref={svRef}
          className="color-picker-sv"
          style={{ backgroundColor: `hsl(${hsv.h}, 100%, 50%)` }}
          role="slider"
          aria-label="Насыщенность и яркость"
          aria-valuetext={normalizedColor}
          tabIndex={0}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            svPointerIdRef.current = e.pointerId;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            updateSvFromClient(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (e.pointerId !== svPointerIdRef.current) return;
            updateSvFromClient(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (e.pointerId === svPointerIdRef.current) {
              svPointerIdRef.current = null;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }
          }}
          onPointerCancel={(e) => {
            if (e.pointerId === svPointerIdRef.current) {
              svPointerIdRef.current = null;
            }
          }}
        >
          <div className="color-picker-sv-white" />
          <div className="color-picker-sv-black" />
          <div
            className="color-picker-sv-thumb"
            style={{
              left: `${hsv.s * 100}%`,
              top: `${(1 - hsv.v) * 100}%`,
              backgroundColor: normalizedColor,
            }}
          />
        </div>

        <div
          ref={hueRef}
          className="color-picker-hue"
          role="slider"
          aria-label="Оттенок"
          aria-valuemin={0}
          aria-valuemax={359}
          aria-valuenow={Math.round(hsv.h)}
          tabIndex={0}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            huePointerIdRef.current = e.pointerId;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            updateHueFromClient(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.pointerId !== huePointerIdRef.current) return;
            updateHueFromClient(e.clientX);
          }}
          onPointerUp={(e) => {
            if (e.pointerId === huePointerIdRef.current) {
              huePointerIdRef.current = null;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }
          }}
          onPointerCancel={(e) => {
            if (e.pointerId === huePointerIdRef.current) {
              huePointerIdRef.current = null;
            }
          }}
        >
          <div
            className="color-picker-hue-thumb"
            style={{
              left: `${(hsv.h / 360) * 100}%`,
              backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
            }}
          />
        </div>

        <div className="color-picker-controls-row">
          <span
            className="color-picker-preview"
            style={{ backgroundColor: normalizedColor }}
            aria-hidden="true"
          />
          <input
            type="text"
            className="color-picker-hex"
            value={hexInput}
            maxLength={7}
            spellCheck={false}
            autoComplete="off"
            aria-label="HEX-код цвета"
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              const raw = e.target.value;
              setHexInput(raw);
              const valid = normalizeHex(raw);
              if (valid) {
                setHsv(hexToHsv(valid));
                onChange(valid);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                finishAndClose();
              }
            }}
            onBlur={() => setHexInput(normalizedColor)}
          />
          <button
            type="button"
            className="color-picker-eyedropper"
            title="Пипетка — взять цвет с холста"
            aria-label="Пипетка с холста"
            onClick={() => {
              setSwatches(recordRecentColor(latestColorRef.current));
              onStartEyedropper();
            }}
          >
            <Pipette size={18} strokeWidth={2.3} />
          </button>
        </div>

        <div className="color-picker-swatches" role="group" aria-label="Недавние цвета">
          {swatches.map((swatchHex) => (
            <button
              key={swatchHex}
              type="button"
              className={`color-picker-swatch${swatchHex === normalizedColor ? ' color-picker-swatch--active' : ''}`}
              style={{ backgroundColor: swatchHex }}
              title={swatchHex}
              aria-label={`Выбрать цвет ${swatchHex}`}
              onClick={() => {
                setHsv(hexToHsv(swatchHex));
                setHexInput(swatchHex);
                onChange(swatchHex);
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
