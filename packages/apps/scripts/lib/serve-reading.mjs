// Local discovery uses the same documents as build-site, with the origin
// on which the browser opened the app. Never serve an arbitrary data/ file.
import { isDeepStrictEqual } from 'node:util';
import { READING_FILE } from '../../api/web-mcp.mjs';
import { CONTRACT_RESOURCES, readContract } from './data-contract.mjs';
import { describedAppIn } from './describe.mjs';
import { APP_DESCRIPTION, appDescription } from './published.mjs';
import { contractAt } from './reading-profile.mjs';

export function serveReading(server, id, base, { language, listing, publicSources }) {
  const dir = server.config.root;
  const app = describedAppIn(dir, { id, path: base, language, listing });
  // A removed source must not survive in yesterday's generated module.
  if (!app.webMcp || !isDeepStrictEqual(app.webMcp.publicSources, publicSources))
    throw new Error(`apps/${id}: run pnpm run regenerate before serving this public reader.`);
  const types = new Map(CONTRACT_RESOURCES.map(({ file, type }) => [file, type]));
  types.set(APP_DESCRIPTION, 'application/ld+json');
  types.set(READING_FILE, 'application/json');
  server.middlewares.use((request, response, next) => {
    const path = request.url?.split('?')[0];
    const file = path?.startsWith(base) && path.slice(base.length);
    if (!types.has(file) || !['GET', 'HEAD'].includes(request.method)) return next();
    const host = request.headers.host;
    if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host)) return next();
    try {
      const protocol = server.config.server.https ? 'https' : 'http';
      const origin = new URL(`${protocol}://${host}`).origin;
      const files = readContract(dir);
      const { contract, sources, reading } = contractAt(files, app, origin);
      const body = file === APP_DESCRIPTION
        ? JSON.stringify(appDescription(dir, app, origin, { contract, sources }))
        : file === READING_FILE ? JSON.stringify(reading) : files[file];
      response.setHeader('Access-Control-Allow-Origin', '*');
      response.setHeader('Content-Type', types.get(file) + '; charset=utf-8');
      response.setHeader('Cache-Control', 'no-store');
      if (!body) response.statusCode = 404;
      response.end(body);
    } catch (error) {
      next(error);
    }
  });
}
