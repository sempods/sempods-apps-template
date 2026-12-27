import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { base, pageTitle, pwa, server } from './vite.sempods.generated.ts';

// Never install a preview's service worker on the development origin.
const previewPort = (devPort: number) => devPort === 4173 ? 4174 : 4173;

// Base path, development port, page title and PWA settings come from apps.json
// through the generated file; Tailwind CSS styles the UI kit and the app. Add
// your own plugins and options here.
export default defineConfig({
  base,
  server,
  preview: { ...server, port: previewPort(server.port) },
  // Keep the development-only module next to its WASM file.
  optimizeDeps: { exclude: ['oxigraph'] },
  // React, the SDK and the UI kit come to about 570 kB minified (180 kB
  // gzip) in one chunk; Vite warns only well above that.
  // Keep native light-dark(): compiling it to media queries would ignore
  // the person's explicit appearance preference applied through color-scheme.
  build: { chunkSizeWarningLimit: 1000, cssTarget: 'esnext' },
  plugins: [
    react(),
    tailwindcss(),
    pageTitle,
    {
      name: 'local-demo',
      configureServer(dev) {
        // /notes?demo is outside an old worker's /notes/ scope. Serve
        // the app there without a redirect that would give it control.
        dev.middlewares.use((request, _response, next) => {
          const url = new URL(request.url ?? '/', 'http://localhost');
          if (url.pathname === base.slice(0, -1) && url.searchParams.has('demo'))
            request.url = base + url.search;
          next();
        });
      },
    },
    ...(pwa ? [VitePWA(pwa)] : []),
  ],
});
