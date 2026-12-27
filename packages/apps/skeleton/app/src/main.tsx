import { followBrowserTheme } from '@sempods/apps/browser-theme';
import { moveToCallbackOrigin } from '@sempods/apps/callback-origin';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Tailwind, the UI kit and the app's theme.
import './index.css';
import { registerAppWorker } from './pwa.ts';
import { app, runtimeOptions } from './sempods.generated.ts';
import { uiLocale } from './texts.ts';

// Vite exposes hot only on its dev server. DEV can also be true in a
// build started with NODE_ENV=development, which must never ship the demo.
if (import.meta.hot && new URLSearchParams(location.search).has('demo')) {
  // App.tsx starts a browser runtime. Never import it on this path, even
  // when the examples or the local query engine fail to load.
  void import('./demo/Demo.tsx')
    .then(({ Demo }) => render(<Demo />))
    .catch((error) => {
      console.error(error);
      const { language } = uiLocale(app.language, navigator.languages);
      document.documentElement.lang = language;
      render(
        <p role="alert" className="p-4">
          {language === 'de'
            ? 'Die lokale Demo konnte nicht starten. Lade die Seite erneut.'
            : 'The local demo could not start. Reload the page to try again.'}
        </p>,
      );
    });
} else if (!moveToCallbackOrigin(runtimeOptions)) {
  // A published build signs in only on the origin of its callback.
  void start();
}

async function start() {
  const { default: App } = await import('./App.tsx');
  // Production builds only: the development server has no service worker.
  const registration =
    import.meta.env.PROD && app.pwa
      ? registerAppWorker(`${app.basePath}sw.js`)
      : Promise.resolve(undefined);
  render(<App registration={registration} />);
}

function render(screen: React.ReactNode) {
  // The browser's theme colour follows the app's background, also when the
  // system's appearance changes.
  const stopBrowserTheme = followBrowserTheme();
  import.meta.hot?.dispose(stopBrowserTheme);

  createRoot(document.getElementById('root')!).render(
    <StrictMode>{screen}</StrictMode>,
  );
}
