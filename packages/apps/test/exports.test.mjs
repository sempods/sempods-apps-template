// The tooling's public exports, as apps import them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { siteIdentity } from '../scripts/lib/apps.mjs';
import { TOOLING } from '../scripts/lib/paths.mjs';

const manifest = JSON.parse(
  readFileSync(join(TOOLING, 'package.json'), 'utf8'),
);

describe('package exports', () => {
  it('ships each export with its types', () => {
    for (const name of ['./vite', './browser-theme', './callback-origin', './data-contract']) {
      const entry = manifest.exports[name];
      assert.ok(entry.types && entry.default, name);
      for (const file of [entry.types, entry.default])
        assert.ok(
          manifest.files.some((dir) => file.startsWith(`./${dir}`)),
          `${file} is published`,
        );
    }
    // Only the apps' Vite configuration needs these, for its types.
    for (const peer of ['vite', 'vite-plugin-pwa'])
      assert.equal(manifest.peerDependenciesMeta[peer].optional, true, peer);
  });

  it('keeps the browser exports free of imports', () => {
    for (const file of ['browser-theme.mjs', 'callback-origin.mjs']) {
      const source = readFileSync(join(TOOLING, 'api', file), 'utf8');
      assert.doesNotMatch(source, /^\s*import\b|\bimport\(|\brequire\(/m, file);
    }
  });
});

describe('browser theme', () => {
  const saved = {};
  const fake = ({ background, readyState = 'complete' }) => {
    const listeners = new Set();
    const metas = [
      { marked: true, content: '__THEME_LIGHT__' },
      { marked: true, content: '__THEME_DARK__' },
      { marked: false, content: '#123456' },
    ];
    const state = { background, appended: 0 };
    const probe = {
      style: {},
      remove() {
        state.appended -= 1;
      },
    };
    Object.assign(globalThis, {
      window: new EventTarget(),
      document: {
        readyState,
        body: {
          append() {
            state.appended += 1;
          },
        },
        createElement: () => probe,
        querySelectorAll: (selector) => {
          assert.equal(
            selector,
            'meta[name="theme-color"][data-sempods-theme]',
          );
          return metas.filter((meta) => meta.marked);
        },
      },
      getComputedStyle: (element) => {
        assert.equal(element.style.color, 'var(--background)');
        return { color: state.background };
      },
      matchMedia: (query) => {
        assert.equal(query, '(prefers-color-scheme: dark)');
        return {
          addEventListener: (type, listener) => {
            assert.equal(type, 'change');
            listeners.add(listener);
          },
          removeEventListener: (type, listener) => listeners.delete(listener),
        };
      },
    });
    const change = () => {
      for (const listener of listeners) listener({ matches: true });
    };
    return { metas, state, listeners, change };
  };
  for (const name of ['window', 'document', 'getComputedStyle', 'matchMedia'])
    saved[name] = Object.getOwnPropertyDescriptor(globalThis, name);
  afterEach(() => {
    for (const [name, descriptor] of Object.entries(saved))
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
  });

  it('gives marked meta elements the resolved background and leaves the others', async () => {
    const { syncBrowserTheme } = await import('@sempods/apps/browser-theme');
    const { metas, state } = fake({ background: 'rgb(1, 2, 3)' });
    syncBrowserTheme();
    assert.deepEqual(
      metas.map((meta) => meta.content),
      ['rgb(1, 2, 3)', 'rgb(1, 2, 3)', '#123456'],
    );
    // The probe is gone again.
    assert.equal(state.appended, 0);
  });

  it('follows system changes until stopped', async () => {
    const { followBrowserTheme } = await import('@sempods/apps/browser-theme');
    const { metas, state, listeners, change } = fake({
      background: 'rgb(247, 249, 247)',
    });
    const stop = followBrowserTheme();
    assert.equal(metas[0].content, 'rgb(247, 249, 247)');
    assert.equal(listeners.size, 1);
    state.background = 'rgb(19, 27, 24)';
    change();
    assert.equal(metas[1].content, 'rgb(19, 27, 24)');
    // Hot module replacement disposes the module with this.
    stop();
    assert.equal(listeners.size, 0);
    state.background = 'rgb(0, 0, 0)';
    change();
    assert.equal(metas[0].content, 'rgb(19, 27, 24)');
  });

  it('resynchronizes once on load only while a stylesheet can still be pending', async () => {
    const { followBrowserTheme } = await import('@sempods/apps/browser-theme');
    for (const readyState of ['loading', 'interactive', 'complete']) {
      const { state, metas } = fake({ background: 'black', readyState });
      const stop = followBrowserTheme();
      state.background = 'ivory';
      window.dispatchEvent(new Event('load'));
      state.background = 'red';
      window.dispatchEvent(new Event('load'));
      const expected = readyState === 'complete' ? 'black' : 'ivory';
      assert.deepEqual(metas.map((meta) => meta.content), [expected, expected, '#123456']);
      stop();
    }
  });

  it('cancels the pending load sync on disposal', async () => {
    const { followBrowserTheme } = await import('@sempods/apps/browser-theme');
    const { state, metas } = fake({ background: 'navy', readyState: 'interactive' });
    const stop = followBrowserTheme();
    stop();
    state.background = 'red';
    window.dispatchEvent(new Event('load'));
    assert.equal(metas[0].content, 'navy');
  });
});

describe('callback origin', () => {
  const app = { id: 'notes', path: '/notes/' };
  const production = {
    identity: { kind: 'did-web', ...siteIdentity('https://apps.example.org', app) },
  };
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const fake = (href) => {
    const url = new URL(href);
    const replaced = [];
    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      value: {
        origin: url.origin,
        pathname: url.pathname,
        search: url.search,
        hash: url.hash,
        replace: (to) => replaced.push(to),
      },
    });
    return replaced;
  };
  afterEach(() => {
    if (saved) Object.defineProperty(globalThis, 'location', saved);
    else delete globalThis.location;
  });

  it('moves another origin to the callback origin with path, query and fragment', async () => {
    const { moveToCallbackOrigin } = await import('@sempods/apps/callback-origin');
    const replaced = fake('https://site.pages.dev/notes/tasks/a1?context=x#top');
    assert.equal(moveToCallbackOrigin(production), true);
    assert.deepEqual(replaced, [
      'https://apps.example.org/notes/tasks/a1?context=x#top',
    ]);
  });

  it('stays on the callback origin', async () => {
    const { moveToCallbackOrigin } = await import('@sempods/apps/callback-origin');
    const replaced = fake('https://apps.example.org/notes/?context=x');
    assert.equal(moveToCallbackOrigin(production), false);
    assert.deepEqual(replaced, []);
  });

  it('stays without an identity', async () => {
    const { moveToCallbackOrigin } = await import('@sempods/apps/callback-origin');
    const replaced = fake('https://apps.example.org/notes/');
    assert.equal(moveToCallbackOrigin({}), false);
    assert.equal(moveToCallbackOrigin({ signIn: 'none' }), false);
    assert.deepEqual(replaced, []);
  });

  it('stays on the fixed preview address and in local development', async () => {
    const { moveToCallbackOrigin } = await import('@sempods/apps/callback-origin');
    const preview = {
      identity: {
        kind: 'did-web',
        ...siteIdentity('https://preview--apps.example.org', app),
      },
    };
    let replaced = fake('https://preview--apps.example.org/notes/');
    assert.equal(moveToCallbackOrigin(preview), false);
    // The generated local profile reads its callback from the page.
    replaced = fake('http://localhost:5173/notes/');
    const local = {
      identity: {
        kind: 'dynamic',
        get redirectUri() {
          return `${location.origin}/notes/callback`;
        },
      },
    };
    assert.equal(moveToCallbackOrigin(local), false);
    assert.deepEqual(replaced, []);
  });
});
