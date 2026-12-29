import assert from 'node:assert/strict';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import {
  invalidId,
  invalidOrigin,
  nextDevPort,
  readApps,
  validateApps,
} from '../scripts/lib/apps.mjs';
import { generatedFiles, prepareGenerated } from '../scripts/lib/generate.mjs';
import { describedApp } from '../scripts/lib/describe.mjs';
import { readJson, writeJson } from '../scripts/lib/json.mjs';
import { configureSite } from '../scripts/configure-site.mjs';
import { createApp } from '../scripts/new-app.mjs';
import {
  iconProblems,
  monogramLetter,
  monogramPng,
  ownerIconProblem,
} from '../scripts/lib/icon.mjs';
import { drawIcon } from '../scripts/icon.mjs';
import { appListing, devAddress } from '../scripts/dev.mjs';
import { MISSING_BROWSER } from '../scripts/lib/browser-check.mjs';
import {
  iconColours,
  manifestColours,
  PLAIN_COLOURS,
  themeCss,
  THEME_ROLES,
  themeNames,
  tokenColours,
} from '../scripts/lib/themes.mjs';
import { SKELETON, TOOLING } from '../scripts/lib/paths.mjs';
import {
  importedPackages,
  lintExtends,
  standaloneCopy,
  staticProblems,
  workspacePatches,
} from '../scripts/check.mjs';
import {
  adoptPageHead,
  adoptPageSplash,
  adoptPageTitle,
  builtPageProblems,
  pageProblems,
} from '../scripts/lib/page.mjs';
import { repositoryRoot } from '../scripts/lib/paths.mjs';
import { pnpmCommand, scriptArgs } from '../scripts/lib/pnpm.mjs';
import { SDK, UI_KIT } from '../scripts/lib/sdk.mjs';
import { linkTooling, templateRoot, tempRepository } from './fixture.mjs';

describe('app IDs', () => {
  it('accepts one lowercase segment', () => {
    for (const id of ['konsum', 'a', 'shopping-list', 'app2'])
      assert.equal(invalidId(id), undefined, id);
  });
  it('rejects paths, case, reserved and device names', () => {
    for (const id of [
      '../x',
      'foo/bar',
      'Konsum',
      '2go',
      'a_b',
      '',
      'x-',
      'assets',
      'callback',
      'con',
      'com1',
      'lpt9',
      'a'.repeat(41),
    ])
      assert.notEqual(invalidId(id), undefined, id);
  });
});

describe('apps.json', () => {
  const app = {
    id: 'konsum',
    language: 'de',
    path: '/konsum/',
    devPort: 5174,
    pwa: true,
  };
  it('accepts a valid manifest', () => {
    assert.deepEqual(validateApps({ schemaVersion: 2, apps: [app] }), []);
  });
  it('accepts only booleans for the optional WebAssembly opt-in', () => {
    const problems = (wasm) => validateApps({ schemaVersion: 2, apps: [{ ...app, wasm }] });
    for (const value of [true, false, undefined]) assert.deepEqual(problems(value), []);
    for (const value of [null, 0, 1, 'true', 'false', {}])
      assert.deepEqual(problems(value), ['konsum: wasm must be true or false']);
  });
  it('accepts routes as distinct lowercase addresses', () => {
    const app = (routes) => ({
      id: 'konsum',
      language: 'de',
      path: '/konsum/',
      devPort: 5174,
      pwa: true,
      routes,
    });
    const problems = (routes) =>
      validateApps({ schemaVersion: 2, apps: [app(routes)] });
    assert.deepEqual(problems(['open', 'bought', 'tasks/add']), []);
    assert.deepEqual(problems(undefined), []);
    assert.match(problems('bought').join(), /routes must be a list/);
    for (const route of ['Bought', 'a//b', '/a', 'a/', 'tasks/:id', ''])
      assert.match(problems([route]).join(), /segment is lowercase|is text/);
    assert.match(problems(['a/b/c/d/e']).join(), /at most 4 segments/);
    assert.match(problems(['callback']).join(), /reserved/);
    assert.match(problems(['assets/x']).join(), /reserved/);
    assert.match(problems(['nul']).join(), /device name on Windows/);
    assert.match(problems(['x/com1']).join(), /device name on Windows/);
    assert.match(problems(['open', 'open']).join(), /listed twice/);
  });
  it('accepts resource patterns that start with a word', () => {
    const problems = (resources, routes) =>
      validateApps({
        schemaVersion: 2,
        apps: [{ ...app, resources, ...(routes ? { routes } : {}) }],
      });
    assert.deepEqual(
      problems(['tasks/:id', 'tasks/:id/postpone'], ['tasks/add']),
      [],
    );
    assert.match(problems('tasks/:id').join(), /resources must be a list/);
    assert.match(problems([':id']).join(), /first segment is a word/);
    assert.match(problems(['tasks']).join(), /list an address without one under routes/);
    assert.match(problems(['tasks/:id/:id']).join(), /:id is used twice/);
    assert.match(problems(['tasks/:Id-1']).join(), /placeholder such as :id/);
    assert.match(problems(['callback/:id']).join(), /reserved/);
    assert.match(
      problems(['tasks/:id', 'tasks/:key']).join(),
      /tasks\/:id and tasks\/:key name the same addresses/,
    );
    assert.match(problems(['tasks/:id', 'tasks/:id']).join(), /listed twice/);
  });

  it('accepts the listing states and names the known ones otherwise', () => {
    const problems = (listing) =>
      validateApps({ schemaVersion: 2, apps: [{ ...app, listing }] });
    for (const listing of [undefined, 'published', 'draft', 'draft-listed'])
      assert.deepEqual(problems(listing), []);
    for (const listing of ['Draft', 'hidden', '', true, null])
      assert.match(
        problems(listing).join(),
        /^konsum: listing .* is not known; use "published" to show the app, "draft" to keep it off the overview while its page stays reachable by link, or "draft-listed" to show it marked as a draft$/,
      );
  });
  it('reports duplicate IDs and ports, wrong paths and languages', () => {
    const problems = validateApps({
      schemaVersion: 2,
      apps: [
        app,
        { ...app },
        { ...app, id: 'other', path: '/x/', language: 'fr' },
      ],
    });
    assert.ok(problems.some((p) => p.includes('listed twice')));
    assert.ok(problems.some((p) => p.includes('devPort 5174 is used twice')));
    assert.ok(problems.some((p) => p.includes('path must be "/other/"')));
    assert.ok(problems.some((p) => p.includes('language must be')));
  });
  it('accepts a site with HTTPS origins and a known host', () => {
    assert.deepEqual(
      validateApps({
        schemaVersion: 2,
        apps: [app],
        site: {
          production: 'https://apps.example.org',
          preview: 'https://preview--apps.netlify.app',
        },
      }),
      [],
    );
  });
  it('rejects site origins with a path, port, case, HTTP or loopback', () => {
    for (const origin of [
      'http://apps.example.org',
      'https://apps.example.org/',
      'https://apps.example.org/apps',
      'https://apps.example.org:8443',
      'https://Apps.example.org',
      'https://user@apps.example.org',
      'apps.example.org',
    ])
      assert.notEqual(invalidOrigin(origin), undefined, origin);
    const problems = validateApps({
      schemaVersion: 2,
      apps: [app],
      site: {
        preview: 'https://a.example.org',
        host: 'netlify',
      },
    });
    assert.ok(problems.some((p) => p.includes('site.production is required')));
    assert.ok(problems.some((p) => p.includes('site.host is not a known')));
    assert.ok(
      validateApps({
        schemaVersion: 2,
        apps: [app],
        site: { production: 'https://a.org', preview: 'https://a.org' },
      }).some((p) => p.includes('must differ')),
    );
  });
  it('allocates the first free development port', () => {
    assert.equal(nextDevPort({ apps: [] }), 5174);
    assert.equal(
      nextDevPort({ apps: [{ devPort: 5174 }, { devPort: 5176 }] }),
      5175,
    );
  });
});

describe('generated configuration', () => {
  const app = {
    id: 'demo',
    title: 'Demo "App"',
    language: 'en',
    path: '/demo/',
    devPort: 5180,
    pwa: true,
    about: { lang: 'en', name: 'Demo "App"', short_name: 'Demo "App"' },
  };
  // Imports a generated Vite configuration, as Vite loads it with the
  // installed tooling.
  const viteModule = async (source) => {
    const dir = linkTooling(mkdtempSync(join(tmpdir(), 'sempods-vite-')));
    try {
      const file = join(dir, 'vite.sempods.generated.mts');
      writeFileSync(file, source);
      return await import(pathToFileURL(file).href);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  it('derives callback, return path, base and PWA scope from the app path', async () => {
    const files = generatedFiles(app);
    const runtime = files['src/sempods.generated.ts'];
    assert.match(
      runtime,
      /get redirectUri\(\) \{\n\s+return `\$\{location\.origin\}\/demo\/callback`;/,
    );
    assert.match(runtime, /title: "Demo \\"App\\""/);
    assert.match(runtime, /development: 'loopback-http'/);
    const vite = files['vite.sempods.generated.ts'];
    // The behaviour comes from the tooling; the file holds the app's data.
    assert.match(vite, /from '@sempods\/apps\/vite';/);
    const { base, pageTitle, pwa, server } = await viteModule(vite);
    assert.equal(base, '/demo/');
    assert.equal(server.port, 5180);
    // Every page links the app's description by an absolute path.
    assert.deepEqual(
      pageTitle.transformIndexHtml('<head></head>').tags.find(
        (tag) => tag.attrs?.rel === 'alternate',
      ).attrs,
      { rel: 'alternate', type: 'application/ld+json', href: '/demo/app.jsonld' },
    );
    assert.equal(pwa.manifest.id, '/demo/');
    assert.equal(pwa.manifest.start_url, '/demo/');
    assert.equal(pwa.manifest.scope, '/demo/');
    // The start page, with any query: Workbox matches path and query.
    assert.equal(pwa.workbox.navigateFallback, '/demo/index.html');
    assert.deepEqual(
      pwa.workbox.navigateFallbackAllowlist.map((pattern) => pattern.source),
      ['^\\/demo\\/(?:\\?[^#]*)?$'],
    );
    assert.equal(pwa.workbox.skipWaiting, false);
    assert.equal(pwa.workbox.clientsClaim, false);
  });
  it('precaches local WebAssembly files only for the requesting PWA', async () => {
    const config = (settings) => generatedFiles(settings)['vite.sempods.generated.ts'];
    assert.equal(config({ ...app, wasm: false }), config(app));
    const original = (await viteModule(config(app))).pwa.workbox.globPatterns;
    assert.ok(original.every((pattern) => !pattern.includes('wasm')));
    const enabled = await viteModule(config({ ...app, wasm: true }));
    assert.deepEqual(enabled.pwa.workbox.globPatterns, [...original, '**/*.wasm']);
    assert.ok(!('wasm' in enabled.pwa.manifest));
    assert.equal((await viteModule(config({ ...app, pwa: false, wasm: true }))).pwa, null);
  });
  it('signs in at a preview origin only from the build values of its mode', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sempods-generated-'));
    const source = generatedFiles(app, {
      production: 'https://apps.example.org',
      preview: 'https://preview.apps.pages.dev',
    })['src/sempods.generated.ts'];
    const values = {
      VITE_SEMPODS_CLIENT_ID: 'did:web:pr-12.apps.pages.dev:demo',
      VITE_SEMPODS_REDIRECT_URI: 'https://pr-12.apps.pages.dev/demo/callback',
    };
    // Vite writes import.meta.env into every module of the build.
    let count = 0;
    const built = (env) => {
      const file = join(dir, `sempods.generated.${count++}.mts`);
      writeFileSync(file, source.replaceAll('import.meta.env', `(${JSON.stringify(env)})`));
      return import(pathToFileURL(file).href);
    };
    try {
      const pr = await built({ MODE: 'sempods-preview-origin', ...values });
      assert.equal(pr.profile, 'preview');
      assert.deepEqual(pr.runtimeOptions.identity, {
        kind: 'did-web',
        clientId: 'did:web:pr-12.apps.pages.dev:demo',
        redirectUri: 'https://pr-12.apps.pages.dev/demo/callback',
      });
      assert.equal(typeof pr.runtimeOptions.returnTo, 'function');
      // Without them, the app does not start under another identity.
      await assert.rejects(
        built({ MODE: 'sempods-preview-origin' }),
        /The build has no identity for the preview origin/,
      );
      await assert.rejects(
        built({ MODE: 'sempods-preview-origin', VITE_SEMPODS_CLIENT_ID: values.VITE_SEMPODS_CLIENT_ID }),
        /no identity for the preview origin/,
      );
      // Every other mode keeps its recorded profile, whatever the values.
      for (const [MODE, profile] of [
        ['sempods-preview', 'preview'],
        ['sempods-production', 'production'],
        ['development', 'local'],
      ]) {
        const other = await built({ MODE, ...values });
        assert.equal(other.profile, profile);
        assert.equal(other.runtimeOptions, other.profiles[profile]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('reads location only when the callback is used', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sempods-generated-'));
    try {
      // Node strips the types; the module runs without a browser's location.
      const file = join(dir, 'sempods.generated.mts');
      writeFileSync(file, generatedFiles(app)['src/sempods.generated.ts']);
      const { runtimeOptions } = await import(pathToFileURL(file).href);
      assert.equal(typeof runtimeOptions.returnTo, 'function');
      assert.throws(() => runtimeOptions.identity.redirectUri, ReferenceError);
      // An app without routes keeps the query of its start page.
      globalThis.location = { pathname: '/demo/', search: '?filter=open' };
      try {
        assert.equal(runtimeOptions.returnTo(), '/demo/?filter=open');
      } finally {
        delete globalThis.location;
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('adds a did:web profile per configured site origin', () => {
    const runtime = generatedFiles(app, {
      production: 'https://apps.example.org',
      preview: 'https://preview--apps.netlify.app',
    })['src/sempods.generated.ts'];
    for (const host of ['apps.example.org', 'preview--apps.netlify.app']) {
      assert.ok(runtime.includes(`clientId: "did:web:${host}:demo"`), host);
      assert.ok(
        runtime.includes(`redirectUri: "https://${host}/demo/callback"`),
        host,
      );
    }
    assert.match(runtime, /^  local,\n  production,\n  preview,$/m);
    assert.match(runtime, /"sempods-production": "production"/);
    // Only the local profile allows loopback HTTP.
    assert.equal(runtime.match(/development: 'loopback-http'/g).length, 1);
    const localOnly = generatedFiles(app)['src/sempods.generated.ts'];
    assert.match(localOnly, /^  local,\n\};$/m);
    // No recorded identity; only the preview origin's mode builds one, from
    // the build's values.
    assert.doesNotMatch(localOnly, /did:web:/);
    assert.equal(localOnly.match(/kind: 'did-web'/g).length, 1);
  });
  it('selects the local profile outside a site build', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sempods-generated-'));
    try {
      const file = join(dir, 'sempods.generated.mts');
      writeFileSync(
        file,
        generatedFiles(app, { production: 'https://apps.example.org' })[
          'src/sempods.generated.ts'
        ],
      );
      const { profile, profiles, runtimeOptions } = await import(
        pathToFileURL(file).href
      );
      assert.equal(profile, 'local');
      assert.deepEqual(Object.keys(profiles), ['local', 'production']);
      assert.equal(runtimeOptions, profiles.local);
      assert.deepEqual(profiles.production.identity, {
        kind: 'did-web',
        clientId: 'did:web:apps.example.org:demo',
        redirectUri: 'https://apps.example.org/demo/callback',
      });
      assert.equal(profiles.production.development, undefined);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('returns to the address a sign-in starts from and caches every declared one', async () => {
    const routed = {
      ...app,
      routes: ['list', 'tasks/add'],
      resources: ['tasks/:id', 'tasks/:id/postpone'],
    };
    const files = generatedFiles(routed);
    const { pwa } = await viteModule(files['vite.sempods.generated.ts']);
    assert.equal(
      pwa.workbox.navigateFallbackAllowlist.length,
      1,
      'the allowlist is one regular expression',
    );
    const [offline] = pwa.workbox.navigateFallbackAllowlist;
    // Workbox matches path and query.
    for (const address of [
      '/demo/',
      '/demo/?task=x',
      '/demo/list',
      '/demo/list/',
      '/demo/tasks/add',
      '/demo/tasks/aHR0cHM6Ly9leGFtcGxl',
      '/demo/tasks/aHR0c_-1/postpone?context=https%3A%2F%2Fpod',
    ])
      assert.ok(offline.test(address), address);
    for (const address of [
      '/demo',
      '/demo/callback?code=x&state=y',
      '/demo/sw.js',
      '/demo/assets/index.js',
      '/demo/tasks',
      '/demo/tasks/a.json',
      '/demo/tasks/a/b',
      '/demo/list#x',
      '/other/list',
    ])
      assert.ok(!offline.test(address), address);
    const dir = mkdtempSync(join(tmpdir(), 'sempods-generated-'));
    try {
      const file = join(dir, 'sempods.generated.mts');
      writeFileSync(file, files['src/sempods.generated.ts']);
      const { app: generated, runtimeOptions } = await import(
        pathToFileURL(file).href
      );
      assert.deepEqual(generated.routes, ['list', 'tasks/add']);
      assert.deepEqual(generated.resources, ['tasks/:id', 'tasks/:id/postpone']);
      const returnTo = (pathname, search = '') => {
        globalThis.location = { pathname, search };
        try {
          return runtimeOptions.returnTo();
        } finally {
          delete globalThis.location;
        }
      };
      assert.equal(returnTo('/demo/list'), '/demo/list');
      assert.equal(returnTo('/demo/list/'), '/demo/list');
      assert.equal(returnTo('/demo/tasks/add'), '/demo/tasks/add');
      assert.equal(
        returnTo('/demo/tasks/aHR0c/postpone', '?context=x'),
        '/demo/tasks/aHR0c/postpone?context=x',
      );
      assert.equal(returnTo('/demo/', '?task=x'), '/demo/?task=x');
      // The SDK refuses the callback's parameters in a return address.
      assert.equal(
        returnTo('/demo/list', '?state=open&filter=mine'),
        '/demo/list?filter=mine',
      );
      assert.equal(returnTo('/demo/', '?code=x&iss=y'), '/demo/');
      assert.equal(returnTo('/demo/callback', '?code=x'), '/demo/');
      assert.equal(returnTo('/demo/unknown'), '/demo/');
      assert.equal(returnTo('/demo/tasks/a.json'), '/demo/');
      assert.equal(returnTo('/other/list'), '/demo/');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('leaves the language to the app with "auto"', () => {
    const files = generatedFiles({ ...app, language: 'auto' });
    const runtime = files['src/sempods.generated.ts'];
    assert.match(runtime, /^  language: "auto",$/m);
    assert.match(runtime, /import type \{ BrowserRuntimeOptions \} from/);
    // The manifest names the language of its texts, from app.json.
    const german = { ...app.about, lang: 'de' };
    assert.match(
      generatedFiles({ ...app, language: 'auto', about: german })[
        'vite.sempods.generated.ts'
      ],
      /^    lang: "de",$/m,
    );
  });
  it('writes the manifest from app.json and the theme', async () => {
    const about = {
      lang: 'de',
      name: 'Einkauf',
      name_localized: { en: 'Shopping' },
      short_name: 'Einkauf',
      short_name_localized: { en: 'Shopping' },
      description: 'Was fehlt.',
      description_localized: { en: 'What is missing.' },
      categories: ['shopping', 'lifestyle'],
    };
    const vite = generatedFiles({ ...app, about }, undefined, {
      background: '#fdfaf6', theme: '#9c4128',
    })['vite.sempods.generated.ts'];
    assert.match(vite, /^    name_localized: \{"en":"Shopping"\},$/m);
    assert.match(vite, /^    description_localized: \{"en":"What is missing\."\},$/m);
    assert.match(vite, /^    categories: \["shopping","lifestyle"\],$/m);
    // The launch screen takes the primary: one colour before a light and a
    // dark page.
    assert.match(vite, /^    background_color: "#9c4128",$/m);
    assert.match(vite, /^    theme_color: "#9c4128",$/m);
    assert.match(
      vite,
      /src: "\/demo\/icon-maskable-512\.png", sizes: '512x512', type: 'image\/png', purpose: 'maskable'/,
    );
    // The manifest as vite-plugin-pwa gets it, in the order it is written.
    const { pwa } = await viteModule(vite);
    assert.deepEqual(Object.keys(pwa.manifest), [
      'id',
      'name',
      'name_localized',
      'short_name',
      'short_name_localized',
      'description',
      'description_localized',
      'lang',
      'categories',
      'start_url',
      'scope',
      'display',
      'background_color',
      'theme_color',
      'icons',
    ]);
    assert.equal(pwa.manifest.display, 'standalone');
    // Without a theme the tooling can read, the manifest stays white.
    const plain = generatedFiles(app)['vite.sempods.generated.ts'];
    assert.match(plain, /^    background_color: "#f7f9f7",$/m);
    assert.match(plain, /^    theme_color: "#f7f9f7",$/m);
    assert.doesNotMatch(
      generatedFiles({ ...app, pwa: false })['vite.sempods.generated.ts'],
      /sempodsPwa|manifest/,
    );
  });
  it('resolves theme placeholders without replacing owner colours and exposes localized identity', async () => {
    const dir = linkTooling(mkdtempSync(join(tmpdir(), 'sempods-identity-')));
    try {
      for (const pwa of [true, false]) {
        const files = generatedFiles({ ...app, pwa, about: {
          lang: 'de', name: 'Einkauf', description: 'Was fehlt.',
          name_localized: { en: 'Shopping' }, description_localized: { en: 'What is missing.' },
        } }, undefined, { background: '#fdfaf6', darkBackground: '#191817' });
        const vite = join(dir, `vite-${pwa}.mts`);
        writeFileSync(vite, files['vite.sempods.generated.ts']);
        const { pageTitle } = await import(pathToFileURL(vite).href);
        const original = '<meta name="theme-color" content="#123456"><meta content="__THEME_LIGHT__"><meta content="__THEME_DARK__">';
        assert.equal(pageTitle.transformIndexHtml(original).html,
          '<meta name="theme-color" content="#123456"><meta content="#fdfaf6"><meta content="#191817">');
        // The splash's name in the page's language and its text colours;
        // without a theme's text, the SDK's.
        assert.equal(
          pageTitle.transformIndexHtml('<p>__APP_NAME__</p>__THEME_TEXT_LIGHT__ __THEME_TEXT_DARK__').html,
          '<p>Shopping</p>#26382f #e5ede8',
        );
        const runtime = join(dir, `runtime-${pwa}.mts`);
        writeFileSync(runtime, files['src/sempods.generated.ts']);
        const { app: generated } = await import(pathToFileURL(runtime).href);
        assert.deepEqual(generated.localized, {
          en: { title: 'Shopping', description: 'What is missing.' },
          de: { title: 'Einkauf', description: 'Was fehlt.' },
        });
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("shows the source name in the splash of an app that follows the browser", async () => {
    const dir = linkTooling(mkdtempSync(join(tmpdir(), 'sempods-splash-')));
    try {
      const vite = join(dir, 'vite.mts');
      writeFileSync(vite, generatedFiles({ ...app, language: 'auto', about: {
        ...app.about, name_localized: { de: 'Vorführung' },
      } })['vite.sempods.generated.ts']);
      const { pageTitle } = await import(pathToFileURL(vite).href);
      assert.equal(pageTitle.transformIndexHtml('__APP_NAME__').html, 'Demo &#34;App&#34;');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('has no PWA settings when the app opts out', () => {
    assert.match(
      generatedFiles({ ...app, pwa: false })['vite.sempods.generated.ts'],
      /export const pwa: .* = null;/,
    );
  });
});

describe('repository and tooling', () => {
  let root;
  beforeEach(() => {
    root = tempRepository('sempods-paths-');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const rootManifest = () =>
    JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

  it('finds the repository from any directory inside it', () => {
    const nested = join(root, 'apps', 'demo', 'src');
    mkdirSync(nested, { recursive: true });
    assert.equal(repositoryRoot(nested), root);
    assert.equal(repositoryRoot(root), root);
    const outside = mkdtempSync(join(tmpdir(), 'sempods-outside-'));
    try {
      assert.throws(() => repositoryRoot(outside), /no apps repository here/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('requires apps.json', () => {
    rmSync(join(root, 'apps.json'));
    assert.throws(() => readApps(root), /apps\.json is missing/);
  });

  it("gives a new app the root's SDK version", () => {
    const pkg = rootManifest();
    for (const name of SDK) pkg.devDependencies[name] = '9.8.7';
    writeFileSync(join(root, 'package.json'), JSON.stringify(pkg));
    createApp(root, { id: 'demo' });
    const { dependencies } = JSON.parse(
      readFileSync(join(root, 'apps', 'demo', 'package.json'), 'utf8'),
    );
    for (const name of SDK) assert.equal(dependencies[name], '9.8.7');
    assert.deepEqual(
      Object.keys(dependencies),
      Object.keys(dependencies).sort(),
    );
    delete pkg.devDependencies[SDK[1]];
    writeFileSync(join(root, 'package.json'), JSON.stringify(pkg));
    assert.throws(
      () => createApp(root, { id: 'other' }),
      /must declare @sempods\/client-sdk/,
    );
    assert.equal(existsSync(join(root, 'apps', 'other')), false);
  });

  it('finds its own files when the tooling lives elsewhere', async () => {
    const elsewhere = mkdtempSync(join(tmpdir(), 'sempods-tooling-'));
    try {
      cpSync(join(templateRoot, 'packages', 'apps'), join(elsewhere, 'tooling'), {
        recursive: true,
        filter: (src) => !src.includes('node_modules'),
      });
      // Installed elsewhere, the tooling has its own dependencies.
      symlinkSync(
        join(templateRoot, 'packages', 'apps', 'node_modules'),
        join(elsewhere, 'tooling', 'node_modules'),
      );
      const moved = await import(
        pathToFileURL(join(elsewhere, 'tooling', 'scripts', 'new-app.mjs'))
          .href
      );
      moved.createApp(root, { id: 'demo' });
      assert.ok(existsSync(join(root, 'apps', 'demo', 'src', 'App.tsx')));
      assert.deepEqual(staticProblems(root), []);
    } finally {
      rmSync(elsewhere, { recursive: true, force: true });
    }
  });
});

describe('new-app', () => {
  let root;
  beforeEach(() => {
    root = tempRepository('sempods-template-');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('creates the app, fills its name and records it in apps.json', () => {
    const app = createApp(root, {
      id: 'konsum',
      title: 'Einkaufs<liste>',
      language: 'de',
    });
    assert.equal(app.devPort, 5174);
    const dir = join(root, 'apps', 'konsum');
    assert.equal(
      JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).name,
      'konsum',
    );
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    assert.match(html, /<html lang="de" data-actions="inverted" data-secondary="text">/);
    // The title comes from apps.json through the generated Vite plugin,
    // which escapes it.
    assert.doesNotMatch(html, /<title/);
    assert.match(
      readFileSync(join(dir, 'vite.sempods.generated.ts'), 'utf8'),
      /^  title: "Einkaufs<liste>",$/m,
    );
    // The app declares the tooling whose exports it imports.
    assert.equal(
      JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
        .devDependencies['@sempods/apps'],
      JSON.parse(readFileSync(join(TOOLING, 'package.json'), 'utf8')).version,
    );
    assert.match(
      readFileSync(join(dir, 'vite.config.ts'), 'utf8'),
      /plugins: \[\n\s+react\(\),\n\s+tailwindcss\(\),\n\s+pageTitle,/,
    );
    assert.deepEqual(prepareGenerated(dir, app).stale(), []);
    assert.match(
      readFileSync(join(dir, 'NOTES.md'), 'utf8'),
      /^# Einkaufs<liste>: development notes$/m,
    );
    // No placeholder survives, in any spelling a formatter might produce.
    const leftovers = (path) =>
      readdirSync(path, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? leftovers(join(path, entry.name))
          : /APP_(ID|TITLE|LANGUAGE)/.test(
                readFileSync(join(path, entry.name), 'latin1'),
              )
            ? [entry.name]
            : [],
      );
    assert.deepEqual(leftovers(dir), []);
    const manifest = JSON.parse(readFileSync(join(root, 'apps.json'), 'utf8'));
    const { title, description, about, ...entry } = app;
    assert.deepEqual(manifest.apps, [entry]);
    assert.deepEqual(about, {
      lang: 'de',
      name: 'Einkaufs<liste>',
      short_name: 'Einkaufs<liste>',
    });
    assert.equal(description, undefined);
    assert.deepEqual(readJson(join(dir, 'app.json')), {
      lang: 'de',
      name: title,
    });
    // By default an app follows the browser; its page starts in English.
    const second = createApp(root, { id: 'second' });
    assert.equal(second.devPort, 5175);
    assert.equal(second.language, 'auto');
    assert.match(
      readFileSync(join(root, 'apps', 'second', 'index.html'), 'utf8'),
      /<html lang="en" data-actions="inverted" data-secondary="text">/,
    );
  });

  it('draws a monogram of the title as the app icon', () => {
    createApp(root, { id: 'konsum', title: 'Einkaufsliste' });
    const pub = join(root, 'apps', 'konsum', 'public');
    assert.match(
      readFileSync(join(pub, 'favicon.svg'), 'utf8'),
      /^<svg [^>]*viewBox="0 0 64 64">.*<path d="M/,
    );
    for (const size of [192, 512]) {
      const png = readFileSync(join(pub, `icon-${size}.png`));
      assert.equal(png.toString('latin1', 1, 4), 'PNG');
      // IHDR: width and height, 8-bit RGBA.
      assert.deepEqual(
        [png.readUInt32BE(16), png.readUInt32BE(20), png[24], png[25]],
        [size, size, 8, 6],
      );
    }
  });

  it('changes nothing for an existing or invalid ID', () => {
    createApp(root, { id: 'konsum' });
    const before = readFileSync(join(root, 'apps.json'), 'utf8');
    writeFileSync(join(root, 'apps', 'konsum', 'src', 'App.tsx'), 'owner code');
    assert.throws(
      () => createApp(root, { id: 'konsum', title: 'Other' }),
      /already exists/,
    );
    assert.throws(
      () => createApp(root, { id: '../evil' }),
      /one lowercase segment/,
    );
    assert.throws(() => createApp(root, { id: 'nul' }), /device name/);
    assert.equal(readFileSync(join(root, 'apps.json'), 'utf8'), before);
    assert.equal(
      readFileSync(join(root, 'apps', 'konsum', 'src', 'App.tsx'), 'utf8'),
      'owner code',
    );
    assert.equal(existsSync(join(root, 'apps', 'evil')), false);
  });

  it('preserves other fields of apps.json when adding an app', () => {
    writeFileSync(
      join(root, 'apps.json'),
      JSON.stringify({ schemaVersion: 2, apps: [], note: 'owner' }),
    );
    createApp(root, { id: 'konsum' });
    const manifest = JSON.parse(readFileSync(join(root, 'apps.json'), 'utf8'));
    assert.equal(manifest.note, 'owner');
    assert.equal(manifest.apps[0].id, 'konsum');
  });

  it('refuses a directory that exists without a manifest entry', () => {
    mkdirSync(join(root, 'apps', 'orphan'), { recursive: true });
    assert.throws(() => createApp(root, { id: 'orphan' }), /already exists/);
  });

  it("leaves out the UI kit's components with --ui none", () => {
    createApp(root, { id: 'plain', ui: 'none' });
    const dir = join(root, 'apps', 'plain');
    const pkg = readJson(join(dir, 'package.json'));
    assert.equal(existsSync(join(dir, 'src', 'examples')), false);
    assert.equal(pkg.dependencies['lucide-react'], undefined);
    // The router and the language provider still come from the kit.
    assert.equal(pkg.dependencies[UI_KIT], readJson(join(root, 'package.json')).devDependencies[UI_KIT]);
    const css = readFileSync(join(dir, 'src', 'index.css'), 'utf8');
    assert.doesNotMatch(css, /@sempods\/app-ui/);
    assert.match(css, /^@import '\.\/themes\/sage\.css';$/m);
    // Every --sempods-* token the kit's bridge sets is mapped here too.
    const kit = readFileSync(
      new URL('../node_modules/@sempods/app-ui/styles.css', import.meta.url),
      'utf8',
    );
    // The kit's marker is no token: without it, check:theme treats the app
    // as on its own design system.
    const MARKER = '--sempods-app-ui-loaded';
    const tokens = (source) => new Set(source.match(/--sempods-[a-z-]+(?=:)/g));
    assert.ok(tokens(kit).has(MARKER));
    assert.ok(!tokens(css).has(MARKER));
    for (const token of tokens(kit))
      if (token !== MARKER) assert.ok(tokens(css).has(token), token);
    // A role a theme may leave out falls back to one check requires, so the
    // frame's focus outline and field borders stay with a minimal theme.
    for (const token of ['muted', 'line', 'field-line', 'focus']) {
      const value = css.match(new RegExp(`--sempods-${token}:([^;]*);`))[1];
      const [, role, fallback] = value.match(/^\s*var\(\s*--([a-z-]+),([^]*)\)\s*$/);
      assert.ok(!THEME_ROLES.includes(role), role);
      assert.match(fallback, /var\(--(foreground|primary)\)/, token);
    }
    const kitImports = [];
    const visit = (path) => {
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        const file = join(path, entry.name);
        if (entry.isDirectory()) visit(file);
        else if (/\.tsx?$/.test(entry.name))
          for (const [, names] of readFileSync(file, 'utf8').matchAll(
            /import (?:type )?\{([^}]*)\} from '@sempods\/app-ui'/g,
          ))
            kitImports.push(...names.split(',').map((name) => name.trim()).filter(Boolean));
        assert.doesNotMatch(
          entry.isFile() ? readFileSync(file, 'utf8') : '',
          /lucide-react|from '\.\/examples\//,
          file,
        );
      }
    };
    visit(join(dir, 'src'));
    assert.deepEqual(
      [...new Set(kitImports)].sort(),
      ['AddressModel', 'I18nProvider', 'Nav', 'replaceUrl', 'useNav'].sort(),
    );
    assert.deepEqual(staticProblems(root), []);
    // The kit's frame stays the default.
    createApp(root, { id: 'kit' });
    assert.ok(existsSync(join(root, 'apps', 'kit', 'src', 'examples')));
    assert.throws(
      () => createApp(root, { id: 'other', ui: 'spark' }),
      /^Error: ui must be one of kit, none$/,
    );
    assert.equal(existsSync(join(root, 'apps', 'other')), false);
  });
});

describe('app icon', () => {
  it('takes the first letter of the title, without accents', () => {
    assert.equal(monogramLetter('Einkaufsliste'), 'E');
    assert.equal(monogramLetter(' ärzte'), 'A');
    assert.equal(monogramLetter('2048'), undefined);
    assert.equal(monogramLetter('Ωmega'), undefined);
  });

  it('draws the letter in white on graphite, with transparent corners', () => {
    // RGBA of one pixel: the image data follows the 33 bytes of signature and
    // header and precedes the checksum and the end chunk.
    const pixel = (letter, options) => {
      const png = monogramPng(letter, 64, undefined, options);
      const rows = inflateSync(png.subarray(41, png.length - 16));
      return (x, y) => {
        const start = y * 257 + 1 + x * 4;
        return [...rows.subarray(start, start + 4)];
      };
    };
    const at = pixel('I');
    assert.deepEqual(at(0, 0), [0x1f, 0x29, 0x33, 0]);
    assert.deepEqual(at(10, 32), [0x1f, 0x29, 0x33, 255]);
    assert.deepEqual(at(32, 32), [255, 255, 255, 255]);
    // Without a letter, the square stays plain.
    assert.deepEqual(pixel(undefined)(32, 32), [0x1f, 0x29, 0x33, 255]);
    // The maskable variant fills the corners too.
    const mask = pixel('I', { maskable: true });
    assert.deepEqual(mask(0, 0), [0x1f, 0x29, 0x33, 255]);
    assert.deepEqual(mask(32, 32), [255, 255, 255, 255]);
  });
  it('keeps every letter inside the maskable safe zone', () => {
    // The middle 80 %: a circle of radius 0.4 × 64 around the centre.
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      const png = monogramPng(letter, 64, undefined, { maskable: true });
      const rows = inflateSync(png.subarray(41, png.length - 16));
      for (let y = 0; y < 64; y++)
        for (let x = 0; x < 64; x++) {
          if (Math.hypot(x + 0.5 - 32, y + 0.5 - 32) <= 25.6) continue;
          const start = y * 257 + 1 + x * 4;
          assert.deepEqual(
            [...rows.subarray(start, start + 3)],
            [0x1f, 0x29, 0x33],
            `${letter} at ${x},${y}`,
          );
        }
    }
  });
});

describe('owner icon', () => {
  let root;
  beforeEach(() => {
    root = tempRepository('sempods-owner-icon-');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="30"/></svg>\n';
  // Stands in for Chromium: records what it is asked to draw.
  const fakeBrowser = (calls, decode = () => true) => async () => ({
    newPage: async () => {
      let size;
      let html;
      return {
        route: async () => {},
        setViewportSize: async (viewport) => {
          size = viewport.width;
        },
        setContent: async (content) => {
          html = content;
        },
        locator: () => ({ evaluate: async () => decode(html) }),
        screenshot: async ({ omitBackground }) => {
          calls.push({ size, omitBackground, html });
          return Buffer.from(`png ${size} ${omitBackground}`);
        },
        close: async () => {},
      };
    },
    close: async () => calls.push('closed'),
  });

  it('accepts a square SVG only', () => {
    assert.equal(ownerIconProblem(SVG), undefined);
    assert.match(ownerIconProblem('<svg viewBox="0 0 10 12"/>'), /square viewBox/);
    assert.match(ownerIconProblem('<svg width="10" height="10"/>'), /square viewBox/);
    assert.match(ownerIconProblem('<png/>'), /holds no <svg> element/);
    for (const viewBox of ['0 0 Infinity Infinity', 'x 0 100 100', '0 0 100 100 100'])
      assert.match(ownerIconProblem(`<svg viewBox="${viewBox}"/>`), /square viewBox/);
    assert.match(
      ownerIconProblem(`<svg viewBox="0 0 1 1">${' '.repeat(64 * 1024)}</svg>`),
      /larger than 64 KB/,
    );
  });

  it("draws the owner's icon.svg instead of the monogram", async () => {
    createApp(root, { id: 'demo', title: 'Demo', theme: 'warm' });
    const dir = join(root, 'apps', 'demo');
    assert.deepEqual(iconProblems(dir, { id: 'demo', pwa: true }), []);
    writeFileSync(join(dir, 'icon.svg'), SVG);
    assert.deepEqual(iconProblems(dir, { id: 'demo', pwa: true }), [
      'apps/demo/icon.svg is not drawn into public/ yet; run pnpm run icon demo',
    ]);
    const calls = [];
    assert.deepEqual(await drawIcon(root, 'demo', { browser: fakeBrowser(calls) }), [
      'apps/demo/public/favicon.svg',
      'apps/demo/public/icon-192.png',
      'apps/demo/public/icon-512.png',
      'apps/demo/public/icon-maskable-512.png',
      'apps/demo/public/apple-touch-icon.png',
    ]);
    assert.equal(readFileSync(join(dir, 'public', 'favicon.svg'), 'utf8'), SVG);
    assert.equal(
      readFileSync(join(dir, 'public', 'icon-maskable-512.png'), 'utf8'),
      'png 512 false',
    );
    // Transparent PNGs, then the maskable one on the theme's background; the
    // SVG is only ever an image.
    const warm = manifestColours(dir).background;
    assert.notEqual(warm, '#ffffff');
    assert.deepEqual(
      calls.slice(0, 3).map(({ size, omitBackground }) => [size, omitBackground]),
      [[192, true], [512, true], [512, false]],
    );
    assert.match(calls[2].html, new RegExp(`background:${warm}`));
    assert.match(calls[0].html, /<img src="data:image\/svg\+xml;base64,/);
    assert.equal(calls.at(-1), 'closed');
    assert.deepEqual(iconProblems(dir, { id: 'demo', pwa: true }), []);
    assert.deepEqual(staticProblems(root), []);

    const launcher = SVG.replace('r="30"', 'r="25"');
    writeFileSync(join(dir, 'icon-maskable.svg'), launcher);
    assert.match(iconProblems(dir, { id: 'demo', pwa: true }).join(), /not drawn/);
    const launcherCalls = [];
    await drawIcon(root, 'demo', { browser: fakeBrowser(launcherCalls) });
    assert.deepEqual(iconProblems(dir, { id: 'demo', pwa: true }), []);
    assert.ok(launcherCalls[2].html.includes(Buffer.from(launcher).toString('base64')));
    assert.equal(launcherCalls[3].size, 180);
    assert.equal(launcherCalls[3].omitBackground, false);
    writeFileSync(join(dir, 'public/icon-512.png'), 'stale PNG');
    assert.match(iconProblems(dir, { id: 'demo', pwa: true }).join(), /not drawn/);
    await drawIcon(root, 'demo', { browser: fakeBrowser([]) });
    const palette = join(dir, 'src/themes/warm.css');
    writeFileSync(palette, readFileSync(palette, 'utf8').replace('#fdfaf6', '#ffffff'));
    assert.match(iconProblems(dir, { id: 'demo', pwa: true }).join(), /not drawn/);

    writeFileSync(join(dir, 'icon.svg'), '<svg viewBox="0 0 2 1"/>');
    await assert.rejects(
      drawIcon(root, 'demo', { browser: fakeBrowser([]) }),
      /icon\.svg needs a square viewBox/,
    );
    assert.match(staticProblems(root).join(), /apps\/demo\/icon\.svg needs a square viewBox/);
  });

  it('names the SVG that cannot be decoded and preserves existing output', async () => {
    createApp(root, { id: 'demo' });
    const dir = join(root, 'apps', 'demo');
    const original = readFileSync(join(dir, 'public/icon-192.png'));
    const broken = '<svg viewBox="0 0 100 100"><broken></svg>';
    for (const name of ['icon.svg', 'icon-maskable.svg']) {
      writeFileSync(join(dir, 'icon.svg'), SVG);
      writeFileSync(join(dir, name), broken);
      const calls = [];
      await assert.rejects(
        drawIcon(root, 'demo', {
          browser: fakeBrowser(calls, html => !html.includes(Buffer.from(broken).toString('base64'))),
        }),
        { message: `${name} cannot be drawn as an image` },
      );
      assert.deepEqual(readFileSync(join(dir, 'public/icon-192.png')), original);
      assert.equal(calls.at(-1), 'closed');
    }
  });

  it('removes the custom generation record when returning to a monogram', async () => {
    createApp(root, { id: 'demo' });
    const dir = join(root, 'apps', 'demo');
    writeFileSync(join(dir, 'icon.svg'), SVG);
    await drawIcon(root, 'demo', { browser: fakeBrowser([]) });
    assert.ok(existsSync(join(dir, '.sempods-icon.json')));
    rmSync(join(dir, 'icon.svg'));
    await drawIcon(root, 'demo');
    assert.equal(existsSync(join(dir, '.sempods-icon.json')), false);
    assert.notEqual(readFileSync(join(dir, 'public/favicon.svg'), 'utf8'), SVG);
    assert.deepEqual(iconProblems(dir, { id: 'demo', pwa: true }), []);
  });

  it('names the command that installs the browser', async () => {
    createApp(root, { id: 'demo' });
    writeFileSync(join(root, 'apps', 'demo', 'icon.svg'), SVG);
    await assert.rejects(
      drawIcon(root, 'demo', {
        browser: async () => {
          throw new Error(MISSING_BROWSER);
        },
      }),
      /run pnpm run check:theme --install-browser once, then pnpm run icon demo again/,
    );
  });

  it("reports a PWA's missing icons", () => {
    createApp(root, { id: 'demo' });
    const dir = join(root, 'apps', 'demo');
    rmSync(join(dir, 'public', 'icon-maskable-512.png'));
    assert.deepEqual(iconProblems(dir, { id: 'demo', pwa: true }), [
      'apps/demo/public/icon-maskable-512.png is missing; run pnpm run icon demo',
    ]);
    assert.deepEqual(iconProblems(dir, { id: 'demo', pwa: false }), []);
  });
});

describe('configure-site', () => {
  let root;
  const apps = () => JSON.parse(readFileSync(join(root, 'apps.json'), 'utf8'));
  const runtime = () =>
    readFileSync(
      join(root, 'apps', 'konsum', 'src', 'sempods.generated.ts'),
      'utf8',
    );
  beforeEach(() => {
    root = tempRepository('sempods-site-');
    createApp(root, { id: 'konsum', title: 'Einkauf', language: 'de' });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('records the site and regenerates every app, idempotently', () => {
    configureSite(root, {
      production: 'https://apps.example.org',
      preview: 'https://preview--apps.netlify.app',
    });
    assert.deepEqual(apps().site, {
      production: 'https://apps.example.org',
      preview: 'https://preview--apps.netlify.app',
    });
    assert.match(runtime(), /did:web:apps\.example\.org:konsum/);
    const dir = join(root, 'apps', 'konsum');
    assert.deepEqual(
      prepareGenerated(dir, describedApp(root, apps().apps[0]), apps().site).stale(),
      [],
    );
    const before = [readFileSync(join(root, 'apps.json'), 'utf8'), runtime()];
    configureSite(root, {});
    assert.deepEqual(
      [readFileSync(join(root, 'apps.json'), 'utf8'), runtime()],
      before,
    );
    // An app created later gets the site profiles too.
    createApp(root, { id: 'notes', title: 'Notes', language: 'en' });
    assert.match(
      readFileSync(
        join(root, 'apps', 'notes', 'src', 'sempods.generated.ts'),
        'utf8',
      ),
      /did:web:apps\.example\.org:notes/,
    );
  });
  it('drops the preview on request', () => {
    configureSite(root, {
      production: 'https://apps.example.org',
      preview: 'https://preview.apps.pages.dev',
    });
    configureSite(root, { noPreview: true });
    assert.deepEqual(apps().site, {
      production: 'https://apps.example.org',
    });
    assert.doesNotMatch(runtime(), /preview\.apps\.pages\.dev/);
  });
  it('changes the production origin only when asked to', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    assert.throws(
      () => configureSite(root, { production: 'https://other.example.org' }),
      /new identity.*--change-domain/,
    );
    configureSite(root, {
      production: 'https://other.example.org',
      changeDomain: true,
    });
    assert.equal(apps().site.production, 'https://other.example.org');
    assert.match(runtime(), /did:web:other\.example\.org:konsum/);
  });
  it('accepts only addresses the SDK accepts as published identities', () => {
    const before = readFileSync(join(root, 'apps.json'), 'utf8');
    for (const origin of [
      'https://localhost',
      'https://[2001:db8::2]',
      'https://a..example.org',
    ])
      assert.throws(
        () => configureSite(root, { production: origin }),
        /is not a published address the SDK accepts/,
        origin,
      );
    assert.equal(readFileSync(join(root, 'apps.json'), 'utf8'), before);
  });
  it('writes nothing for invalid input', () => {
    const before = readFileSync(join(root, 'apps.json'), 'utf8');
    assert.throws(
      () => configureSite(root, { production: 'http://apps.example.org' }),
      /site\.production must be an HTTPS origin/,
    );
    assert.throws(() => configureSite(root, {}), /--production/);
    assert.equal(readFileSync(join(root, 'apps.json'), 'utf8'), before);
  });
  it('lets check report generated files behind the site', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const manifest = apps();
    manifest.site.production = 'https://moved.example.org';
    writeFileSync(join(root, 'apps.json'), JSON.stringify(manifest));
    assert.deepEqual(
      prepareGenerated(
        join(root, 'apps', 'konsum'),
        describedApp(root, manifest.apps[0]),
        manifest.site,
      ).stale(),
      ['src/sempods.generated.ts'],
    );
  });
});

describe('check', () => {
  it('finds package names in imports', () => {
    const names = importedPackages(`
      import React from 'react';
      import type { X } from '@sempods/app-sdk/react';
      import './index.css';
      import { join } from 'node:path';
      import fs from 'fs';
      const lazy = import('lodash/fp');
      export { y } from "./y.ts";
      // import ghost from 'ghost';
      /* const old = require('legacy'); */
      const text = "import fake from 'not-a-package'";
      const cjs = require('cjs-only');
      export * from '@scope/reexported/sub';`);
    assert.deepEqual([...names].sort(), [
      '@scope/reexported',
      '@sempods/app-sdk',
      'cjs-only',
      'lodash',
      'react',
    ]);
  });

  it("requires each app to declare the installed tooling's version", () => {
    const root = tempRepository('sempods-check-');
    try {
      createApp(root, { id: 'demo' });
      assert.deepEqual(staticProblems(root), []);
      const file = join(root, 'apps', 'demo', 'package.json');
      const pkg = JSON.parse(readFileSync(file, 'utf8'));
      const { version } = JSON.parse(
        readFileSync(join(TOOLING, 'package.json'), 'utf8'),
      );
      const declare = (devDependencies, dependencies = pkg.dependencies) =>
        writeFileSync(
          file,
          JSON.stringify({ ...pkg, dependencies, devDependencies }),
        );
      // An app from before the shared exports: its generated configuration
      // now imports them.
      const { '@sempods/apps': _, ...older } = pkg.devDependencies;
      declare(older);
      const problems = staticProblems(root).join('\n');
      assert.match(
        problems,
        new RegExp(
          `apps/demo/package\\.json: @sempods/apps must be ${version.replaceAll('.', '\\.')}, the installed tooling's version, found null; run pnpm run migrate`,
        ),
      );
      assert.match(
        problems,
        /vite\.sempods\.generated\.ts imports @sempods\/apps, which apps\/demo\/package\.json does not declare/,
      );
      declare({ ...older, '@sempods/apps': '0.0.1' });
      assert.match(staticProblems(root).join('\n'), /found "0\.0\.1"/);
      // Declared as a dependency instead counts too.
      declare(older, { ...pkg.dependencies, '@sempods/apps': version });
      assert.deepEqual(staticProblems(root), []);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('requires the root SDK version and the reference the installed SDK ships', () => {
    const root = tempRepository('sempods-check-');
    try {
      const sdk = JSON.parse(
        readFileSync(join(root, 'package.json'), 'utf8'),
      ).devDependencies;
      // The root names no SDK yet.
      writeFileSync(join(root, 'package.json'), '{"devDependencies": {}}');
      assert.match(
        staticProblems(root).join('\n'),
        /root: @sempods\/app-sdk must be an exact version/,
      );
      // A root without dev dependencies is reported, not a crash.
      writeFileSync(join(root, 'package.json'), JSON.stringify({}));
      assert.match(
        staticProblems(root).join('\n'),
        /root: @sempods\/app-sdk must be an exact version/,
      );
      // A root from before the UI kit: sdk-update adds it.
      writeFileSync(
        join(root, 'package.json'),
        JSON.stringify({
          devDependencies: {
            '@sempods/app-sdk': sdk['@sempods/app-sdk'],
            '@sempods/client-sdk': sdk['@sempods/client-sdk'],
          },
        }),
      );
      assert.deepEqual(staticProblems(root), [
        "root: package.json declares no @sempods/app-ui; run pnpm run sdk-update <version>, which adds it at the SDK's version",
      ]);
      writeFileSync(join(root, 'package.json'), JSON.stringify({ devDependencies: sdk }));
      assert.deepEqual(staticProblems(root), []);
      // An installed SDK without its shipped reference (before 0.3.0).
      const installed = join(root, 'node_modules', '@sempods', 'app-sdk');
      mkdirSync(installed, { recursive: true });
      writeFileSync(
        join(installed, 'package.json'),
        JSON.stringify({ version: sdk['@sempods/app-sdk'] }),
      );
      assert.match(
        staticProblems(root).join('\n'),
        /ships no app-author reference/,
      );
      mkdirSync(join(installed, 'docs'));
      writeFileSync(join(installed, 'docs', 'ai-app-builder.md'), '# Entry\n');
      assert.deepEqual(staticProblems(root), []);
      // An installed version other than the declared one is drift.
      writeFileSync(
        join(installed, 'package.json'),
        JSON.stringify({ version: '9.9.9' }),
      );
      assert.match(staticProblems(root).join('\n'), /SDK versions differ/);
      rmSync(join(root, 'node_modules'), { recursive: true });
      // A release outside the range the tooling supports.
      writeFileSync(
        join(root, 'package.json'),
        JSON.stringify({
          devDependencies: {
            '@sempods/app-sdk': '99.0.0',
            '@sempods/app-ui': '99.0.0',
            '@sempods/client-sdk': '99.0.0',
          },
        }),
      );
      assert.match(
        staticProblems(root).join('\n'),
        /@sempods\/app-sdk 99\.0\.0 is outside the range @sempods\/apps/,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('keeps the UI kit at the SDK version in the apps that use it', () => {
    const root = tempRepository('sempods-check-');
    try {
      createApp(root, { id: 'demo' });
      createApp(root, { id: 'old' });
      const manifest = (id) => join(root, 'apps', id, 'package.json');
      const edit = (id, change) => {
        const pkg = JSON.parse(readFileSync(manifest(id), 'utf8'));
        change(pkg.dependencies);
        writeFileSync(manifest(id), JSON.stringify(pkg));
      };
      // An app from before the UI kit declares none and imports none.
      edit('old', (deps) => delete deps['@sempods/app-ui']);
      const src = join(root, 'apps', 'old', 'src');
      rmSync(join(src, 'examples'), { recursive: true });
      rmSync(join(src, 'demo'), { recursive: true });
      for (const file of readdirSync(src))
        if (file.endsWith('.tsx') || file === 'places.ts') rmSync(join(src, file));
      writeFileSync(join(src, 'main.tsx'), "document.body.textContent = 'Old app';\n");
      assert.deepEqual(staticProblems(root), []);
      edit('demo', (deps) => (deps['@sempods/app-ui'] = '9.9.9'));
      assert.match(staticProblems(root).join('\n'), /SDK versions differ/);
      edit('demo', (deps) => (deps['@sempods/app-ui'] = '^0.7.0'));
      assert.match(
        staticProblems(root).join('\n'),
        /apps\/demo: @sempods\/app-ui must be an exact version/,
      );
      // A manifest whose dependencies are null is reported too.
      const pkg = JSON.parse(readFileSync(manifest('old'), 'utf8'));
      writeFileSync(manifest('old'), JSON.stringify({ ...pkg, dependencies: null }));
      assert.match(
        staticProblems(root).join('\n'),
        /apps\/old: @sempods\/app-sdk must be an exact version/,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('reports undeclared imports, edited generated files and SDK version drift', () => {
    const root = tempRepository('sempods-check-');
    try {
      createApp(root, { id: 'demo' });
      assert.deepEqual(staticProblems(root), []);

      const dir = join(root, 'apps', 'demo');
      writeFileSync(
        join(dir, 'src', 'extra.ts'),
        "import confetti from 'canvas-confetti';\n",
      );
      mkdirSync(join(dir, 'tests'));
      writeFileSync(
        join(dir, 'tests', 'helper.cjs'),
        "module.exports = require('left-pad');\n",
      );
      mkdirSync(join(dir, 'tests', 'nested'));
      writeFileSync(
        join(dir, 'tests', 'nested', 'undeclared.test.mts'),
        "import { unified } from 'unified';\n",
      );
      writeFileSync(
        join(dir, 'tests', 'nested', 'helper.cts'),
        "import yaml = require('js-yaml');\n",
      );
      mkdirSync(join(dir, 'dist'));
      writeFileSync(join(dir, 'dist', 'bundle.js'), "import 'bundled-only';\n");
      writeFileSync(join(dir, 'vite.sempods.generated.ts'), '// edited\n');
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      pkg.dependencies['@sempods/client-sdk'] = '^0.1.0';
      writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
      const problems = staticProblems(root).join('\n');
      assert.match(problems, /imports canvas-confetti/);
      assert.match(problems, /tests\/helper\.cjs imports left-pad/);
      assert.match(problems, /undeclared\.test\.mts imports unified/);
      assert.match(problems, /helper\.cts imports js-yaml/);
      assert.doesNotMatch(problems, /bundled-only/);
      mkdirSync(join(root, 'apps', 'orphan'));
      assert.match(
        staticProblems(root).join('\n'),
        /apps\/orphan is not listed in apps\.json/,
      );
      assert.match(
        problems,
        /vite\.sempods\.generated\.ts does not match apps\.json/,
      );
      assert.match(problems, /must be an exact version/);
      assert.match(problems, /SDK versions differ/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('standalone copy', () => {
  const PM = 'pnpm@11.28.2';
  let root;
  let work;
  beforeEach(() => {
    root = tempRepository('sempods-standalone-');
    work = mkdtempSync(join(tmpdir(), 'sempods-standalone-work-'));
    createApp(root, { id: 'demo' });
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  });
  const workspace = (patched = '') =>
    writeFileSync(
      join(root, 'pnpm-workspace.yaml'),
      `packages:\n  - 'apps/*'\n\nsaveExact: true\n${patched}`,
    );
  const patch = (path) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), `patch of ${path}\n`);
  };

  it('carries the patch files the workspace names, wherever they lie', () => {
    workspace(
      'patchedDependencies:\n' +
        '  is-number@7.0.0: patches/is-number@7.0.0.patch\n' +
        "  '@scope/tool': tooling/fixes/tool.patch\n" +
        '  lucide-react: apps/demo/patches/lucide.patch\n',
    );
    patch('patches/is-number@7.0.0.patch');
    patch('tooling/fixes/tool.patch');
    patch('apps/demo/patches/lucide.patch');
    patch('patches/unused.patch');
    const { dir, problems } = standaloneCopy(root, 'demo', work, PM);
    assert.deepEqual(problems, []);
    assert.equal(dir, join(work, 'apps', 'demo'));
    for (const path of [
      'patches/is-number@7.0.0.patch',
      'tooling/fixes/tool.patch',
      'apps/demo/patches/lucide.patch',
    ])
      assert.equal(
        readFileSync(join(dir, path), 'utf8'),
        `patch of ${path}\n`,
        path,
      );
    // Only what the settings name: the copy stays the app on its own.
    assert.equal(existsSync(join(dir, 'patches', 'unused.patch')), false);
    assert.equal(existsSync(join(work, 'apps.json')), false);
    assert.equal(existsSync(join(work, 'package.json')), false);
    // pnpm in the copy finds every patch the copied settings name.
    assert.deepEqual(
      workspacePatches(dir).map(({ path }) => existsSync(join(dir, path))),
      [true, true, true],
    );
    assert.equal(readJson(join(dir, 'package.json')).packageManager, PM);
  });

  it('copies no patches when the workspace patches nothing', () => {
    workspace();
    assert.deepEqual(standaloneCopy(root, 'demo', work, PM).problems, []);
    assert.equal(existsSync(join(work, 'apps', 'demo', 'patches')), false);
  });

  it('names a patch file that is missing or outside the repository', () => {
    workspace(
      'patchedDependencies:\n' +
        '  is-number@7.0.0: patches/missing.patch\n' +
        '  semver: ../elsewhere/semver.patch\n',
    );
    const problems = standaloneCopy(root, 'demo', work, PM).problems.join(
      '\n',
    );
    assert.match(
      problems,
      /pnpm-workspace\.yaml: patchedDependencies names patches\/missing\.patch for is-number@7\.0\.0, which does not exist; restore it, or remove the entry with pnpm patch-remove is-number@7\.0\.0/,
    );
    assert.match(
      problems,
      /names \.\.\/elsewhere\/semver\.patch for semver, which lies outside the repository/,
    );
  });

  const lintConfig = (path, config) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(config));
  };

  it('carries the lint configs an app extends, at the same relative paths', () => {
    workspace();
    lintConfig('apps/demo/.oxlintrc.json', {
      extends: ['../../oxlint.spark.json', './oxlint.local.json', 'some-package'],
    });
    lintConfig('apps/demo/oxlint.local.json', { rules: {} });
    // Comments are allowed, and an extended file may extend further files,
    // also back in a cycle.
    mkdirSync(join(root, 'lint'));
    writeFileSync(
      join(root, 'oxlint.spark.json'),
      '{\n  // Spark only.\n  "extends": ["lint/base.json"],\n  "rules": {},\n}\n',
    );
    lintConfig('lint/base.json', { extends: ['../oxlint.spark.json', 'nested/x.json'] });
    lintConfig('lint/nested/x.json', { rules: {} });
    // A nested config in a subdirectory of the app counts too.
    lintConfig('apps/demo/src/legacy/.oxlintrc.json', {
      extends: ['../../../../lint/legacy.json'],
    });
    lintConfig('lint/legacy.json', { rules: {} });
    lintConfig('lint/unused.json', { rules: {} });

    assert.deepEqual(
      lintExtends(root, 'demo')
        .map(({ path }) => path.replaceAll('\\', '/'))
        .sort(),
      [
        'apps/demo/oxlint.local.json',
        'lint/base.json',
        'lint/legacy.json',
        'lint/nested/x.json',
        'oxlint.spark.json',
      ],
    );
    const { dir, problems } = standaloneCopy(root, 'demo', work, PM);
    assert.deepEqual(problems, []);
    for (const [from, entry] of [
      ['.oxlintrc.json', '../../oxlint.spark.json'],
      ['src/legacy/.oxlintrc.json', '../../../../lint/legacy.json'],
      ['../../oxlint.spark.json', 'lint/base.json'],
      ['../../lint/base.json', 'nested/x.json'],
    ])
      assert.equal(
        readFileSync(resolve(dir, from, '..', entry), 'utf8'),
        readFileSync(resolve(root, 'apps', 'demo', from, '..', entry), 'utf8'),
        `${from} extends ${entry}`,
      );
    assert.equal(existsSync(join(work, 'lint', 'unused.json')), false);
  });

  it('names a lint config the app extends that is missing or outside the repository', () => {
    workspace();
    lintConfig('apps/demo/.oxlintrc.json', {
      extends: ['../../oxlint.spark.json', '../../../shared/oxlint.json'],
    });
    lintConfig('oxlint.spark.json', { extends: ['./lint/gone.json'] });
    const problems = standaloneCopy(root, 'demo', work, PM).problems.join(
      '\n',
    );
    assert.match(
      problems,
      /apps\/demo\/\.oxlintrc\.json extends \.\.\/\.\.\/\.\.\/shared\/oxlint\.json, which lies outside the repository; move it into the repository/,
    );
    assert.match(
      problems,
      /oxlint\.spark\.json extends \.\/lint\/gone\.json, which does not exist; restore it, or remove the entry from extends/,
    );
  });
});

describe('page title', () => {
  let root;
  let dir;
  const app = { id: 'demo', title: 'Demo & Co' };
  const file = (name) => join(dir, name);
  const page = () => readFileSync(file('index.html'), 'utf8');
  // The skeleton's files of 0.7, which the migration moves.
  const config07 = `import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { base, pwa, server } from './vite.sempods.generated.ts';

// Base path, development port and PWA settings come from apps.json through the
// generated file; add your own plugins and options here.
export default defineConfig({
  base,
  server,
  preview: server,
  plugins: [react(), ...(pwa ? [VitePWA(pwa)] : [])],
});
`;
  const page07 = (title) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${title}</title>
  </head>
  <body>
    <svg><title>Logo</title></svg>
  </body>
</html>
`;
  beforeEach(() => {
    root = tempRepository('sempods-page-');
    createApp(root, { id: 'demo', title: app.title });
    dir = join(root, 'apps', 'demo');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('reports an own page title and a Vite config without the plugin', () => {
    assert.deepEqual(pageProblems(dir, 'demo'), []);
    // An SVG title in the body is not the page's.
    writeFileSync(
      file('index.html'),
      page07('x').replace(/ {4}<title>x<\/title>\n/, ''),
    );
    assert.deepEqual(pageProblems(dir, 'demo'), []);
    writeFileSync(
      file('index.html'),
      page07('x').replace('<title>x</title>', '<TITLE id="t">x</TITLE>'),
    );
    writeFileSync(file('vite.config.ts'), config07);
    const problems = pageProblems(dir, 'demo').join('\n');
    assert.match(problems, /index\.html has its own <title>/);
    assert.match(problems, /vite\.config\.ts does not add pageTitle/);
    assert.match(staticProblems(root).join('\n'), /has its own <title>/);
  });

  it("moves an app with the skeleton's files to the generated title", () => {
    writeFileSync(file('vite.config.ts'), config07);
    writeFileSync(file('index.html'), page07('Demo &#38; Co'));
    assert.deepEqual(adoptPageTitle(dir, app), [
      'apps/demo/vite.config.ts',
      'apps/demo/index.html',
    ]);
    assert.deepEqual(pageProblems(dir, 'demo'), []);
    assert.match(page(), /<svg><title>Logo<\/title><\/svg>/);
    assert.deepEqual(adoptPageTitle(dir, app), []);
  });

  it('leaves changed files to the owner', () => {
    const custom = config07.replace('react()', 'react(), extra()');
    writeFileSync(file('vite.config.ts'), custom);
    writeFileSync(file('index.html'), page07('Demo &#38; Co'));
    // Without the plugin the page keeps its title.
    assert.deepEqual(adoptPageTitle(dir, app), []);
    assert.equal(readFileSync(file('vite.config.ts'), 'utf8'), custom);
    // With the plugin, a title other than the app's stays for the owner.
    writeFileSync(file('vite.config.ts'), config07);
    writeFileSync(file('index.html'), page07('Hand-made'));
    assert.deepEqual(adoptPageTitle(dir, app), ['apps/demo/vite.config.ts']);
    assert.match(page(), /<title>Hand-made<\/title>/);
    assert.equal(pageProblems(dir, 'demo').length, 1);
  });

  it("updates the skeleton's 0.7 head lines an app kept", () => {
    const viewport07 =
      '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n';
    const theme07 = '    <meta name="theme-color" content="#176354" />\n';
    const head07 = page07('x').replace(
      '    <meta charset="UTF-8" />\n',
      `    <meta charset="UTF-8" />\n${viewport07}${theme07}`,
    );
    writeFileSync(file('index.html'), head07);
    assert.deepEqual(adoptPageHead(dir, app), ['apps/demo/index.html']);
    const skeleton = readFileSync(
      join(SKELETON, 'index.html'),
      'utf8',
    );
    assert.match(page(), /interactive-widget=resizes-content/);
    assert.match(page(), /prefers-color-scheme: dark\)" content="__THEME_DARK__"/);
    assert.doesNotMatch(page(), /#176354/);
    for (const line of page().split('\n').filter((l) => l.includes('<meta')))
      assert.ok(skeleton.includes(line), line);
    assert.deepEqual(adoptPageHead(dir, app), []);
    // A changed colour is the owner's.
    writeFileSync(file('index.html'), head07.replace('#176354', '#123456'));
    assert.deepEqual(adoptPageHead(dir, app), ['apps/demo/index.html']);
    assert.match(page(), /content="#123456"/);
    assert.match(page(), /interactive-widget/);
    // A page with Windows line endings keeps them.
    writeFileSync(file('index.html'), head07.replaceAll('\n', '\r\n'));
    assert.deepEqual(adoptPageHead(dir, app), ['apps/demo/index.html']);
    assert.doesNotMatch(page(), /#176354|initial-scale=1\.0" \/>/);
    assert.doesNotMatch(page(), /[^\r]\n/);
  });

  // The skeleton's page from before the splash (0.10.0 to 0.11.0-dev).
  const withoutSplash = () =>
    readFileSync(join(SKELETON, 'index.html'), 'utf8')
      .replace(/ {4}<!-- The startup splash below[\s\S]*?<\/style>\n/, '')
      .replace(/ {4}<div id="root">\n[\s\S]*?\n {4}<\/div>\n/, '    <div id="root"></div>\n');

  it('adds the startup splash to a page that has the skeleton\'s empty root', () => {
    const skeleton = readFileSync(join(SKELETON, 'index.html'), 'utf8');
    const old = withoutSplash();
    assert.doesNotMatch(old, /splash|name="color-scheme"/);
    writeFileSync(file('index.html'), old);
    assert.deepEqual(adoptPageSplash(dir, app), ['apps/demo/index.html']);
    assert.equal(page(), skeleton);
    assert.deepEqual(adoptPageSplash(dir, app), []);
    // Windows line endings stay.
    writeFileSync(file('index.html'), old.replaceAll('\n', '\r\n'));
    assert.deepEqual(adoptPageSplash(dir, app), ['apps/demo/index.html']);
    assert.equal(page(), skeleton.replaceAll('\n', '\r\n'));
    // An own color-scheme meta element is kept, and not doubled.
    const own = old.replace(
      '  </head>',
      '    <meta name="color-scheme" content="light" />\n  </head>',
    );
    writeFileSync(file('index.html'), own);
    assert.deepEqual(adoptPageSplash(dir, app), ['apps/demo/index.html']);
    assert.equal(page().match(/name="color-scheme"/g).length, 1);
    assert.match(page(), /content="light" \/>\n {4}<style>/);
  });

  it('leaves a page in another shape to the owner', () => {
    const old = withoutSplash();
    for (const html of [
      old.replace('<div id="root"></div>', '<div id="root">Loading</div>'),
      old.replace('<div id="root"></div>', '<div id="root"></div><div id="splash"></div>'),
      old.replace('    <div id="root"></div>', '  <div id="root"></div>'),
    ]) {
      writeFileSync(file('index.html'), html);
      assert.deepEqual(adoptPageSplash(dir, app), []);
      assert.equal(page(), html);
    }
    // Without the generated plugin nothing would fill its name.
    writeFileSync(file('index.html'), old);
    writeFileSync(file('vite.config.ts'), config07);
    assert.deepEqual(adoptPageSplash(dir, app), []);
  });

  it('reports a built page with unfilled placeholders or a missing splash icon', () => {
    const out = join(dir, 'dist');
    mkdirSync(out, { recursive: true });
    const demo = { id: 'demo', path: '/demo/' };
    assert.deepEqual(builtPageProblems(out, demo), []);
    const built = (name, src) =>
      `<html><head><meta content="#fff"></head><body><div id="root"><div id="splash"><div><img src="${src}" alt=""><p>${name}</p></div></div></div></body></html>`;
    writeFileSync(join(out, 'index.html'), built('Demo', '/demo/favicon.svg'));
    writeFileSync(join(out, 'favicon.svg'), '<svg/>');
    assert.deepEqual(builtPageProblems(out, demo), []);
    writeFileSync(
      join(out, 'index.html'),
      built('__APP_NAME__', '/favicon.svg').replace('#fff', '__THEME_LIGHT__'),
    );
    const problems = builtPageProblems(out, demo).join('\n');
    assert.match(problems, /still contains __THEME_LIGHT__, __APP_NAME__; keep pageTitle/);
    assert.match(problems, /shows \/favicon\.svg, which is no file of the built app/);
    writeFileSync(join(out, 'index.html'), built('Demo', '/demo/'));
    assert.match(builtPageProblems(out, demo).join(), /no file of the built app/);
    // As the browser resolves it: a query or fragment, a relative path and an
    // escaped name find the file; another origin is not the build's to check.
    for (const src of [
      '/demo/favicon.svg?v=2',
      '/demo/favicon.svg#icon',
      'favicon.svg',
      '/demo/fav%69con.svg',
      'https://cdn.example/icon.svg',
      'data:image/svg+xml,%3Csvg/%3E',
    ]) {
      writeFileSync(join(out, 'index.html'), built('Demo', src));
      assert.deepEqual(builtPageProblems(out, demo), [], src);
    }
    for (const src of ['/demo/missing.svg?v=2', '/other/favicon.svg', '/demo/%E0%A4%A.svg']) {
      writeFileSync(join(out, 'index.html'), built('Demo', src));
      assert.match(builtPageProblems(out, demo).join(), /no file of the built app/, src);
    }
  });
});

describe('themes', () => {
  // WCAG 2 relative luminance and contrast ratio of two #rrggbb colours.
  const luminance = (hex) =>
    [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  };

  it("falls back to the installed SDK's and UI kit's default colours", () => {
    // The splash without a theme hands over to the SDK's startup screen on
    // these defaults; a new SDK release that changes them must change these.
    const installed = (path) =>
      readFileSync(new URL(`../node_modules/@sempods/${path}`, import.meta.url), 'utf8');
    const pair = (source, pattern) => {
      const match = source.match(pattern);
      assert.ok(match, `${pattern} not found`);
      return [match[1], match[2]];
    };
    const sdk = installed('app-sdk/dist/react/styles.js');
    const kit = installed('app-ui/styles.css');
    const hex = '(#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})';
    const background = [PLAIN_COLOURS.background, PLAIN_COLOURS.darkBackground];
    const text = [PLAIN_COLOURS.text, PLAIN_COLOURS.darkText];
    assert.deepEqual(pair(sdk, new RegExp(`--sp-bg:var\\(--sempods-bg,light-dark\\(${hex}\\)`)), background);
    assert.deepEqual(pair(sdk, new RegExp(`--sp-text:var\\(--sempods-text,light-dark\\(${hex}\\)`)), text);
    assert.deepEqual(pair(kit, new RegExp(`--background: light-dark\\(${hex}\\)`)), background);
    assert.deepEqual(pair(kit, new RegExp(`--foreground: light-dark\\(${hex}\\)`)), text);
  });

  it('ships sage as the default while retaining the other themes', () => {
    assert.deepEqual(themeNames(), ['sage', 'calm', 'fresh', 'playful', 'warm']);
  });

  for (const [label, primary, expected] of [
    [
      'uses the light primary for installed chrome',
      '--primary: light-dark(#9c4128, #f0a184);',
      '#9c4128',
    ],
    ['falls back to the light background without a primary', '', '#fdfaf6'],
  ]) {
    it(`manifestColours ${label}`, () => {
      const dir = mkdtempSync(join(tmpdir(), 'sempods-manifest-theme-'));
      try {
        mkdirSync(join(dir, 'src', 'themes'), { recursive: true });
        writeFileSync(
          join(dir, 'src', 'index.css'),
          "@import './themes/custom.css';\n",
        );
        writeFileSync(
          join(dir, 'src', 'themes', 'custom.css'),
          `:root { --background: light-dark(#fdfaf6, #191817); ${primary} }`,
        );
        assert.deepEqual(manifestColours(dir), {
          background: '#fdfaf6',
          darkBackground: '#191817',
          theme: expected,
          // A theme without a text role: the SDK's own text colours.
          text: '#26382f',
          darkText: '#e5ede8',
        });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }

  // The rest states of the palette; check:theme checks every pair, hover
  // and action variant in a browser.
  it('keeps text, fields and focus readable in light and dark mode', () => {
    const pairs = [
      ['foreground', 'background', 4.5],
      ['card-foreground', 'card', 4.5],
      ['popover-foreground', 'popover', 4.5],
      ['accent-foreground', 'accent', 4.5],
      ['secondary-foreground', 'secondary', 4.5],
      ['muted-foreground', 'background', 4.5],
      ['muted-foreground', 'muted', 4.5],
      ['muted-foreground', 'card', 4.5],
      ['muted-foreground', 'popover', 4.5],
      ['primary-foreground', 'primary', 4.5],
      ['destructive', 'background', 4.5],
      ['input', 'background', 3],
      ['input', 'card', 3],
      ['input', 'popover', 3],
      ['ring', 'background', 3],
      ['ring', 'popover', 3],
    ];
    for (const name of themeNames()) {
      const css = themeCss(SKELETON, name);
      const role = (r) =>
        tokenColours(css, r) ??
        tokenColours(
          css,
          css.match(new RegExp(`--${r}: var\\(--([a-z-]+)\\)`))?.[1] ?? r,
        );
      for (const mode of ['light', 'dark'])
        for (const [fg, bg, minimum] of pairs) {
          const ratio = contrast(role(fg)[mode], role(bg)[mode]);
          assert.ok(
            ratio >= minimum,
            `${name} ${mode} ${fg} on ${bg}: ${ratio.toFixed(2)}`,
          );
        }
    }
  });
});

describe('app theme and icon', () => {
  let root;
  beforeEach(() => {
    root = linkTooling(tempRepository('sempods-theme-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const file = (...path) => readFileSync(join(root, 'apps', ...path), 'utf8');

  it("fills the startup splash with the app's name and its theme's colours", async () => {
    createApp(root, { id: 'demo', title: 'A $& <B>', theme: 'warm' });
    const dir = join(root, 'apps', 'demo');
    const css = themeCss(SKELETON, 'warm');
    const background = tokenColours(css, 'background');
    const text = tokenColours(css, 'foreground');
    assert.deepEqual(manifestColours(dir), {
      background: background.light,
      darkBackground: background.dark,
      theme: tokenColours(css, 'primary').light,
      text: text.light,
      darkText: text.dark,
    });
    const vite = join(dir, 'vite.sempods.generated.mts');
    writeFileSync(vite, file('demo', 'vite.sempods.generated.ts'));
    const { pageTitle } = await import(pathToFileURL(vite).href);
    const html = pageTitle.transformIndexHtml(file('demo', 'index.html')).html;
    assert.match(html, /<p>A \$&#38; &#60;B&#62;<\/p>/);
    assert.ok(
      html.includes(
        `light-dark(${background.light}, ${background.dark})`,
      ),
    );
    assert.ok(html.includes(`light-dark(${text.light}, ${text.dark})`));
    assert.doesNotMatch(html, /__[A-Z_]+__/);
  });

  it('imports the chosen theme and draws the icon in its primary colour', () => {
    createApp(root, { id: 'demo', title: 'Demo', theme: 'warm' });
    assert.match(
      file('demo', 'src', 'index.css'),
      /^@import '\.\/themes\/warm\.css';$/m,
    );
    const warm = iconColours(themeCss(SKELETON, 'warm'));
    assert.match(
      file('demo', 'public', 'favicon.svg'),
      new RegExp(`fill:${warm.light.background}`),
    );
    createApp(root, { id: 'plain', title: 'Plain' });
    assert.match(file('plain', 'src', 'index.css'), /themes\/sage\.css/);
    assert.throws(
      () => createApp(root, { id: 'odd', theme: 'neon' }),
      /theme must be one of sage, calm, fresh, playful, warm/,
    );
  });

  it('draws the icon again after a theme change', async () => {
    createApp(root, { id: 'demo', title: 'Demo' });
    const css = join(root, 'apps', 'demo', 'src', 'index.css');
    writeFileSync(css, file('demo', 'src', 'index.css').replace('sage', 'fresh'));
    assert.deepEqual(await drawIcon(root, 'demo'), [
      'apps/demo/public/favicon.svg',
      'apps/demo/public/icon-192.png',
      'apps/demo/public/icon-512.png',
      'apps/demo/public/icon-maskable-512.png',
      'apps/demo/public/apple-touch-icon.png',
    ]);
    const fresh = iconColours(themeCss(SKELETON, 'fresh'));
    assert.match(
      file('demo', 'public', 'favicon.svg'),
      new RegExp(`fill:${fresh.light.background}`),
    );
    // An app from before the UI kit declares no kit and imports its theme in
    // src/main.tsx, with its --sempods-* tokens.
    const manifest = join(root, 'apps', 'demo', 'package.json');
    const { [UI_KIT]: kit, ...dependencies } = readJson(manifest).dependencies;
    assert.ok(kit);
    writeJson(manifest, { ...readJson(manifest), dependencies });
    writeFileSync(css, "@import 'tailwindcss';\n");
    const main = join(root, 'apps', 'demo', 'src', 'main.tsx');
    writeFileSync(main, "import './themes/old.css';\n");
    writeFileSync(
      join(root, 'apps', 'demo', 'src', 'themes', 'old.css'),
      ':root {\n  --sempods-accent: light-dark(#176354, #7fd1bd);\n  --sempods-on-accent: light-dark(#ffffff, #0b2a23);\n}\n',
    );
    await drawIcon(root, 'demo');
    assert.match(file('demo', 'public', 'favicon.svg'), /fill:#176354/);
    writeFileSync(main, "import './index.css';\n");
    await assert.rejects(drawIcon(root, 'demo'), /imports no theme/);
    await assert.rejects(drawIcon(root, 'none'), /lists no app "none"/);
  });

  it('carries a description to the sign-in screen, manifest and overview', () => {
    const app = createApp(root, {
      id: 'demo',
      title: 'Demo',
      description: ' Shopping made easy. ',
    });
    assert.equal(app.description, 'Shopping made easy.');
    assert.match(
      file('demo', 'src', 'sempods.generated.ts'),
      /description: "Shopping made easy\.",/,
    );
    assert.match(
      file('demo', 'vite.sempods.generated.ts'),
      /description: "Shopping made easy\.",/,
    );
    assert.match(
      file('demo', 'src', 'App.tsx'),
      /description=\{identity\.description\}/,
    );
    createApp(root, { id: 'bare' });
    assert.match(
      file('bare', 'src', 'sempods.generated.ts'),
      /description: null,/,
    );
    assert.doesNotMatch(
      file('bare', 'vite.sempods.generated.ts'),
      /description:/,
    );
    assert.throws(
      () => createApp(root, { id: 'long', description: 'x'.repeat(121) }),
      /at most 120 characters/,
    );
  });
});

describe('script arguments', () => {
  it('keeps the active pnpm even when PATH points at a different version', () => {
    const args = ['install', '--frozen-lockfile'];
    const env = { npm_config_user_agent: 'pnpm/11.28.2 npm/? node/v24.15.0' };
    for (const file of ['pnpm.cjs', 'pnpm.mjs', 'pnpm.js']) {
      const cli = resolve('a path with spaces', file);
      assert.deepEqual(pnpmCommand(args, { ...env, npm_execpath: cli }), {
        command: process.execPath,
        args: [cli, ...args],
        shell: false,
      });
    }
    for (const other of [
      {},
      { ...env, npm_execpath: 'pnpm.cjs' },
      { ...env, npm_execpath: resolve('npm-cli.js') },
      { npm_execpath: resolve('pnpm.mjs'), npm_config_user_agent: 'npm/11' },
    ]) {
      assert.equal(pnpmCommand(args, other).command, 'pnpm');
    }
  });

  it('drops the leading -- that pnpm passes through', () => {
    assert.deepEqual(scriptArgs(['--', '--standalone', 'all']), [
      '--standalone',
      'all',
    ]);
    assert.deepEqual(scriptArgs(['--standalone', 'all']), [
      '--standalone',
      'all',
    ]);
    assert.deepEqual(scriptArgs(['demo', '--', 'x']), ['demo', '--', 'x']);
  });
});

describe('dev', () => {
  let root;
  beforeEach(() => {
    root = tempRepository('sempods-dev-');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('enters the demo outside the scope of a previous preview worker', () => {
    createApp(root, { id: 'konsum', title: 'Einkauf', language: 'de' });
    const app = describedApp(root, readApps(root).apps[0]);
    assert.equal(devAddress(app, true), `http://127.0.0.1:${app.devPort}/konsum?demo`);
    assert.equal(devAddress(app), `http://127.0.0.1:${app.devPort}/konsum/`);
  });

  it('lists every app with its address when no app is named', () => {
    assert.match(appListing(root), /no apps yet[\s\S]*pnpm run new-app <id>/);
    createApp(root, { id: 'konsum', title: 'Einkauf', language: 'de' });
    createApp(root, { id: 'notes', title: 'Notes', language: 'en' });
    const { apps } = readApps(root);
    assert.equal(
      appListing(root),
      [
        'Apps:',
        `  konsum  Einkauf  http://127.0.0.1:${apps[0].devPort}/konsum/`,
        `  notes   Notes  http://127.0.0.1:${apps[1].devPort}/notes/`,
        '',
        'Start one with pnpm run dev <id>, for example pnpm run dev konsum.',
      ].join('\n'),
    );
  });
});
