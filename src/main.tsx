import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (
  typeof __ENABLE_PWA__ !== 'undefined' &&
  __ENABLE_PWA__ &&
  typeof window !== 'undefined' &&
  window.location.protocol.startsWith('http') &&
  'serviceWorker' in navigator
) {
  import('virtual:pwa-register')
    .then(({ registerSW }) => {
      registerSW({ immediate: true });
    })
    .catch(() => {
      // Ignore SW registration failures in restricted environments
    });
}

createRoot(document.getElementById('root')!).render(<App />);
