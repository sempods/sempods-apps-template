// Used by the generated browser configuration and the JSON-LD publisher.
// Only the explicit public projection of app.json reaches this module.
export const READING_FILE = 'data/reading.json';

// The publisher needs only the public identifiers. It never constructs
// a loader, even if a configured deployment origin is unreachable.
export function sourceBindings(app, sources) {
  return sources.map(({ pod, context, profile }) => profile === 'self'
    ? { pod, context, profile: app + 'app.jsonld#data', guidance: app + 'data/guidance.md' }
    : { pod });
}

export function publicReading(basePath, sources, version) {
  const base = new URL(basePath, location.origin);
  if (base.origin !== location.origin || base.pathname !== basePath || !basePath.endsWith('/'))
    throw new TypeError('Expected the local app base path.');
  const app = base.href;
  const shapesUrl = app + 'data/shapes.ttl';
  // A single self profile per deployment. Do not share an in-flight request
  // with another view's signal or keep a failed/cancelled request.
  let loaded;
  async function loadProfile(signal) {
    signal.throwIfAborted();
    if (loaded) return loaded;
    const response = await fetch(app + READING_FILE, {
      signal, mode: 'same-origin', credentials: 'omit', redirect: 'error',
    });
    if (!response.ok) throw new Error('Cannot read the public reading profile.');
    const data = await response.json();
    signal.throwIfAborted();
    if (data?.url !== shapesUrl || data.version !== version || !Array.isArray(data.shapes))
      throw new Error('The reading profile does not match this app and version.');
    loaded = data;
    return loaded;
  }

  const publicPods = sourceBindings(app, sources).map(({ pod, context, profile, guidance }) =>
    profile ? { pod, app, guidance, profiles: [{ context, profile, loadProfile }] } : { pod },
  );
  return { publicPods, shapesUrl };
}
