import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Gate } from './Gate';
import './style.css';

createRoot(document.getElementById('root')!).render(<StrictMode><Gate /></StrictMode>);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) window.location.reload();
    hadController = true;
  });
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { updateViaCache: 'none' }).then(registration => {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && navigator.onLine) void registration.update().catch(() => undefined);
      });
    }).catch(() => undefined);
  }, { once: true });
}
