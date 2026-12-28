// Used by the generated browser configuration and the JSON-LD publisher.
// Only the explicit public projection of app.json reaches this module.
export const READING_FILE = 'data/reading.json';

export function publicReading(app, sources, version) {
  const shapesUrl = app + 'data/shapes.ttl';
  // A single self profile per deployment. Do not share an in-flight request
  // with another view's signal or keep a failed/cancelled request.
  let loaded;
  async function loadProfile(signal) {
    signal.throwIfAborted();
    if (loaded) return loaded;
    const response = await fetch(app + READING_FILE, {
      signal, credentials: 'omit', redirect: 'error',
    });
    if (!response.ok) throw new Error('Cannot read the public reading profile.');
    const data = await response.json();
    signal.throwIfAborted();
    if (data?.url !== shapesUrl || data.version !== version || !Array.isArray(data.shapes))
      throw new Error('The reading profile does not match this app and version.');
    loaded = data;
    return loaded;
  }

  const publicPods = sources.map(({ pod, context, profile }) => {
    if (profile !== 'self') return { pod };
    return {
      pod,
      app,
      guidance: app + 'data/guidance.md',
      profiles: [{ context, profile: app + 'app.jsonld#data', loadProfile }],
    };
  });
  return { publicPods, shapesUrl };
}
