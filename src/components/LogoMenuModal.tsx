import {
  ExternalLink,
  Film,
  Heart,
  Image,
  Layers,
  Monitor,
  Palette,
  Smartphone,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { LayoutMode } from '../types/animation';
import { BunnyLogoSvg } from './BunnyLogoSvg';
import { PWAInstallButton } from './PWAInstallButton';

interface LogoMenuModalProps {
  open: boolean;
  locked: boolean;
  layoutMode: LayoutMode;
  onChangeLayoutMode: (next: LayoutMode) => void;
  onToggleRainbowTheme: () => void;
  animatedLogo: boolean;
  onOpenThemeMenu: () => void;
  onClose: () => void;
  onExportGifWithBg: () => void;
  onExportGifTransparent: () => void;
  onExportSequence: (transparentBg: boolean) => void;
}

export function LogoMenuModal({
  open,
  locked,
  layoutMode,
  onChangeLayoutMode,
  onToggleRainbowTheme,
  animatedLogo,
  onOpenThemeMenu,
  onClose,
  onExportGifWithBg,
  onExportGifTransparent,
  onExportSequence,
}: LogoMenuModalProps) {
  const [transparentSequence, setTransparentSequence] = useState(true);
  const bunnyTapCountRef = useRef(0);
  const bunnyTapTimerRef = useRef<number>(0);

  useEffect(() => {
    if (!open) {
      bunnyTapCountRef.current = 0;
      window.clearTimeout(bunnyTapTimerRef.current);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      window.clearTimeout(bunnyTapTimerRef.current);
    };
  }, []);

  if (!open) return null;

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
        aria-labelledby="logo-menu-title"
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
            <h2 id="logo-menu-title" className="context-menu-title">
              Hypax_SBS_Animator
            </h2>
          </div>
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

        <h3 className="context-section-title">Режим отображения</h3>

        <div className="context-menu-list">
          <div
            className="context-mode-split"
            role="group"
            aria-label="Режим отображения"
          >
            <button
              type="button"
              className={`context-mode-half${layoutMode === 'vertical' ? ' context-mode-half--active' : ''}`}
              aria-pressed={layoutMode === 'vertical'}
              title="Вертикальный режим (удобно для телефона)"
              onClick={() => onChangeLayoutMode('vertical')}
            >
              <span>Вертикальный</span>
              <Smartphone size={17} strokeWidth={2.25} aria-hidden="true" />
            </button>
            <span className="context-mode-divider" aria-hidden="true" />
            <button
              type="button"
              className={`context-mode-half${layoutMode === 'wide' ? ' context-mode-half--active' : ''}`}
              aria-pressed={layoutMode === 'wide'}
              title="Широкий режим"
              onClick={() => onChangeLayoutMode('wide')}
            >
              <span>Широкий</span>
              <Monitor size={17} strokeWidth={2.25} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            className="context-menu-btn context-menu-btn--primary"
            onClick={() => {
              onClose();
              onOpenThemeMenu();
            }}
          >
            <Palette size={20} strokeWidth={2.25} />
            <span>Настроить свою тему</span>
          </button>

          <div className="context-links-split">
            <a
              className="context-split-half"
              href="https://boosty.to/romahypax"
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
            >
              <Heart size={18} strokeWidth={2.25} />
              <span>Поддержать</span>
            </a>
            <span className="context-split-divider" aria-hidden="true" />
            <a
              className="context-split-half"
              href="https://github.com/Romahypax"
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
            >
              <ExternalLink size={18} strokeWidth={2.25} />
              <span>Romahypax</span>
            </a>
          </div>
        </div>

        <div className="context-divider" />

        <h3 className="context-section-title">Экспорт анимации</h3>

        <div className="context-menu-list">
          <button
            type="button"
            className="context-menu-btn context-menu-btn--primary"
            disabled={locked}
            onClick={() => {
              onClose();
              onExportGifWithBg();
            }}
          >
            <Film size={20} strokeWidth={2.25} />
            <span>GIF с фоном</span>
          </button>

          <button
            type="button"
            className="context-menu-btn context-menu-btn--accent"
            disabled={locked}
            onClick={() => {
              onClose();
              onExportGifTransparent();
            }}
          >
            <Layers size={20} strokeWidth={2.25} />
            <span>GIF без фона</span>
          </button>

          <button
            type="button"
            className="context-menu-btn context-menu-btn--green"
            disabled={locked}
            onClick={() => {
              onClose();
              onExportSequence(transparentSequence);
            }}
          >
            <Image size={20} strokeWidth={2.25} />
            <span>Секвенция кадров</span>
          </button>

          <label className="context-checkbox">
            <input
              type="checkbox"
              checked={transparentSequence}
              onChange={(e) => setTransparentSequence(e.target.checked)}
            />
            <span>Без фона для секвенции (PNG)</span>
          </label>

          <PWAInstallButton />
        </div>
      </div>
    </div>
  );
}
