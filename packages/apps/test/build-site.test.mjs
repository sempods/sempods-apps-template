import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { frameHeaders } from '../instructions/examples/frame-headers.mjs';
import { buildSite } from '../scripts/build-site.mjs';
import { configureSite } from '../scripts/configure-site.mjs';
import { catalogScripts } from '../scripts/lib/overview.mjs';
import {
  CLIENT_LIMIT,
  HEADER_RULE_LIMIT,
  headerRules,
  headersFile,
  headersProblem,
  manifestAddresses,
} from '../scripts/lib/published.mjs';
import {
  MODULES, SHELL_REVISION, sameScripts, scriptPolicyFromHeaders, sitePolicy,
} from '../scripts/lib/script-policy.mjs';
import { createApp } from '../scripts/new-app.mjs';
import { regenerate } from '../scripts/regenerate.mjs';
import { tempRepository } from './fixture.mjs';
import { png } from './images.mjs';

describe('build-site', () => {
  let root;
  let builds;
  const read = (path) => readFileSync(join(root, 'site-dist', path), 'utf8');
  const exists = (path) => existsSync(join(root, 'site-dist', path));
  const hash = (code) => "'sha256-" + createHash('sha256').update(code).digest('base64') + "'";
  const allowed = (headers, pages) => {
    const policy = scriptPolicyFromHeaders(headers);
    const hashes = new Set(pages.flatMap((page) =>
      [...page.matchAll(/<script(?! type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g)]
        .map(([, code]) => hash(code)),
    ));
    assert.equal(policy, [
      "frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'", "worker-src 'self'",
      "script-src 'strict-dynamic' " + [...hashes].sort().join(' '),
    ].join('; '));
  };
  // Stands in for the app's `vite build`: what the PWA build would write.
  const build = (appDir, mode, outDir) => {
    builds.push([appDir.split(/[\\/]/).pop(), mode, outDir]);
    mkdirSync(outDir, { recursive: true });
    // Vite copies public/ into the output.
    cpSync(join(appDir, 'public'), outDir, { recursive: true });
    const id = builds.at(-1)[0];
    writeFileSync(join(outDir, MODULES), JSON.stringify({
      'index.html': { file: 'entry.js', isEntry: true },
    }));
    writeFileSync(join(outDir, 'entry.js'), 'export default ' + JSON.stringify(id));
    writeFileSync(
      join(outDir, 'index.html'),
      `<!doctype html><html><head><title>x</title><script type="module" src="/${id}/entry.js"></script></head><p>${mode}</p></html>`,
    );
    // The PWA plugin writes the manifest from the generated configuration:
    // sempodsPwa takes the app's path as identity, start and scope.
    const vite = readFileSync(join(appDir, 'vite.sempods.generated.ts'), 'utf8');
    const scope = /= sempodsPwa\(/.test(vite)
      ? vite.match(/^export const base = (".*");$/m)?.[1]
      : undefined;
    if (scope) {
      writeFileSync(join(outDir, 'sw.js'), `shell("${SHELL_REVISION}")`);
      writeFileSync(
        join(outDir, 'manifest.webmanifest'),
        JSON.stringify({ id: JSON.parse(scope), start_url: JSON.parse(scope), scope: JSON.parse(scope) }),
      );
    }
    return true;
  };
  beforeEach(() => {
    builds = [];
    root = tempRepository('sempods-build-site-');
    createApp(root, { id: 'konsum', title: 'Einkauf', language: 'de' });
    createApp(root, { id: 'notes', title: 'Notes', language: 'en', pwa: false });
    // The SDK's notices, as the installed package ships them.
    for (const name of ['app-sdk', 'client-sdk', 'app-ui']) {
      const dir = join(root, 'node_modules', '@sempods', name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'LICENSE'), `${name} licence\n`);
      writeFileSync(join(dir, 'NOTICE'), `${name} notice\n`);
    }
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('needs a configured profile', () => {
    assert.throws(() => buildSite(root, { build }), /no site\.production/);
    configureSite(root, { production: 'https://apps.example.org' });
    assert.throws(
      () => buildSite(root, { profile: 'preview', build }),
      /no site\.preview/,
    );
    assert.throws(
      () => buildSite(root, { profile: 'staging', build }),
      /one of production, preview/,
    );
    assert.equal(builds.length, 0);
  });

  it('publishes the overview with its empty state before the first app', () => {
    const empty = tempRepository('sempods-build-site-empty-');
    try {
      configureSite(empty, { production: 'https://apps.example.org' });
      const result = buildSite(empty, { build });
      assert.equal(builds.length, 0);
      assert.deepEqual(result.apps, []);
      assert.deepEqual(result.warnings, []);
      const file = (path) => readFileSync(join(empty, 'site-dist', path), 'utf8');
      const index = file('index.html');
      // Without a catalog or apps, the visitor's browser picks the language.
      assert.match(index, /<html lang="en" data-languages="en de">/);
      assert.match(index, /<div class="empty">/);
      assert.match(index, /Apps will appear here soon\./);
      assert.match(index, /Hier erscheinen bald Apps\./);
      assert.match(index, /navigator\.languages/);
      assert.doesNotMatch(index, /class="app-list"|<footer>/);
      assert.match(file('404.html'), /<title data-titles="[^"]*">Page not found<\/title>/);
      assert.match(file('favicon.svg'), /<svg /);
      const catalog = JSON.parse(file('apps.jsonld'));
      assert.equal(catalog['@id'], 'https://apps.example.org/');
      assert.equal(catalog.numberOfItems, 0);
      assert.deepEqual(catalog.itemListElement, []);
      allowed(file('_headers'), [index, file('404.html')]);
      assert.equal(
        file('_headers').replace(/^#.*\n/gm, ''),
        `/*\n  X-Frame-Options: DENY\n  Content-Security-Policy: ${scriptPolicyFromHeaders(file('_headers'))}\n/apps.jsonld\n  Access-Control-Allow-Origin: *\n/\n  Link: </apps.jsonld>; rel="alternate"; type="application/ld+json"\n`,
      );
      assert.equal(existsSync(join(empty, 'site-dist', '_redirects')), false);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it('allows exactly the known catalog scripts and generated app loaders on each origin', () => {
    configureSite(root, { production: 'https://apps.example.org', preview: 'https://preview.example.org' });
    for (const options of [{}, { profile: 'preview' }, { previewOrigin: 'https://pr-8.apps.pages.dev' }]) {
      buildSite(root, { build, ...options });
      allowed(read('_headers'), [
        'index.html', '404.html', 'apps/konsum/index.html', 'apps/notes/index.html',
        'konsum/index.html', 'notes/index.html',
      ].map(read));
      for (const app of ['notes', 'konsum']) {
        assert.ok(!exists(app + '/' + MODULES));
        const page = read(app + '/index.html');
        assert.ok(page.includes(hash(read(app + '/entry.js')).slice(1, -1)));
        assert.equal(page, read(app + '/callback.html'));
        assert.ok(sameScripts(page, '<!-- <script>example()</script> -->' + page));
        assert.ok(!sameScripts(page, page + '<script src="/other.js"></script>'));
        assert.ok(!sameScripts(page, page.replace('entry.src', 'other.src')));
      }
    }
  });

  it('preloads only the static module graph once, with integrity and one early loader', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const split = (dir, mode, out) => {
      build(dir, mode, out);
      writeFileSync(join(out, MODULES), JSON.stringify({
        'index.html': { file: 'entry.js', isEntry: true, imports: ['a', 'b'], dynamicImports: ['lazy'] },
        a: { file: 'a.js', imports: ['b'] },
        b: { file: 'b.js', imports: ['a'] },
        lazy: { file: 'lazy.js' },
      }));
      for (const name of ['a.js', 'b.js', 'lazy.js'])
        writeFileSync(join(out, name), `export default "${name}"`);
      const file = join(out, 'index.html');
      const page = readFileSync(file, 'utf8').replace('<head>', `<head>
        <link rel="stylesheet" href="/style.css">
        <link rel="modulepreload" href="/a.js">
        <link rel="modulepreload" href="/untrusted.js">`);
      writeFileSync(file, page);
      return true;
    };
    buildSite(root, { build: split });
    const page = read('notes/index.html');
    assert.equal(page.match(/<script\b/g).length, 1);
    assert.ok(page.includes('<script data-sempods-entry>'));
    assert.ok(page.indexOf('<script data-sempods-entry>') < page.indexOf('<link rel="stylesheet"'));
    assert.doesNotMatch(page, /<link rel="modulepreload"|untrusted\.js|lazy\.js/);
    for (const file of ['entry.js', 'a.js', 'b.js']) {
      assert.equal(page.split(`/notes/${file}`).length, 2);
      assert.ok(page.includes(hash(read('notes/' + file)).slice(1, -1)));
    }
    allowed(read('_headers'), [
      'index.html', 'apps/konsum/index.html', 'konsum/index.html', 'notes/index.html',
    ].map(read));
    const invalid = (dir, mode, out) => {
      split(dir, mode, out);
      const file = join(out, MODULES);
      const manifest = JSON.parse(readFileSync(file, 'utf8'));
      manifest.b.file = '../other.js';
      writeFileSync(file, JSON.stringify(manifest));
      return true;
    };
    assert.throws(() => buildSite(root, { build: invalid }), /invalid static module/);
  });

  it('checks startup code against the source and rejects extra scripts or a missing worker revision', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const add = (extra) => (...args) => {
      build(...args);
      const file = join(args[2], 'index.html');
      writeFileSync(file, readFileSync(file, 'utf8').replace('</head>', extra + '</head>'));
      return true;
    };
    const startup = '<script data-sempods-startup>\nwindow.theme = true\n</script>';
    for (const script of [
      '<script>window.theme = true</script>', startup,
      '<script type=module src=/konsum/other.js></script>',
      '<script data-sempods-startup src=/other.js></script>',
    ])
      assert.throws(() => buildSite(root, { build: add(script) }), /unexpected script/);
    for (const id of ['konsum', 'notes']) {
      const file = join(root, 'apps', id, 'index.html');
      writeFileSync(file, readFileSync(file, 'utf8').replace('</head>', startup + '</head>'));
    }
    buildSite(root, { build: add(startup.replaceAll('\n', '\r\n')) });
    const digest = hash('\nwindow.theme = true\n');
    assert.equal(scriptPolicyFromHeaders(read('_headers')).split(digest).length, 2);
    assert.throws(() => buildSite(root, { build: add(startup.replace('true', 'false')) }), /unexpected script/);
    assert.throws(() => buildSite(root, { build: add(startup + startup) }), /unexpected script/);
    assert.throws(() => buildSite(root, { build }), /startup script is missing/);
    assert.throws(() => buildSite(root, { build: (...args) => {
      add(startup)(...args);
      writeFileSync(join(args[2], 'sw.js'), '/* custom */');
      return true;
    } }), /Restore VitePWA/);
  });

  it('keeps new script hashes when an existing Pages rule changes framing', () => {
    const own = (path) => [
      path, '  ! X-Frame-Options', '  ! Content-Security-Policy',
      '  Content-Security-Policy: frame-ancestors https://intranet.example.org',
    ].join('\n');
    const overrides = own('/notes') + '\n' + own('/notes/*');
    for (const code of ['first()', 'next()']) {
      const policy = sitePolicy([code]);
      const generated = headersFile([], { policy });
      const result = frameHeaders(generated, overrides);
      assert.equal(scriptPolicyFromHeaders(result), policy);
      const custom = policy.replace("frame-ancestors 'none'", 'frame-ancestors https://intranet.example.org');
      assert.equal(result.split('Content-Security-Policy: ' + custom).length, 3);
      assert.throws(() => frameHeaders(generated, overrides.replace('frame-ancestors', 'script-src')), /Review/);
      assert.throws(() => frameHeaders(generated, own('/notes') + 'x'.repeat(2000)), /2000/);
      assert.throws(() => frameHeaders(generated, (own('/notes') + '\n').repeat(100)), /100/);
    }
    assert.throws(() => frameHeaders('', overrides), /Missing generated/);
  });

  it('counts indentation and the header name against the Pages line limit', () => {
    const room = 2000 - '  Content-Security-Policy: '.length;
    assert.doesNotThrow(() => headersFile([], { policy: 'x'.repeat(room) }));
    assert.throws(() => headersFile([], { policy: 'x'.repeat(room + 1) }), /2000.*split/);
    const catalog = catalogScripts([{ listed: true, id: 'notes', languages: ['en', 'de'], name: {} }]);
    assert.equal(catalog.length, 4);
    for (const scriptsPerApp of [1, 2]) {
      const fits = 30 / scriptsPerApp;
      for (const wasm of [false, true]) {
        const headers = (apps) => {
          const scripts = Array.from({ length: apps * scriptsPerApp }, (_, i) => String(i));
          return headersFile([], { policy: sitePolicy([...catalog, ...scripts], { wasm }) });
        };
        assert.doesNotThrow(() => headers(fits));
        assert.throws(() => headers(fits + 1), /Content-Security-Policy.*2000/);
      }
    }
  });

  it('provides the catalog mark for the header and tab, with an owner override', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    buildSite(root, { build });
    for (const path of ['index.html', '404.html']) {
      assert.match(read(path), /<link rel="icon"[^>]+href="\/favicon\.svg"/);
      assert.match(read(path), /<img src="\/favicon\.svg"[^>]+alt=""[^>]*>sempods/);
    }
    assert.match(read('favicon.svg'), /prefers-color-scheme: dark/);
    assert.equal(read('favicon.svg').match(/<rect /g).length, 3);
    const custom = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle r="7"/></svg>';
    writeFileSync(join(root, 'favicon.svg'), custom);
    buildSite(root, { build });
    assert.equal(read('favicon.svg'), custom);
  });

  it('builds each app with its site mode into its own path', () => {
    configureSite(root, {
      production: 'https://apps.example.org',
      preview: 'https://preview.apps.pages.dev',
    });
    const { apps, site } = buildSite(root, { profile: 'preview', build });
    assert.equal(site.preview, 'https://preview.apps.pages.dev');
    assert.deepEqual(
      apps.map((app) => app.id),
      ['konsum', 'notes'],
    );
    assert.deepEqual(
      builds,
      [
        ['konsum', 'sempods-preview', join(root, 'site-dist', 'konsum')],
        ['notes', 'sempods-preview', join(root, 'site-dist', 'notes')],
      ],
    );
    assert.deepEqual(JSON.parse(read('konsum/did.json')), {
      '@context': 'https://www.w3.org/ns/did/v1',
      id: 'did:web:preview.apps.pages.dev:konsum',
    });
    for (const name of ['app-sdk', 'client-sdk', 'app-ui'])
      for (const file of ['LICENSE', 'NOTICE'])
        assert.equal(
          read(`notes/licenses/${name}/${file}`),
          `${name} ${file === 'LICENSE' ? 'licence' : 'notice'}\n`,
        );
    // Only the packages an app declares: an app without the UI kit.
    const pkg = join(root, 'apps', 'notes', 'package.json');
    const manifest = JSON.parse(readFileSync(pkg, 'utf8'));
    delete manifest.dependencies['@sempods/app-ui'];
    writeFileSync(pkg, JSON.stringify(manifest));
    buildSite(root, { profile: 'preview', build });
    assert.equal(exists('notes/licenses/app-ui'), false);
    assert.equal(exists('konsum/licenses/app-ui/LICENSE'), true);
    // The local build stays where vite preview serves it.
    assert.equal(existsSync(join(root, 'apps', 'konsum', 'dist')), false);
  });

  it('serves each callback from a file at its path, without rewrites', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const { rewrites } = buildSite(root, { build });
    assert.equal(read('konsum/callback.html'), read('konsum/index.html'));
    // A fresh app needs a rewrite only for its overview's item links.
    assert.deepEqual(rewrites, [
      '/konsum/items/:id /konsum/ 200',
      '/notes/items/:id /notes/ 200',
    ]);
    assert.match(read('404.html'), /<h1><span data-l="en" lang="en">Page not found<\/span>/);
    // No site may frame a page, the descriptions may be read from any
    // origin, only the installed app revalidates its worker and manifest,
    // and the overview, each app's page and start page link their JSON-LD.
    const link = (document) => `  Link: <${document}>; rel="alternate"; type="application/ld+json"`;
    assert.equal(
      read('_headers').replace(/^#.*\n/gm, ''),
      [
        '/*',
        '  X-Frame-Options: DENY',
        '  Content-Security-Policy: ' + scriptPolicyFromHeaders(read('_headers')),
        '/apps.jsonld',
        '  Access-Control-Allow-Origin: *',
        '/',
        link('/apps.jsonld'),
        // One rule for what every app gets alike, by its path segment.
        '/:app/app.jsonld',
        '  Access-Control-Allow-Origin: *',
        '/:app/data/shapes.ttl',
        '  Access-Control-Allow-Origin: *',
        '  Content-Type: text/turtle; charset=utf-8',
        '/:app/data/examples.ttl',
        '  Access-Control-Allow-Origin: *',
        '  Content-Type: text/turtle; charset=utf-8',
        '/:app/data/guidance.md',
        '  Access-Control-Allow-Origin: *',
        '  Content-Type: text/markdown; charset=utf-8',
        '/:app/sw.js',
        '  Cache-Control: public, max-age=0, must-revalidate',
        '/:app/manifest.webmanifest',
        '  Cache-Control: public, max-age=0, must-revalidate',
        '  Content-Type: application/manifest+json',
        '/apps/konsum/',
        link('/konsum/app.jsonld'),
        '/konsum/',
        link('/konsum/app.jsonld'),
        '/apps/notes/',
        link('/notes/app.jsonld'),
        '/notes/',
        link('/notes/app.jsonld'),
        '',
      ].join('\n'),
    );
  });

  it("publishes each app's descriptions under its IRI", () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const file = join(root, 'apps.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    manifest.catalog = {
      lang: 'de',
      name: 'Danilos Apps',
      name_localized: { en: "Danilo's apps" },
      publisher: 'https://pod.example.org/profile/card#me',
    };
    writeFileSync(file, JSON.stringify(manifest));
    const konsum = join(root, 'apps', 'konsum');
    writeFileSync(
      join(konsum, 'app.json'),
      JSON.stringify({
        lang: 'de',
        name: 'Einkauf',
        description: 'Was fehlt.',
        categories: ['shopping'],
      }),
    );
    writeFileSync(join(konsum, 'details.md'), '## Wofür\n\nFür alle.\n');
    regenerate(root);
    buildSite(root, { build });
    const json = (path) => JSON.parse(read(path));
    const iri = 'https://apps.example.org/konsum/';
    const description = json('konsum/app.jsonld');
    const shapes = `${iri}data/shapes.ttl`;
    const resource = (file, role, format) => ({
      '@type': 'prof:ResourceDescriptor',
      'prof:hasRole': { '@id': `role:${role}` },
      'prof:hasArtifact': { '@id': `${iri}data/${file}` },
      'dct:format': format,
    });
    assert.deepEqual(description, {
      '@context': [
        'https://schema.org/',
        {
          name: { '@container': '@language' },
          description: { '@container': '@language' },
          caption: { '@container': '@language' },
        },
        {
          apps: 'https://apps.sempods.org/ns#',
          dct: 'http://purl.org/dc/terms/',
          owl: 'http://www.w3.org/2002/07/owl#',
          prof: 'http://www.w3.org/ns/dx/prof/',
          role: 'http://www.w3.org/ns/dx/prof/role/',
        },
      ],
      '@id': iri,
      '@type': 'WebApplication',
      name: { de: 'Einkauf' },
      description: { de: 'Was fehlt.' },
      subjectOf: [
        {
          '@type': 'TextObject',
          inLanguage: 'de',
          encodingFormat: 'text/markdown',
          text: '## Wofür\n\nFür alle.\n',
        },
      ],
      // The skeleton's contract: shapes resolved against their published
      // address, so another app names the same shapes.
      'dct:conformsTo': {
        '@id': `${iri}app.jsonld#data`,
        '@type': 'prof:Profile',
        'owl:versionInfo': '1.0.0',
        'prof:hasResource': [
          resource('shapes.ttl', 'validation', 'text/turtle'),
          resource('examples.ttl', 'example', 'text/turtle'),
          resource('guidance.md', 'guidance', 'text/markdown'),
        ],
      },
      'apps:readsShape': [{ '@id': `${shapes}#Note` }],
      'apps:writesShape': [{ '@id': `${shapes}#Note` }],
      applicationCategory: ['shopping'],
      inLanguage: ['de'],
      url: iri,
      mainEntityOfPage: { '@id': 'https://apps.example.org/apps/konsum/' },
      image: `${iri}icon-512.png`,
      isPartOf: { '@id': 'https://apps.example.org/' },
      publisher: { '@id': 'https://pod.example.org/profile/card#me' },
      identifier: [
        'did:web:apps.example.org:konsum',
        `${iri}client.json`,
      ],
    });
    assert.deepEqual(json('konsum/client.json'), {
      client_id: `${iri}client.json`,
      client_name: 'Einkauf',
      client_uri: iri,
      logo_uri: `${iri}icon-512.png`,
      redirect_uris: [`${iri}callback`],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_methods_supported: ['none'],
      token_endpoint_auth_method: 'none',
      application_type: 'web',
    });
    const catalog = json('apps.jsonld');
    assert.equal(catalog['@id'], 'https://apps.example.org/');
    assert.deepEqual(catalog.name, { de: 'Danilos Apps', en: "Danilo's apps" });
    assert.deepEqual(
      catalog.itemListElement.map(({ position, item }) => [position, item['@id'], item.name]),
      [
        [1, iri, { de: 'Einkauf' }],
        [2, 'https://apps.example.org/notes/', { en: 'Notes' }],
      ],
    );
    assert.equal('subjectOf' in catalog.itemListElement[0].item, false);
    assert.deepEqual(catalog.itemListElement[0].item.mainEntityOfPage, {
      '@id': 'https://apps.example.org/apps/konsum/',
    });
    assert.match(read('index.html'), /<link rel="alternate" type="application\/ld\+json" href="\/apps\.jsonld" \/>/);
  });

  it('keeps _headers within the rules Cloudflare Pages reads', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    // 13 installable apps, each with its data contract.
    for (let i = 0; i < 11; i++) createApp(root, { id: `app-${i}`, title: `App ${i}`, language: 'en' });
    const file = join(root, 'apps.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    for (const app of manifest.apps) app.pwa = true;
    writeFileSync(file, JSON.stringify(manifest));
    regenerate(root);
    const { apps, warnings } = buildSite(root, { build });
    assert.equal(apps.length, 13);
    const headers = read('_headers');
    // The site's three rules, one per file every app has alike, and the two
    // Link rules of each app.
    assert.equal(headerRules(headers), 3 + 6 + 2 * 13);
    assert.deepEqual(warnings, []);
    for (const { id } of apps)
      for (const page of [`/apps/${id}/`, `/${id}/`])
        assert.ok(headers.includes(`\n${page}\n  Link: </${id}/app.jsonld>;`), page);
    // Far more apps than that would exceed the limit, which build-site
    // reports.
    const many = Array.from({ length: 46 }, (_, i) => ({
      id: `a${i}`,
      path: `/a${i}/`,
      pwa: true,
    }));
    const fits = headersFile(many.slice(0, 45));
    assert.equal(headerRules(fits), HEADER_RULE_LIMIT - 1);
    assert.equal(headersProblem(fits), undefined);
    assert.equal(
      headersProblem(headersFile(many)),
      "_headers has 101 rules, more than the 100 Cloudflare Pages accepts; there, the last apps' pages may lose their Link header.",
    );
  });

  it("publishes every app's data contract at its profile addresses", () => {
    configureSite(root, {
      production: 'https://apps.example.org',
      preview: 'https://preview.example.org',
    });
    const example = fileURLToPath(new URL('../instructions/examples/articles/', import.meta.url));
    const dir = join(root, 'apps/konsum');
    cpSync(example, join(dir, 'data'), { recursive: true });
    writeFileSync(join(dir, 'data/drafts.md'), 'Private draft');

    buildSite(root, { profile: 'preview', build });
    const description = JSON.parse(read('konsum/app.jsonld'));
    const profile = description['dct:conformsTo'];
    assert.equal(profile['@type'], 'prof:Profile');
    assert.equal(profile['@id'], 'https://preview.example.org/konsum/app.jsonld#data');
    assert.equal(profile['owl:versionInfo'], '1.0.0');
    const files = JSON.parse(read('konsum/build.json')).files.map(({ path }) => path);
    const expected = {
      validation: ['shapes.ttl', 'text/turtle'],
      example: ['examples.ttl', 'text/turtle'],
      guidance: ['guidance.md', 'text/markdown'],
    };
    const resources = profile['prof:hasResource'];
    assert.equal(resources.length, 3);
    for (const [role, [file, type]] of Object.entries(expected)) {
      const resource = resources.find((r) => r['prof:hasRole']['@id'] === 'role:' + role);
      const path = '/konsum/data/' + file;
      assert.equal(resource['prof:hasArtifact']['@id'], 'https://preview.example.org' + path);
      assert.equal(resource['dct:format'], type);
      assert.equal(read(path.slice(1)), readFileSync(join(example, file), 'utf8'));
      assert.ok(read('_headers').includes(`/:app/data/${file}\n  Access-Control-Allow-Origin: *\n  Content-Type: ${type}`));
      assert.ok(files.includes(path));
    }
    // The journal only reads articles; its shape is named at the address
    // the shapes are published at.
    assert.deepEqual(description['apps:readsShape'], [
      { '@id': 'https://preview.example.org/konsum/data/shapes.ttl#Article' },
    ]);
    assert.equal('apps:writesShape' in description, false);
    assert.equal(exists('konsum/data/drafts.md'), false);
    // Every app publishes one: notes keeps the skeleton's.
    assert.match(read('notes/data/shapes.ttl'), /sh:targetClass schema:NoteDigitalDocument/);
    assert.deepEqual(JSON.parse(read('notes/app.jsonld'))['apps:writesShape'], [
      { '@id': 'https://preview.example.org/notes/data/shapes.ttl#Note' },
    ]);

    // The app's page names the data in plain words and links the contract.
    const page = read('apps/konsum/index.html');
    assert.ok(
      page.includes('<li><span lang="de">Artikel</span> <span class="how">(<span data-l="en" lang="en">reads</span><span data-l="de" lang="de">liest</span>)</span></li>'),
    );
    for (const file of ['shapes.ttl', 'examples.ttl', 'guidance.md'])
      assert.ok(page.includes(`<a href="/konsum/data/${file}">`), file);
    assert.ok(
      read('apps/notes/index.html').includes('<li><span lang="en">Note</span> <span class="how">(<span data-l="en" lang="en">reads and writes</span><span data-l="de" lang="de">liest und schreibt</span>)</span></li>'),
    );

    // A shape another app publishes is named by its address.
    const other = 'https://other.example.org/catalog/data/shapes.ttl#Release';
    writeFileSync(
      join(dir, 'data/shapes.ttl'),
      `${readFileSync(join(example, 'shapes.ttl'), 'utf8')}\n<../> apps:readsShape <${other}> .\n`,
    );
    buildSite(root, { build });
    assert.deepEqual(JSON.parse(read('konsum/app.jsonld'))['apps:readsShape'].map((shape) => shape['@id']), [
      'https://apps.example.org/konsum/data/shapes.ttl#Article',
      other,
    ]);
    assert.ok(read('apps/konsum/index.html').includes(`<a href="${other}">Release</a>`));

    // A contract that does not say what it describes is not published.
    writeFileSync(join(dir, 'data/shapes.ttl'), readFileSync(join(example, 'shapes.ttl'), 'utf8').replace('<> owl:versionInfo "1.0.0" .', ''));
    assert.throws(() => buildSite(root, { build }), /apps\/konsum: data\/shapes\.ttl has no single version/);
    cpSync(example, join(dir, 'data'), { recursive: true });

    mkdirSync(join(dir, 'public/data'));
    writeFileSync(join(dir, 'public/data/shapes.ttl'), 'a duplicate public asset');
    assert.throws(() => buildSite(root, { build }), /already builds data\/shapes\.ttl.*data contract/);
    assert.equal(read('konsum/data/shapes.ttl'), 'a duplicate public asset');
    rmSync(join(dir, 'public/data/shapes.ttl'));

    rmSync(join(dir, 'data/guidance.md'));
    assert.throws(() => buildSite(root, { build }), /guidance\.md must be a non-empty regular file/);
    symlinkSync(join(dir, 'data/drafts.md'), join(dir, 'data/guidance.md'));
    assert.throws(() => buildSite(root, { build }), /guidance\.md must be a non-empty regular file/);
    rmSync(join(dir, 'data'), { recursive: true });
    assert.throws(() => buildSite(root, { build }), /has no data contract\. Every app describes the data it reads and writes/);
  });

  it('lists every published file of an app with its digest', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    buildSite(root, { build });
    const { files } = JSON.parse(read('konsum/build.json'));
    const paths = files.map((entry) => entry.path);
    assert.deepEqual(paths, [...paths].sort());
    for (const path of [
      '/konsum/index.html',
      '/konsum/callback.html',
      '/konsum/app.jsonld',
      '/konsum/client.json',
      '/konsum/did.json',
      '/konsum/manifest.webmanifest',
      '/konsum/sw.js',
      '/konsum/icon-maskable-512.png',
    ])
      assert.ok(paths.includes(path), path);
    assert.equal(paths.includes('/konsum/build.json'), false);
    for (const { path, sha256 } of files)
      assert.equal(
        createHash('sha256').update(readFileSync(join(root, 'site-dist', path))).digest('hex'),
        sha256,
        path,
      );
  });

  it("refuses an app whose documents name it differently", () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const withManifest = (fields) => (appDir, mode, outDir) => {
      build(appDir, mode, outDir);
      if (existsSync(join(outDir, 'manifest.webmanifest')))
        writeFileSync(
          join(outDir, 'manifest.webmanifest'),
          JSON.stringify({ id: './', start_url: './', scope: './', ...fields }),
        );
      return true;
    };
    const differs = (key, actual) =>
      new RegExp(
        `apps/konsum: manifest\\.webmanifest ${key} is ${actual}, not "https://apps\\.example\\.org/konsum/"`,
      );
    assert.throws(
      () => buildSite(root, { build: withManifest({ id: '/other/' }) }),
      differs('id', '"https://apps\\.example\\.org/other/"'),
    );
    // The id resolves against the start URL's origin, not the manifest's
    // address: "./" names the site root, which every app would share.
    assert.throws(
      () => buildSite(root, { build: withManifest({ id: './' }) }),
      differs('id', '"https://apps\\.example\\.org/"'),
    );
    // Without a start URL, the browser starts at whichever page linked the
    // manifest.
    assert.throws(
      () => buildSite(root, { build: withManifest({ id: 'konsum/', start_url: '' }) }),
      differs('start_url', '""'),
    );
    // "konsum/" is the app, although it reads like a relative path. An empty
    // id falls back to the start URL, an empty scope to its directory.
    for (const fields of [{ id: 'konsum/' }, { id: '' }, { id: '', scope: '' }])
      buildSite(root, { build: withManifest(fields) });
  });

  it('reads the addresses of a manifest as a browser does', () => {
    const at = 'https://apps.example.org/konsum/manifest.webmanifest';
    const app = 'https://apps.example.org/konsum/';
    const read = (fields) => manifestAddresses({ start_url: './', ...fields }, at);
    assert.deepEqual(read({ id: 'konsum/#a', scope: '.?x#y' }), {
      id: app,
      start_url: app,
      scope: app,
    });
    // An id that is unset, empty, no string, invalid or of another origin
    // is the start URL.
    for (const id of [undefined, '', 7, 'https://other.example/', 'http://[x'])
      assert.equal(read({ id }).id, app, String(id));
    // A scope that is unset, empty, no string, invalid or does not contain
    // the start URL is the start URL's directory.
    for (const scope of [undefined, '', 1, 'http://[x', '/other/'])
      assert.equal(read({ scope, start_url: 'start.html?a' }).scope, app, String(scope));
    // Without a usable start URL, the addresses depend on the linking page.
    for (const start_url of [undefined, '', 'https://other.example/'])
      assert.deepEqual(read({ id: 'konsum/', start_url }), { start_url });
  });

  it('keeps client.json within the read limit as it is written', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const named = (name) => {
      writeFileSync(
        join(root, 'apps', 'konsum', 'app.json'),
        JSON.stringify({ lang: 'de', name, description: 'Was fehlt.' }),
      );
      regenerate(root);
    };
    named('E');
    buildSite(root, { build });
    const written = Buffer.byteLength(read('konsum/client.json'));
    // A name that fills the limit exactly, as written with its indentation.
    const name = 'E'.repeat(1 + CLIENT_LIMIT - written);
    named(name);
    buildSite(root, { build });
    assert.equal(Buffer.byteLength(read('konsum/client.json')), CLIENT_LIMIT);
    // The compact form of one byte more would still fit.
    named(`${name}E`);
    assert.ok(
      Buffer.byteLength(JSON.stringify(JSON.parse(read('konsum/client.json')))) + 1 <=
        CLIENT_LIMIT,
    );
    assert.throws(
      () => buildSite(root, { build }),
      /apps\/konsum: client\.json is larger than 5000 bytes; shorten the app's names/,
    );
  });

  it('refuses texts a reader would miss', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const file = join(root, 'apps.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    manifest.apps[0].language = 'auto';
    writeFileSync(file, JSON.stringify(manifest));
    writeFileSync(
      join(root, 'apps', 'konsum', 'app.json'),
      JSON.stringify({ lang: 'de', name: 'Einkauf', description: 'Was fehlt.' }),
    );
    regenerate(root);
    assert.throws(
      () => buildSite(root, { build }),
      /description_localized\.en is missing[\s\S]*pnpm run check/,
    );
    assert.equal(builds.length, 0);
  });

  it('serves each route from a file at its path, without rewrites', () => {
    const file = join(root, 'apps.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    manifest.apps[0].routes = ['open', 'bought', 'tasks/add'];
    for (const app of manifest.apps) delete app.resources;
    writeFileSync(file, JSON.stringify(manifest));
    regenerate(root);
    configureSite(root, { production: 'https://apps.example.org' });
    buildSite(root, { build });
    for (const route of ['open', 'bought', 'tasks/add'])
      assert.equal(read(`konsum/${route}.html`), read('konsum/index.html'));
    assert.equal(exists('notes/open.html'), false);
    // Literal routes need no rewrite.
    assert.equal(exists('_redirects'), false);
    // A file of the app at a route's path would answer instead of the page.
    mkdirSync(join(root, 'apps', 'konsum', 'public', 'bought'));
    assert.throws(
      () => buildSite(root, { build }),
      /route bought collides with bought/,
    );
  });

  it("rewrites only declared resource patterns to each app's canonical directory", () => {
    const file = join(root, 'apps.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    manifest.apps[0].routes = ['tasks/add'];
    manifest.apps[0].resources = ['tasks/:id', 'tasks/:id/postpone'];
    manifest.apps[1].resources = ['pages/:page'];
    writeFileSync(file, JSON.stringify(manifest));
    regenerate(root);
    configureSite(root, { production: 'https://apps.example.org' });
    const { rewrites } = buildSite(root, { build });
    const lines = [
      '/konsum/tasks/:id /konsum/ 200',
      '/konsum/tasks/:id/postpone /konsum/ 200',
      '/notes/pages/:page /notes/ 200',
    ];
    assert.deepEqual(rewrites, lines);
    assert.deepEqual(
      read('_redirects')
        .split('\n')
        .filter((line) => line && !line.startsWith('#')),
      lines,
    );
    // The literal route keeps its file even when a pattern also matches it.
    assert.equal(read('konsum/tasks/add.html'), read('konsum/index.html'));
    assert.equal(read('konsum/callback.html'), read('konsum/index.html'));
    assert.equal(JSON.parse(read('konsum/did.json')).id, 'did:web:apps.example.org:konsum');
    assert.match(read('404.html'), /Page not found/);
  });

  it('shows every app on the overview as its description has it', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    rmSync(join(root, 'apps', 'notes', 'public', 'icon-192.png'));
    regenerate(root);
    writeFileSync(join(root, 'apps', 'konsum', 'details.md'), '## Wofür\n\nFür alle.\n');
    buildSite(root, { build });
    const html = read('index.html');
    // The apps are shown in German and English, English first.
    assert.match(html, /<html lang="en" data-languages="en de">/);
    assert.match(html, /<a class="listing" href="\/apps\/konsum\/">/);
    assert.match(html, /<h2><span lang="de">Einkauf<\/span><\/h2>/);
    assert.match(html, /<img class="icon" src="\/konsum\/icon-192\.png" alt=""/);
    assert.match(html, /<a class="open" href="\/konsum\/" target="_blank" rel="noopener noreferrer">/);
    // Each app has its page, in the overview's languages.
    const konsum = read('apps/konsum/index.html');
    assert.match(konsum, /<html lang="en" data-languages="en de">/);
    assert.match(konsum, /<div class="text" lang="de"><h2>Wofür<\/h2>/);
    // Only a PWA can be installed.
    assert.match(konsum, /<details class="install">/);
    assert.doesNotMatch(read('apps/notes/index.html'), /class="install"/);
    // Without an icon, a letter stands in.
    assert.match(html, /<span class="icon letter" aria-hidden="true">N<\/span>/);
  });

  it("marks an untranslated name in its own language on the overview", () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const file = join(root, 'apps.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    manifest.apps[0].language = 'auto';
    writeFileSync(file, JSON.stringify(manifest));
    writeFileSync(
      join(root, 'apps', 'konsum', 'app.json'),
      JSON.stringify({
        lang: 'de',
        name: 'Einkauf',
        description: 'Was fehlt.',
        description_localized: { en: 'What is missing.' },
      }),
    );
    regenerate(root);
    buildSite(root, { build });
    // app.jsonld repeats the name for English, as readers need one there.
    assert.deepEqual(JSON.parse(read('konsum/app.jsonld')).name, { en: 'Einkauf', de: 'Einkauf' });
    // The overview keeps it German on the English page too.
    const html = read('index.html');
    assert.match(html, /<h2><span lang="de">Einkauf<\/span><\/h2>/);
    assert.doesNotMatch(html, /<span[^>]* lang="en">Einkauf</);
  });

  const SHOTS = [
    {
      src: 'shots/list.png',
      sizes: '400x800',
      type: 'image/png',
      form_factor: 'narrow',
      label: 'Die Einkaufsliste',
      label_localized: { en: 'The shopping list' },
    },
    {
      src: 'shots/wide.png',
      sizes: '1280x800',
      type: 'image/png',
      form_factor: 'wide',
      label: 'Liste und Vorrat',
    },
  ];
  const withScreenshots = (about = {}) => {
    configureSite(root, { production: 'https://apps.example.org' });
    const dir = join(root, 'apps', 'konsum');
    mkdirSync(join(dir, 'public', 'shots'), { recursive: true });
    writeFileSync(join(dir, 'public', 'shots', 'list.png'), png(400, 800));
    writeFileSync(join(dir, 'public', 'shots', 'wide.png'), png(1280, 800));
    writeFileSync(
      join(dir, 'app.json'),
      JSON.stringify({
        lang: 'de',
        name: 'Einkauf',
        description: 'Was fehlt.',
        screenshots: SHOTS,
        ...about,
      }),
    );
    regenerate(root);
  };

  it('describes screenshots in the manifest, app.jsonld and the site catalog', () => {
    withScreenshots();
    const vite = readFileSync(join(root, 'apps', 'konsum', 'vite.sempods.generated.ts'), 'utf8');
    // The manifest takes the app's path and one label, without translations.
    assert.match(
      vite,
      /screenshots: \[\n {6}\{"src":"\/konsum\/shots\/list\.png","sizes":"400x800","type":"image\/png","form_factor":"narrow","label":"Die Einkaufsliste"\},\n {6}\{"src":"\/konsum\/shots\/wide\.png"/,
    );
    assert.doesNotMatch(vite, /label_localized/);
    buildSite(root, { build });
    const iri = 'https://apps.example.org/konsum/';
    const screenshot = [
      {
        '@type': 'ImageObject',
        contentUrl: `${iri}shots/list.png`,
        encodingFormat: 'image/png',
        width: 400,
        height: 800,
        caption: { de: 'Die Einkaufsliste', en: 'The shopping list' },
      },
      {
        '@type': 'ImageObject',
        contentUrl: `${iri}shots/wide.png`,
        encodingFormat: 'image/png',
        width: 1280,
        height: 800,
        caption: { de: 'Liste und Vorrat' },
      },
    ];
    assert.deepEqual(JSON.parse(read('konsum/app.jsonld')).screenshot, screenshot);
    const card = JSON.parse(read('apps.jsonld')).itemListElement[0].item;
    assert.deepEqual(card.screenshot, screenshot);
    // The screenshots are published with the app.
    assert.ok(exists('konsum/shots/list.png'));
    const page = read('apps/konsum/index.html');
    assert.match(page, /<img lang="de" src="\/konsum\/shots\/wide\.png" alt="Liste und Vorrat" width="1280" height="800"/);
    assert.match(page, /<meta property="og:image" content="https:\/\/apps\.example\.org\/konsum\/shots\/wide\.png" \/>/);
    assert.match(page, /<meta property="og:image:width" content="1280" \/>/);
    assert.match(page, /<meta name="twitter:card" content="summary_large_image" \/>/);
  });

  it("gives each app a page to share outside the app's scope", () => {
    withScreenshots();
    buildSite(root, { build });
    const page = read('apps/konsum/index.html');
    const address = 'https://apps.example.org/apps/konsum/';
    assert.ok(page.includes(`<link rel="canonical" href="${address}" />`));
    assert.ok(page.includes(`<meta property="og:url" content="${address}" />`));
    assert.match(page, /data-url="https:\/\/apps\.example\.org\/apps\/konsum\/"/);
    assert.match(page, /<link rel="alternate" type="application\/ld\+json" href="\/konsum\/app\.jsonld" \/>/);
    assert.equal(page.match(/<h1\b/g).length, 1);
    // The app's identity and launch address stay its own path, and the page
    // lies outside every installed app's scope.
    const { scope } = manifestAddresses(
      JSON.parse(read('konsum/manifest.webmanifest')),
      'https://apps.example.org/konsum/manifest.webmanifest',
    );
    assert.equal(scope, 'https://apps.example.org/konsum/');
    for (const id of ['konsum', 'notes'])
      assert.ok(!`https://apps.example.org/apps/${id}/`.startsWith(scope));
    assert.match(page, /<a class="open primary" href="\/konsum\/" target="_blank"/);
    // Old /#<id> links on the overview go on to the page.
    const overview = read('index.html');
    assert.match(overview, /const ids = \["konsum","notes"\];/);
    assert.match(overview, /<li class="app-row" id="konsum">/);
  });

  it('keeps translations of a monolingual app for its listing', () => {
    withScreenshots({
      name_localized: { en: 'Shopping' },
      description_localized: { en: 'What is missing.' },
    });
    writeFileSync(join(root, 'apps', 'konsum', 'details.md'), '## Wofür\n\nFür alle.\n');
    writeFileSync(join(root, 'apps', 'konsum', 'details.en.md'), '## What for\n\nFor everyone.\n');
    buildSite(root, { build });
    const description = JSON.parse(read('konsum/app.jsonld'));
    // The app shows German only; its listing keeps the English texts.
    assert.deepEqual(description.inLanguage, ['de']);
    assert.deepEqual(description.name, { de: 'Einkauf', en: 'Shopping' });
    assert.deepEqual(description.description, { de: 'Was fehlt.', en: 'What is missing.' });
    assert.deepEqual(
      description.subjectOf.map((text) => text.inLanguage),
      ['de', 'en'],
    );
    // The page shows them in the site's languages, English first as the
    // other app's, and previews in English.
    const page = read('apps/konsum/index.html');
    assert.match(page, /<html lang="en" data-languages="en de">/);
    assert.match(page, /<title data-titles="[^"]*">Shopping · Apps<\/title>/);
    assert.match(page, /<div class="text" data-l="en" lang="en"><h2>What for<\/h2>[\s\S]*<div class="text" data-l="de" lang="de"><h2>Wofür<\/h2>/);
    assert.match(page, /<meta property="og:title" content="Shopping" \/>/);
    assert.match(page, /<meta property="og:locale" content="en_US" \/>/);
    assert.match(page, /<meta property="og:locale:alternate" content="de_DE" \/>/);
    // German is the only language the app itself is shown in.
    assert.match(page, /<dd><span lang="de">Deutsch<\/span><\/dd>/);
  });

  /** Sets each app's listing in apps.json; undefined leaves the field out. */
  const listing = (states, catalog) => {
    const file = join(root, 'apps.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    for (const app of manifest.apps) {
      delete app.listing;
      if (states[app.id] !== undefined) app.listing = states[app.id];
    }
    if (catalog) manifest.catalog = catalog;
    writeFileSync(file, JSON.stringify(manifest));
  };
  /** The JSON-LD a page embeds, as a reader parses it. */
  const embedded = (html) => {
    const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1);
    return JSON.parse(scripts[0][1]);
  };
  const json = (path) => JSON.parse(read(path));

  it('keeps a draft off the overview and the catalog, reachable by its page', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    listing({ konsum: 'draft' });
    buildSite(root, { build });
    // The catalog lists the published app alone, at the first position.
    const catalog = json('apps.jsonld');
    assert.equal(catalog.numberOfItems, 1);
    assert.deepEqual(
      catalog.itemListElement.map(({ position, item }) => [position, item['@id']]),
      [[1, 'https://apps.example.org/notes/']],
    );
    assert.equal('creativeWorkStatus' in catalog.itemListElement[0].item, false);
    const overview = read('index.html');
    assert.doesNotMatch(overview, /konsum|Einkauf/);
    // An old /#konsum link stays on the overview instead of finding the draft.
    assert.match(overview, /const ids = \["notes"\];/);
    assert.match(overview, /<li class="app-row" id="notes">/);
    assert.doesNotMatch(read('404.html'), /konsum/);
    // The draft's page is built for review, outside search engines.
    const page = read('apps/konsum/index.html');
    assert.match(page, /<meta name="robots" content="noindex" \/>/);
    assert.match(page, /<span class="chip draft" data-l="en" lang="en">Draft<\/span><span class="chip draft" data-l="de" lang="de">Entwurf<\/span>/);
    assert.equal(page.match(/<h1\b/g).length, 1);
    assert.doesNotMatch(read('apps/notes/index.html'), /noindex|class="chip draft"/);
    // Its description says it is a draft, and its identity stays.
    const description = json('konsum/app.jsonld');
    assert.equal(description.creativeWorkStatus, 'Draft');
    assert.equal(description.url, 'https://apps.example.org/konsum/');
    assert.equal(json('konsum/did.json').id, 'did:web:apps.example.org:konsum');
    assert.equal(embedded(page).mainEntity.creativeWorkStatus, 'Draft');
    assert.match(read('_headers'), /\n\/apps\/konsum\/\n {2}Link: <\/konsum\/app\.jsonld>/);
  });

  it('lists a draft-listed app with a translated label', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    listing({ konsum: 'draft-listed', notes: 'published' });
    buildSite(root, { build });
    const overview = read('index.html');
    assert.match(overview, /<li class="app-row" id="konsum">[\s\S]*?<span class="chip draft" data-l="en" lang="en">Draft<\/span><span class="chip draft" data-l="de" lang="de">Entwurf<\/span>[\s\S]*?<\/li>/);
    assert.equal(overview.match(/class="chip draft"/g).length, 2);
    assert.match(overview, /const ids = \["konsum","notes"\];/);
    const items = json('apps.jsonld').itemListElement.map(({ item }) => item);
    assert.deepEqual(items.map((item) => item.creativeWorkStatus), ['Draft', undefined]);
    assert.deepEqual(
      embedded(overview).mainEntity.itemListElement.map(({ item }) => item.creativeWorkStatus),
      ['Draft', undefined],
    );
    const page = read('apps/konsum/index.html');
    assert.match(page, /<meta name="robots" content="noindex" \/>/);
    assert.match(page, /<h1>[\s\S]*<span class="chip draft"/);
  });

  it('updates only the changed app when the shared directives stay the same', () => {
    const manifest = join(root, 'apps.json');
    const config = JSON.parse(readFileSync(manifest, 'utf8'));
    config.apps.find((app) => app.id === 'notes').pwa = true;
    writeFileSync(manifest, JSON.stringify(config));
    configureSite(root, { production: 'https://apps.example.org' });
    const snapshot = () => ['notes', 'konsum'].map((id) => ({
      worker: read(id + '/sw.js'), html: read(id + '/index.html'),
    }));
    buildSite(root, { build });
    const before = snapshot();
    const policy = scriptPolicyFromHeaders(read('_headers'));
    const edit = (dir, mode, out) => {
      build(dir, mode, out);
      if (dir.endsWith('notes')) writeFileSync(join(out, 'entry.js'), 'export default "edited"');
      return true;
    };
    buildSite(root, { build: edit });
    const changed = snapshot();
    assert.notEqual(scriptPolicyFromHeaders(read('_headers')), policy);
    assert.notEqual(changed[0].worker, before[0].worker);
    assert.deepEqual(changed[1], before[1]);
  });

  it('refreshes both shells on the first WebAssembly opt-in and the last withdrawal', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const file = join(root, 'apps.json');
    const config = JSON.parse(readFileSync(file, 'utf8'));
    const notes = config.apps.find((app) => app.id === 'notes');
    const konsum = config.apps.find((app) => app.id === 'konsum');
    notes.pwa = true;
    notes.listing = 'draft';
    const publish = () => {
      writeFileSync(file, JSON.stringify(config));
      regenerate(root);
      buildSite(root, { build });
      return {
        policy: scriptPolicyFromHeaders(read('_headers')),
        html: [read('notes/index.html'), read('konsum/index.html')],
        workers: [read('notes/sw.js'), read('konsum/sw.js')],
      };
    };
    const initial = publish();
    assert.doesNotMatch(initial.policy, /unsafe-eval/);
    notes.wasm = true;
    const enabled = publish();
    assert.equal(enabled.policy, initial.policy.replace("'strict-dynamic'", "'strict-dynamic' 'wasm-unsafe-eval'"));
    assert.deepEqual(enabled.html, initial.html);
    enabled.workers.forEach((worker, i) => assert.notEqual(worker, initial.workers[i]));
    // The test build has no local .wasm files. Another opt-in alone
    // changes neither the shared permission nor the cached assets.
    konsum.wasm = true;
    assert.deepEqual(publish(), enabled);
    notes.wasm = false;
    assert.deepEqual(publish(), enabled);
    delete konsum.wasm;
    assert.deepEqual(publish(), initial);
  });

  it('warns about a built WebAssembly file until the app decides on it', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const file = join(root, 'apps.json');
    const config = JSON.parse(readFileSync(file, 'utf8'));
    const notes = config.apps.find((app) => app.id === 'notes');
    const withModule = (dir, mode, out) => {
      build(dir, mode, out);
      if (dir.endsWith('notes')) {
        mkdirSync(join(out, 'assets'));
        writeFileSync(join(out, 'assets/search.wasm'), '');
      }
      return true;
    };
    const { warnings } = buildSite(root, { build: withModule });
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /^apps\/notes: the build contains assets\/search\.wasm, but apps\.json has no "wasm" field/);
    for (const wasm of [true, false]) {
      notes.wasm = wasm;
      writeFileSync(file, JSON.stringify(config));
      assert.deepEqual(buildSite(root, { build: withModule }).warnings, []);
    }
  });

  it('honours a non-PWA opt-in on production and both preview profiles', () => {
    const file = join(root, 'apps.json');
    const config = JSON.parse(readFileSync(file, 'utf8'));
    config.apps.find((app) => app.id === 'notes').wasm = true;
    writeFileSync(file, JSON.stringify(config));
    configureSite(root, { production: 'https://apps.example.org', preview: 'https://preview.example.org' });
    for (const options of [{}, { profile: 'preview' }, { previewOrigin: 'https://pr-8.apps.pages.dev' }]) {
      buildSite(root, { build, ...options });
      const policy = scriptPolicyFromHeaders(read('_headers'));
      assert.match(policy, /script-src 'strict-dynamic' 'wasm-unsafe-eval'/);
      assert.doesNotMatch(policy, /'unsafe-eval'|blob:/);
      assert.ok(!exists('notes/sw.js'));
    }
  });

  it('changes only the listing when an app moves between states', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const snapshot = () => ({
      client: read('konsum/client.json'),
      did: read('konsum/did.json'),
      start: read('konsum/index.html'),
      callback: read('konsum/callback.html'),
      manifest: read('konsum/manifest.webmanifest'),
      // The old-link script changes the global CSP, but no app's worker.
      files: json('konsum/build.json').files.filter(({ path }) => !path.endsWith('/app.jsonld')),
    });
    buildSite(root, { build });
    const published = snapshot();
    const worker = read('konsum/sw.js');
    const policy = scriptPolicyFromHeaders(read('_headers'));
    const publishedDescription = json('konsum/app.jsonld');
    for (const state of ['draft', 'draft-listed', 'published', undefined]) {
      listing({ konsum: state });
      buildSite(root, { build });
      assert.deepEqual(snapshot(), published, state);
      assert.equal(read('konsum/sw.js'), worker, state);
      assert.equal(scriptPolicyFromHeaders(read('_headers')) !== policy, state === 'draft');
      const draft = state?.startsWith('draft') ?? false;
      const { creativeWorkStatus, ...description } = json('konsum/app.jsonld');
      assert.deepEqual(description, publishedDescription, state);
      assert.equal(creativeWorkStatus, draft ? 'Draft' : undefined, state);
      assert.equal(read('index.html').includes('id="konsum"'), state !== 'draft', state);
      assert.equal(
        json('apps.jsonld').itemListElement.some(({ item }) => item['@id'].endsWith('/konsum/')),
        state !== 'draft',
        state,
      );
      assert.equal(read('apps/konsum/index.html').includes('noindex'), draft, state);
    }
  });

  it("shows an unlisted draft's page as it will look once listed", () => {
    configureSite(root, { production: 'https://apps.example.org' });
    writeFileSync(
      join(root, 'apps', 'konsum', 'app.json'),
      JSON.stringify({
        lang: 'de',
        name: 'Einkauf',
        name_localized: { en: 'Shopping' },
        description: 'Was fehlt.',
        description_localized: { en: 'What is missing.' },
      }),
    );
    regenerate(root);
    const page = (state, catalog) => {
      listing({ konsum: state }, catalog);
      buildSite(root, { build });
      return read('apps/konsum/index.html').replace(/<meta name="robots"[^>]*>|\n {4}<script type="application\/ld\+json">.*<\/script>/g, '');
    };
    // Without a catalog, the apps' languages; with one, the catalog's.
    for (const catalog of [undefined, { lang: 'en', name: 'Catalog' }]) {
      const draft = page('draft', catalog);
      assert.equal(draft, page('draft-listed', catalog));
      assert.match(
        draft,
        catalog ? /<html lang="en" data-languages="en">/ : /<html lang="en" data-languages="en de">/,
      );
    }
    // The catalog's language shows the translation; the German texts stay in
    // the page's JSON-LD and app.jsonld.
    const html = read('apps/konsum/index.html');
    assert.match(html, /<h1><span lang="en">Shopping<\/span><\/h1>/);
    assert.equal(embedded(html).mainEntity.name.de, 'Einkauf');
  });

  it('refuses an unknown listing in plain words', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    listing({ konsum: 'hidden' });
    assert.throws(
      () => buildSite(root, { build }),
      /konsum: listing "hidden" is not known; use "published" to show the app, "draft" to keep it off the overview/,
    );
    assert.equal(builds.length, 0);
  });

  it('publishes an empty catalog when every app is an unlisted draft', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    listing({ konsum: 'draft', notes: 'draft' });
    buildSite(root, { build });
    const overview = read('index.html');
    assert.match(overview, /<div class="empty">/);
    assert.doesNotMatch(overview, /class="app-list"|const ids|<footer>/);
    const catalog = json('apps.jsonld');
    assert.equal(catalog.numberOfItems, 0);
    assert.deepEqual(catalog.itemListElement, []);
    // A preview without a catalog names the default title and no description.
    assert.ok(overview.includes('<meta property="og:title" content="Apps" />'));
    assert.ok(overview.includes('<meta property="og:locale:alternate" content="de_DE" />'));
    assert.doesNotMatch(overview, /og:description|name="description"/);
    const data = embedded(overview);
    assert.equal(data['@type'], 'CollectionPage');
    assert.equal(data.mainEntity.numberOfItems, 0);
    assert.deepEqual(data.mainEntity.itemListElement, []);
    for (const id of ['konsum', 'notes']) assert.ok(exists(`apps/${id}/index.html`));
    // Each draft's page offers the languages it would have once listed.
    assert.match(read('apps/konsum/index.html'), /<html lang="de" data-languages="de">/);
  });

  it('embeds the published descriptions in the overview and the app pages', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    listing({}, {
      lang: 'de',
      name: 'Danilos Apps',
      name_localized: { en: "Danilo's apps" },
      description: 'Kleine Apps.',
      description_localized: { en: 'Small apps.' },
      publisher: 'https://pod.example.org/profile/card#me',
    });
    writeFileSync(
      join(root, 'apps', 'konsum', 'app.json'),
      JSON.stringify({
        lang: 'de',
        name: 'Einkauf',
        description: 'Was fehlt.',
        description_localized: { en: 'What is missing.' },
      }),
    );
    regenerate(root);
    buildSite(root, { build });
    const overview = read('index.html');
    assert.equal(overview.match(/<h1\b/g).length, 1);
    assert.ok(overview.includes('<link rel="canonical" href="https://apps.example.org/" />'));
    // The description in the catalog's first language, and a link preview
    // with the catalog's name and description, without an image.
    assert.ok(overview.includes('<meta name="description" content="Kleine Apps." />'));
    for (const tag of [
      '<meta property="og:type" content="website" />',
      '<meta property="og:url" content="https://apps.example.org/" />',
      '<meta property="og:title" content="Danilos Apps" />',
      '<meta property="og:description" content="Kleine Apps." />',
      '<meta property="og:site_name" content="Danilos Apps" />',
      '<meta property="og:locale" content="de_DE" />',
      '<meta property="og:locale:alternate" content="en_US" />',
      '<meta name="twitter:card" content="summary" />',
    ])
      assert.ok(overview.includes(tag), tag);
    assert.doesNotMatch(overview, /og:image/);
    const catalog = json('apps.jsonld');
    const { '@context': context, ...list } = catalog;
    const data = embedded(overview);
    assert.deepEqual(data['@context'], context);
    assert.equal(data['@type'], 'CollectionPage');
    assert.equal(data.url, 'https://apps.example.org/');
    assert.deepEqual(data.name, { de: 'Danilos Apps', en: "Danilo's apps" });
    assert.deepEqual(data.description, { de: 'Kleine Apps.', en: 'Small apps.' });
    // The same list as /apps.jsonld, with the same items and positions.
    assert.deepEqual(data.mainEntity, list);
    assert.deepEqual(data.mainEntity.itemListElement[0].item.description, {
      de: 'Was fehlt.',
      en: 'What is missing.',
    });
    // An app's page: a WebPage at its address about the app.
    const description = json('konsum/app.jsonld');
    const page = embedded(read('apps/konsum/index.html'));
    assert.equal(page['@id'], 'https://apps.example.org/apps/konsum/');
    assert.equal(page['@type'], 'WebPage');
    assert.equal(page.url, page['@id']);
    assert.equal(page.mainEntity['@id'], description['@id']);
    assert.equal(page.mainEntity['@type'], 'WebApplication');
    assert.deepEqual(page.mainEntity.name, description.name);
    assert.deepEqual(page.mainEntity.description, description.description);
    assert.equal(page.mainEntity.url, 'https://apps.example.org/konsum/');
    assert.equal('mainEntityOfPage' in page.mainEntity, false);
    assert.equal('subjectOf' in page.mainEntity, false);
  });

  it('keeps markup delimiters in catalog and app texts inert', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const evil = '</script><script>alert(1)</script> <b> & -->';
    listing(
      { konsum: 'draft-listed' },
      { lang: 'de', name: `Apps ${evil}`, description: `Kurz ${evil}` },
    );
    writeFileSync(
      join(root, 'apps', 'konsum', 'app.json'),
      JSON.stringify({ lang: 'de', name: `Einkauf ${evil}`, description: `Was ${evil}` }),
    );
    regenerate(root);
    buildSite(root, { build });
    for (const path of ['index.html', 'apps/konsum/index.html']) {
      const html = read(path);
      assert.doesNotMatch(html, /<script>alert|<b>/, path);
      // The page's own scripts end where they should, and the data reads back.
      const data = embedded(html);
      const text = JSON.stringify(data);
      assert.ok(text.includes(evil), path);
    }
    assert.equal(embedded(read('index.html')).name.de, `Apps ${evil}`);
    assert.equal(embedded(read('apps/konsum/index.html')).mainEntity.name.de, `Einkauf ${evil}`);
    const escaped = '&#60;/script&#62;&#60;script&#62;alert(1)&#60;/script&#62; &#60;b&#62; &#38; --&#62;';
    assert.ok(read('index.html').includes(`<meta name="description" content="Kurz ${escaped}" />`));
    assert.ok(read('index.html').includes(`<meta property="og:title" content="Apps ${escaped}" />`));
  });

  it('refuses screenshots that do not match their files', () => {
    withScreenshots();
    writeFileSync(join(root, 'apps', 'konsum', 'public', 'shots', 'wide.png'), png(1200, 800));
    assert.throws(
      () => buildSite(root, { build }),
      /apps\/konsum\/public\/shots\/wide\.png is 1200x800 pixels, but app\.json says 1280x800[\s\S]*pnpm run check/,
    );
    assert.equal(builds.length, 0);
  });

  it('refuses a screenshot below a path it reserves', () => {
    withScreenshots();
    const dir = join(root, 'apps', 'konsum');
    mkdirSync(join(dir, 'public', 'callback'), { recursive: true });
    writeFileSync(join(dir, 'public', 'callback', 'sign-in.png'), png(1280, 800));
    const app = JSON.parse(readFileSync(join(dir, 'app.json'), 'utf8'));
    app.screenshots[1].src = 'callback/sign-in.png';
    writeFileSync(join(dir, 'app.json'), JSON.stringify(app));
    regenerate(root);
    assert.throws(
      () => buildSite(root, { build }),
      /apps\/konsum\/public\/callback\/sign-in\.png is a screenshot in app\.json, but build-site does not publish it/,
    );
  });

  it('replaces a did.json the app ships with the site identity', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    writeFileSync(join(root, 'apps', 'konsum', 'public', 'did.json'), '{');
    const { warnings } = buildSite(root, { build });
    assert.deepEqual(warnings, [
      'apps/konsum/public/did.json is not published: build-site reserves this path.',
    ]);
    assert.equal(
      JSON.parse(read('konsum/did.json')).id,
      'did:web:apps.example.org:konsum',
    );
  });

  it('refuses generated configuration behind apps.json', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    const file = join(root, 'apps.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    manifest.site.production = 'https://moved.example.org';
    writeFileSync(file, JSON.stringify(manifest));
    assert.throws(
      () => buildSite(root, { build }),
      /apps\/konsum\/src\/sempods\.generated\.ts does not match apps\.json, apps\/konsum\/app\.json or the app's theme; run pnpm run regenerate/,
    );
    assert.equal(builds.length, 0);
  });

  it('needs the SDK licence', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    rmSync(join(root, 'node_modules', '@sempods', 'client-sdk', 'LICENSE'));
    assert.throws(
      () => buildSite(root, { build }),
      /@sempods\/client-sdk with its LICENSE is not installed/,
    );
  });

  it('leaves out host files an app ships, which hosts ignore there', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    writeFileSync(
      join(root, 'apps', 'konsum', 'public', '_redirects'),
      '/* /index.html 200\n',
    );
    writeFileSync(join(root, 'apps', 'konsum', 'public', '404.html'), 'own');
    writeFileSync(join(root, 'apps', 'konsum', 'public', 'callback'), 'own');
    // Even a directory there gives way to the callback shell.
    mkdirSync(join(root, 'apps', 'konsum', 'public', 'callback.html'));
    writeFileSync(
      join(root, 'apps', 'konsum', 'public', 'callback.html', 'x'),
      'own',
    );
    const { warnings } = buildSite(root, { build });
    assert.deepEqual(warnings, [
      'apps/konsum/public/_redirects is not published: build-site reserves this path.',
      'apps/konsum/public/404.html is not published: build-site reserves this path.',
      'apps/konsum/public/callback is not published: build-site reserves this path.',
      'apps/konsum/public/callback.html is not published: build-site reserves this path.',
    ]);
    assert.equal(read('konsum/callback.html'), read('konsum/index.html'));
    // Cloudflare Pages would otherwise serve the nested 404.html.
    assert.equal(exists('konsum/404.html'), false);
    assert.equal(exists('konsum/_redirects'), false);
  });

  describe('with a preview origin of its own', () => {
    const PR = 'https://pr-12.apps.pages.dev';
    // The files of the repository a build must not change.
    const tracked = () =>
      Object.fromEntries(
        [
          'apps.json',
          ...['konsum', 'notes'].flatMap((id) =>
            ['src/sempods.generated.ts', 'vite.sempods.generated.ts'].map(
              (file) => `apps/${id}/${file}`,
            ),
          ),
        ].map((file) => [file, readFileSync(join(root, file), 'utf8')]),
      );
    // Keeps the build values each app build got.
    let values;
    const previewBuild = (appDir, mode, outDir, buildValues) => {
      values.push(buildValues);
      return build(appDir, mode, outDir);
    };
    beforeEach(() => {
      values = [];
    });

    it('signs in and describes the apps at that origin, without recording it', () => {
      configureSite(root, {
        production: 'https://apps.example.org',
        preview: 'https://preview.apps.pages.dev',
      });
      const before = tracked();
      const { origin, site } = buildSite(root, { previewOrigin: PR, build: previewBuild });
      assert.equal(origin, PR);
      // apps.json keeps its addresses, and so does every generated file.
      assert.equal(site.preview, 'https://preview.apps.pages.dev');
      assert.deepEqual(tracked(), before);
      // The preview origin's mode, which reads the identity from the build
      // values of each app.
      assert.deepEqual(
        builds.map(([id, mode]) => [id, mode]),
        [
          ['konsum', 'sempods-preview-origin'],
          ['notes', 'sempods-preview-origin'],
        ],
      );
      assert.deepEqual(values, [
        {
          VITE_SEMPODS_CLIENT_ID: 'did:web:pr-12.apps.pages.dev:konsum',
          VITE_SEMPODS_REDIRECT_URI: `${PR}/konsum/callback`,
        },
        {
          VITE_SEMPODS_CLIENT_ID: 'did:web:pr-12.apps.pages.dev:notes',
          VITE_SEMPODS_REDIRECT_URI: `${PR}/notes/callback`,
        },
      ]);
      // The identity documents and the callback.
      assert.deepEqual(JSON.parse(read('konsum/did.json')), {
        '@context': 'https://www.w3.org/ns/did/v1',
        id: 'did:web:pr-12.apps.pages.dev:konsum',
      });
      const client = JSON.parse(read('konsum/client.json'));
      assert.equal(client.client_id, `${PR}/konsum/client.json`);
      assert.equal(client.client_uri, `${PR}/konsum/`);
      assert.deepEqual(client.redirect_uris, [`${PR}/konsum/callback`]);
      assert.equal(read('konsum/callback.html'), read('konsum/index.html'));
      // The catalog names the apps at that origin.
      const description = JSON.parse(read('konsum/app.jsonld'));
      assert.equal(description['@id'], `${PR}/konsum/`);
      assert.ok(description.identifier.includes('did:web:pr-12.apps.pages.dev:konsum'));
      assert.equal(description.mainEntityOfPage['@id'], `${PR}/apps/konsum/`);
      const catalog = JSON.parse(read('apps.jsonld'));
      assert.equal(catalog['@id'], `${PR}/`);
      assert.deepEqual(
        catalog.itemListElement.map((item) => item.item['@id']),
        [`${PR}/konsum/`, `${PR}/notes/`],
      );
      const page = read('apps/konsum/index.html');
      assert.ok(page.includes(`<link rel="canonical" href="${PR}/apps/konsum/" />`));
      assert.ok(page.includes(`<meta property="og:url" content="${PR}/apps/konsum/" />`));
      assert.ok(read('index.html').includes(`<link rel="canonical" href="${PR}/" />`));
      assert.doesNotMatch(
        [read('index.html'), page, read('konsum/app.jsonld'), read('apps.jsonld')].join(),
        /preview\.apps\.pages\.dev|apps\.example\.org/,
      );
      // The Link headers name documents by path, the same on every origin;
      // search engines keep out of a preview.
      const headers = read('_headers');
      assert.ok(
        headers.includes(
          '/apps/konsum/\n  Link: </konsum/app.jsonld>; rel="alternate"; type="application/ld+json"',
        ),
      );
      assert.ok(
        headers.includes(
          `/*\n  X-Frame-Options: DENY\n  Content-Security-Policy: ${scriptPolicyFromHeaders(headers)}\n  X-Robots-Tag: noindex\n`,
        ),
      );
    });

    it('needs no recorded preview or site', () => {
      // Without configure-site: the generated runtime has only the local
      // profile, so the preview's comes from the build values alone.
      const before = tracked();
      buildSite(root, { previewOrigin: PR, build: previewBuild });
      assert.deepEqual(tracked(), before);
      assert.equal(values[1].VITE_SEMPODS_CLIENT_ID, 'did:web:pr-12.apps.pages.dev:notes');
      assert.equal(JSON.parse(read('apps.jsonld'))['@id'], `${PR}/`);
    });

    it('passes build values to no other build', () => {
      configureSite(root, {
        production: 'https://apps.example.org',
        preview: 'https://preview.apps.pages.dev',
      });
      buildSite(root, { profile: 'preview', build: previewBuild });
      buildSite(root, { build: previewBuild });
      assert.deepEqual(values, [undefined, undefined, undefined, undefined]);
      assert.deepEqual(
        builds.map(([, mode]) => mode),
        ['sempods-preview', 'sempods-preview', 'sempods-production', 'sempods-production'],
      );
    });

    it('refuses an origin it cannot sign in on and the production profile', () => {
      configureSite(root, { production: 'https://apps.example.org' });
      const before = tracked();
      const refused = [
        ['http://pr-12.apps.pages.dev', /must be an HTTPS origin/],
        [`${PR}/`, /must be an HTTPS origin without a path/],
        [`${PR}/pr`, /must be an HTTPS origin without a path/],
        [`${PR}:8443`, /without a path or port/],
        ['https://PR-12.apps.pages.dev', /must be an HTTPS origin/],
        ['', /must be an HTTPS origin/],
        ['https://localhost', /not a published address the SDK accepts/],
        ['https://127.0.0.1', /not a published address the SDK accepts/],
        ['https://apps.example.org', /is the published site; build it with --profile production/],
      ];
      for (const [previewOrigin, message] of refused)
        assert.throws(
          () => buildSite(root, { previewOrigin, build: previewBuild }),
          message,
          previewOrigin,
        );
      assert.throws(
        () => buildSite(root, { previewOrigin: PR, profile: 'production', build: previewBuild }),
        /--preview-origin builds the preview profile, not production/,
      );
      assert.equal(builds.length, 0);
      assert.deepEqual(tracked(), before);
    });

    it('reads the variables on the command line; only an empty origin counts as unset', () => {
      configureSite(root, {
        production: 'https://apps.example.org',
        preview: 'https://preview.apps.pages.dev',
      });
      const before = tracked();
      const cli = (args, env = {}) => {
        const variables = { ...process.env, ...env };
        for (const name of ['SEMPODS_SITE_PROFILE', 'SEMPODS_PREVIEW_ORIGIN'])
          if (!(name in env)) delete variables[name];
        const result = spawnSync(
          process.execPath,
          [fileURLToPath(new URL('../scripts/build-site.mjs', import.meta.url)), ...args],
          { cwd: root, env: variables, encoding: 'utf8' },
        );
        assert.equal(result.status, 1, result.stdout);
        return result.stderr;
      };
      // An empty profile never falls back to production.
      const unknown = /^build-site: The profile is one of production, preview\.$/m;
      assert.match(cli(['--profile', ''], { SEMPODS_SITE_PROFILE: 'preview' }), unknown);
      assert.match(cli([], { SEMPODS_SITE_PROFILE: '' }), unknown);
      // An empty origin is unset: the profile alone decides.
      assert.match(cli([], { SEMPODS_SITE_PROFILE: 'staging', SEMPODS_PREVIEW_ORIGIN: '' }), unknown);
      // The origin from the environment, refused with production either way.
      const production = /--preview-origin builds the preview profile, not production/;
      assert.match(cli(['--profile', 'production'], { SEMPODS_PREVIEW_ORIGIN: PR }), production);
      assert.match(
        cli([], { SEMPODS_SITE_PROFILE: 'production', SEMPODS_PREVIEW_ORIGIN: PR }),
        production,
      );
      assert.match(cli(['--preview-origin', 'http://pr-12.apps.pages.dev']), /must be an HTTPS origin/);
      assert.equal(existsSync(join(root, 'site-dist')), false);
      assert.deepEqual(tracked(), before);
    });

    it('marks only preview builds noindex', () => {
      configureSite(root, {
        production: 'https://apps.example.org',
        preview: 'https://preview.apps.pages.dev',
      });
      buildSite(root, { build });
      assert.doesNotMatch(read('_headers'), /X-Robots-Tag/);
      buildSite(root, { profile: 'preview', build });
      assert.match(read('_headers'), /^\/\*\n(?: {2}.*\n)*? {2}X-Robots-Tag: noindex\n/m);
    });
  });

  it('stops when an app build fails or writes nowhere', () => {
    configureSite(root, { production: 'https://apps.example.org' });
    assert.throws(
      () => buildSite(root, { build: () => false }),
      /apps\/konsum: the build failed/,
    );
    assert.throws(
      () => buildSite(root, { build: () => true }),
      /must end with vite build/,
    );
  });
});
