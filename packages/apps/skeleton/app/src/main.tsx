import { followBrowserTheme } from '@sempods/apps/browser-theme';
import { moveToCallbackOrigin } from '@sempods/apps/callback-origin';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Tailwind, the UI kit and the app's theme.
import './index.css';
import App from './App.tsx';
import { registerAppWorker } from './pwa.ts';
import { app, runtimeOptions } from './sempods.generated.ts';

// A published build signs in only on the origin of its callback. Opened on
// another address that serves the same files, the page moves there and
// starts nothing here.
if (!moveToCallbackOrigin(runtimeOptions)) start();

function start() {
  // The browser's theme colour follows the app's background, also when the
  // system's appearance changes.
  const stopBrowserTheme = followBrowserTheme();
  import.meta.hot?.dispose(stopBrowserTheme);

  // Production builds only: the development server has no service worker.
  const registration =
    import.meta.env.PROD && app.pwa
      ? registerAppWorker(`${app.basePath}sw.js`)
      : Promise.resolve(undefined);

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App registration={registration} />
    </StrictMode>,
  );
}
