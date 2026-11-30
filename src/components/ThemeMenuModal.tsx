import { ArrowLeft, RotateCw, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_THEME, clampInt } from '../engine/projectState';
import {
  decodeThemeCode,
  encodeThemeCode,
  generateRandomTheme,
} from '../engine/themeCode';
import type { ThemeSettings } from '../types/animation';
import { BunnyLogoSvg } from './BunnyLogoSvg';
import type { ColorAnchorRect } from './ColorPickerPopover';

export type ThemeColorField =
  | 'bgLight'
  | 'bgDark'
  | 'outlineColor'
  | 'textLight'
  | 'textDark'
  | 'bgDimColor';

interface ThemePreset {
  id: string;
  label: string;
  code: string;
  swatchBackground: string;
  swatchBorder: string;
}

const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'yellow',
    label: 'Жёлтая тема',
    code: 'ZC1lJBJRCmf40saruGDUsbTyjvi',
    swatchBackground: 'linear-gradient(135deg, #f8c41b 55%, #f6a82b 55%)',
    swatchBorder: '#73241b',
  },
  {
    id: 'marsh-purple',
    label: 'Болотно-зелёная с фиолетовым',
    code: 'I5OxbRnHS3m0f5ogTAH83oxks2k',
    swatchBackground: 'linear-gradient(135deg, #7ec379 0%, #38663f 50%, #54304d 50%)',
    swatchBorder: '#2d0c23',
  },
  {
    id: 'white',
    label: 'Белая тема',
    code: 'aWgEKwPSaMZ7SMgwNYreJH87hJY',
    swatchBackground: 'linear-gradient(135deg, #ffffff 60%, #dbe3ca 60%)',
    swatchBorder: '#bababa',
  },
  {
    id: 'dark-gray',
    label: 'Тёмно-серая тема',
    code: 'DKZFg60DN6k3n9c0w5PEpp28xP4',
    swatchBackground: 'linear-gradient(135deg, #5d6f7b 52%, #2b353d 52%)',
    swatchBorder: '#1f272e',
  },
];

interface ThemeMenuModalProps {
  open: boolean;
  theme: ThemeSettings;
  onChangeTheme: (next: ThemeSettings) => void;
  onToggleRainbowTheme: () => void;
  animatedLogo: boolean;
  onToggleAnimatedLogo: () => void;
  onOpenColorPicker: (
    field: ThemeColorField,
    title: string,
    anchorRect: ColorAnchorRect
  ) => void;
  onBack: () => void;
  onClose: () => void;
}

function getContrastTextColor(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#fffdf7';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return '#fffdf7';
  }
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance > 150 ? '#1f272e' : '#fffdf7';
}

function rectFromElement(el: HTMLElement): ColorAnchorRect {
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

export function ThemeMenuModal({
  open,
  theme,
  onChangeTheme,
  onToggleRainbowTheme,
  animatedLogo,
  onToggleAnimatedLogo,
  onOpenColorPicker,
  onBack,
  onClose,
}: ThemeMenuModalProps) {
  const [dimText, setDimText] = useState(String(theme.bgDim));
  const [codeText, setCodeText] = useState(() => encodeThemeCode(theme));
  const dimInputRef = useRef<HTMLInputElement>(null);
  const bunnyTapCountRef = useRef(0);
  const bunnyTapTimerRef = useRef<number>(0);
  const latestRef = useRef({ theme, onChangeTheme });
  latestRef.current = { theme, onChangeTheme };

  const currentCode = encodeThemeCode(theme);

  useEffect(() => {
    setDimText(String(theme.bgDim));
  }, [theme.bgDim]);

  useEffect(() => {
    setCodeText(currentCode);
  }, [currentCode]);

  useEffect(() => {
    if (!open) {
      bunnyTapCountRef.current = 0;
      window.clearTimeout(bunnyTapTimerRef.current);
      return;
    }
    const el = dimInputRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      e.preventDefault();
      const { theme: cur, onChangeTheme: update } = latestRef.current;
      const clamped = clampInt(
        cur.bgDim + (e.deltaY < 0 ? 1 : -1),
        0,
        100,
        cur.bgDim
      );
      setDimText(String(clamped));
      update({ ...cur, bgDim: clamped });
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [open]);

  useEffect(() => {
    return () => {
      window.clearTimeout(bunnyTapTimerRef.current);
    };
  }, []);

  if (!open) return null;

  const applyDim = (nextDim: number) => {
    const clamped = clampInt(nextDim, 0, 100, theme.bgDim);
    setDimText(String(clamped));
    onChangeTheme({ ...theme, bgDim: clamped });
  };

  const handleBunnyEasterEgg = () => {
    window.clearTimeout(bunnyTapTimerRef.current);
    bunnyTapCountRef.current += 1;
    if (bunnyTapCountRef.current >= 3) {
      bunnyTapCountRef.current = 0;
      onToggleRainbowTheme();
      return;
    }
    bunnyTapTimerRef.current = window.setTimeout(() => {
      bunnyTapCountRef.current = 0;
    }, 550);
  };

  return (
    <div
      className="context-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="context-menu"
        role="dialog"
        aria-modal="true"
        aria-labelledby="theme-menu-title"
      >
        <div className="context-menu-header">
          <div className="context-menu-brand">
            <button
              type="button"
              className="context-menu-bunny-btn"
              tabIndex={-1}
              aria-hidden="true"
              onClick={handleBunnyEasterEgg}
            >
              <BunnyLogoSvg
                className="context-menu-bunny"
                animated={animatedLogo}
              />
            </button>
            <h2 id="theme-menu-title" className="context-menu-title">
              <button
                type="button"
                className={`theme-label-btn theme-label-btn--inline${animatedLogo ? ' theme-label-btn--active' : ''}`}
                aria-pressed={animatedLogo}
                title={
                  animatedLogo
                    ? 'Отключить анимацию зайца'
                    : 'Оживить зайца (ушки и моргание)'
                }
                onClick={onToggleAnimatedLogo}
              >
                Тема
              </button>
            </h2>
            <div className="theme-presets" role="group" aria-label="Готовые темы">
              {THEME_PRESETS.map((preset) => {
                const isActive = currentCode === preset.code;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`theme-preset-btn${isActive ? ' theme-preset-btn--active' : ''}`}
                    style={{
                      background: preset.swatchBackground,
                      borderColor: preset.swatchBorder,
                    }}
                    aria-label={preset.label}
                    aria-pressed={isActive}
                    title={preset.label}
                    onClick={() => {
                      const decoded = decodeThemeCode(preset.code);
                      if (decoded) {
                        onChangeTheme(decoded);
                      }
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div className="context-header-actions">
            <button
              type="button"
              className="context-close-btn"
              onClick={onBack}
              aria-label="Назад в меню"
              title="Назад в меню"
            >
              <ArrowLeft size={19} strokeWidth={2.6} />
            </button>
            <button
              type="button"
              className="context-close-btn"
              onClick={onClose}
              aria-label="Закрыть меню"
              title="Закрыть"
            >
              <X size={20} strokeWidth={2.75} />
            </button>
          </div>
        </div>

        <div className="theme-menu-body">
          <div className="theme-items-list" role="group" aria-label="Параметры темы">
            <div className="theme-code-row">
              <span className="theme-code-label">Код темы</span>
              <input
                type="text"
                className="theme-code-input"
                value={codeText}
                spellCheck={false}
                autoComplete="off"
                aria-label="Код темы"
                title="Код темы — скопируйте или вставьте код для применения темы"
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const nextText = e.target.value;
                  setCodeText(nextText);
                  const decoded = decodeThemeCode(nextText);
                  if (decoded) {
                    onChangeTheme(decoded);
                  }
                }}
                onBlur={() => setCodeText(currentCode)}
              />
            </div>

            <div className="theme-item-row">
              <button
                type="button"
                className={`theme-checker-btn${!theme.solidBg ? ' theme-checker-btn--active' : ''}`}
                aria-pressed={!theme.solidBg}
                aria-label={
                  theme.solidBg
                    ? 'Включить шахматную плитку фона'
                    : 'Отключить шахматную плитку фона'
                }
                onClick={() =>
                  onChangeTheme({
                    ...theme,
                    solidBg: !theme.solidBg,
                  })
                }
              >
                <span style={{ backgroundColor: theme.bgLight }} />
                <span style={{ backgroundColor: theme.bgDark }} />
                <span style={{ backgroundColor: theme.bgDark }} />
                <span style={{ backgroundColor: theme.bgLight }} />
              </button>
              <span className="theme-item-text">
                {theme.solidBg
                  ? 'Включить шахматную плитку фона'
                  : 'Отключить шахматную плитку фона'}
              </span>
            </div>

            <div className="theme-item-row">
              <button
                type="button"
                className="theme-swatch theme-swatch--square"
                style={{ backgroundColor: theme.bgLight }}
                aria-label={
                  theme.solidBg
                    ? 'Цвет сплошного фона'
                    : 'Цвет светлой клетки фона'
                }
                onClick={(e) =>
                  onOpenColorPicker(
                    'bgLight',
                    theme.solidBg
                      ? 'Цвет сплошного фона'
                      : 'Цвет светлой клетки фона',
                    rectFromElement(e.currentTarget)
                  )
                }
              />
              <span className="theme-item-text">
                {theme.solidBg
                  ? 'Цвет сплошного фона'
                  : 'Цвет светлой клетки фона'}
              </span>
            </div>

            {!theme.solidBg && (
              <div className="theme-item-row">
                <button
                  type="button"
                  className="theme-swatch theme-swatch--square"
                  style={{ backgroundColor: theme.bgDark }}
                  aria-label="Цвет тёмной клетки фона"
                  onClick={(e) =>
                    onOpenColorPicker(
                      'bgDark',
                      'Цвет тёмной клетки фона',
                      rectFromElement(e.currentTarget)
                    )
                  }
                />
                <span className="theme-item-text">Цвет тёмной клетки фона</span>
              </div>
            )}

            <div className="theme-item-row">
              <button
                type="button"
                className="theme-swatch theme-swatch--square"
                style={{ backgroundColor: theme.outlineColor }}
                aria-label="Заливка кнопок"
                onClick={(e) =>
                  onOpenColorPicker(
                    'outlineColor',
                    'Заливка кнопок',
                    rectFromElement(e.currentTarget)
                  )
                }
              />
              <span className="theme-item-text">Заливка кнопок</span>
            </div>

            <div className="theme-item-row">
              <button
                type="button"
                className="theme-letter-btn theme-letter-btn--light"
                style={{ color: theme.textLight }}
                aria-label="Цвет светлого текста"
                onClick={(e) =>
                  onOpenColorPicker(
                    'textLight',
                    'Цвет светлого текста',
                    rectFromElement(e.currentTarget)
                  )
                }
              >
                <span>A</span>
              </button>
              <span className="theme-item-text">Цвет светлого текста</span>
            </div>

            <div className="theme-item-row">
              <button
                type="button"
                className="theme-letter-btn theme-letter-btn--dark"
                style={{ color: theme.textDark }}
                aria-label="Цвет контура и тёмного текста"
                onClick={(e) =>
                  onOpenColorPicker(
                    'textDark',
                    'Цвет контура и тёмного текста',
                    rectFromElement(e.currentTarget)
                  )
                }
              >
                <span>B</span>
              </button>
              <span className="theme-item-text">Цвет контура и тёмного текста</span>
            </div>

            <div className="theme-item-row">
              <div
                className="theme-dim-combo"
                role="group"
                aria-label="Цвет и прозрачность затемнения подложки"
              >
                <button
                  type="button"
                  className="theme-dim-swatch"
                  style={{ backgroundColor: theme.bgDimColor }}
                  aria-label="Цвет затемнения подложки"
                  onClick={(e) =>
                    onOpenColorPicker(
                      'bgDimColor',
                      'Цвет затемнения подложки',
                      rectFromElement(e.currentTarget)
                    )
                  }
                />

                <span className="theme-dim-divider" aria-hidden="true" />

                <input
                  ref={dimInputRef}
                  type="number"
                  className="theme-dim-input"
                  min={0}
                  max={100}
                  step={1}
                  inputMode="numeric"
                  value={dimText}
                  style={{
                    backgroundColor: theme.bgDimColor,
                    color: getContrastTextColor(theme.bgDimColor),
                  }}
                  aria-label="Затемнение подложки, от 0 до 100"
                  title="Затемнение подложки · 0–100 (колёсико мыши или ввод)"
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => {
                    setDimText(e.target.value);
                    const parsed = e.target.valueAsNumber;
                    if (
                      Number.isInteger(parsed) &&
                      parsed >= 0 &&
                      parsed <= 100
                    ) {
                      onChangeTheme({ ...theme, bgDim: parsed });
                    }
                  }}
                  onBlur={(e) => applyDim(e.target.valueAsNumber)}
                />
              </div>
              <span className="theme-item-text">
                Затемнение подложки (%)
              </span>
            </div>
          </div>

          <div className="theme-actions-list">
            <button
              type="button"
              className="context-menu-btn theme-action-btn"
              onClick={() => onChangeTheme(generateRandomTheme(theme))}
            >
              <Sparkles size={19} strokeWidth={2.25} />
              <span>Подобрать случайную тему</span>
            </button>

            <button
              type="button"
              className="context-menu-btn theme-action-btn"
              onClick={() => onChangeTheme({ ...DEFAULT_THEME })}
            >
              <RotateCw size={19} strokeWidth={2.35} />
              <span>Сбросить тему по умолчанию</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
