import { Download, Share, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        className="context-menu-btn pwa-install-btn"
        onClick={() => void install()}
      >
        <Download size={20} strokeWidth={2.25} />
        <span>Установить как приложение</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          className="context-menu-btn pwa-install-btn"
          onClick={() => setShowIOSGuide((prev) => !prev)}
        >
          <Share size={20} strokeWidth={2.25} />
          <span>Установить на iPhone / iPad</span>
        </button>

        {showIOSGuide && (
          <div className="pwa-ios-guide" role="note">
            <p>
              1. Нажмите <strong>«Поделиться»</strong> в панели Safari.
              <br />
              2. Прокрутите вниз и выберите <strong>«На экран „Домой“»</strong>.
            </p>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div className="offline-indicator" role="status" aria-live="polite">
      <WifiOff size={14} strokeWidth={2.4} aria-hidden="true" />
      <span>Оффлайн-режим</span>
    </div>
  );
}
