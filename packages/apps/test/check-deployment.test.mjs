import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { frameHeaders } from '../instructions/examples/frame-headers.mjs';
import { publicPage } from '../instructions/examples/public-page.ts';
import { deploymentFixture } from '../maintainer/lib/deployment-fixture.mjs';
import { buildSite } from '../scripts/build-site.mjs';
import { checkDeployment } from '../scripts/check-deployment.mjs';
import { configureSite } from '../scripts/configure-site.mjs';
import { readJson, writeJson } from '../scripts/lib/json.mjs';
import { MODULES, SHELL_REVISION } from '../scripts/lib/script-policy.mjs';
import { createApp } from '../scripts/new-app.mjs';
import { regenerate } from '../scripts/regenerate.mjs';
import { tempRepository } from './fixture.mjs';

const production = 'https://apps.example.org';
const preview = 'https://preview.example.org';

// Keep the builder's routing, identities, headers and catalog. Only the
// app bundler is a fixture. The packed self-test uses Vite.
function build(dir, mode, out) {
  const id = basename(dir);
  const scope = `/${id}/`;
  cpSync(join(dir, 'public'), out, { recursive: true });
  mkdirSync(join(out, 'assets'), { recursive: true });
  writeJson(join(out, MODULES), { 'index.html': { file: 'assets/app.js', isEntry: true } });
  writeFileSync(join(out, 'assets/app.js'), `console.log('${mode}')`);
  const module = `<script type="module" src="${scope}assets/app.js"></script>`;
  writeFileSync(join(out, 'index.html'), `<!doctype html><html><head>
    <link rel="alternate" type="application/ld+json" href="${scope}app.jsonld">
    ${id === 'draft' ? '' : module}
    </head><body><div id="root"></div>${id === 'draft' ? module : ''}</body></html>`);
  if (id === 'notes') {
    writeJson(join(out, 'manifest.webmanifest'), { id: scope, start_url: scope, scope });
    writeFileSync(join(out, 'sw.js'), `const revision = "${SHELL_REVISION}";`);
  }
  return true;
}

describe('check-deployment', () => {
  let root, site, fixture;
  beforeEach(() => {
    root = tempRepository('sempods-deployment-');
    site = join(root, 'site-dist');
    configureSite(root, { production, preview });
  });
  afterEach(() => {
    fixture?.close();
    rmSync(root, { recursive: true, force: true });
  });

  function apps({ wasm } = {}) {
    for (const name of ['app-sdk', 'client-sdk', 'app-ui']) {
      const dir = join(root, 'node_modules', '@sempods', name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'LICENSE'), 'license');
    }
    createApp(root, { id: 'notes', title: 'Notes' });
    createApp(root, { id: 'draft', title: 'Draft', pwa: false });
    const manifest = readJson(join(root, 'apps.json'));
    Object.assign(manifest.apps.find((app) => app.id === 'notes'), {
      routes: ['open', 'notes/new'], resources: ['notes/:id', 'notes/:id/edit'],
    });
    Object.assign(manifest.apps.find((app) => app.id === 'draft'), { listing: 'draft', wasm });
    writeJson(join(root, 'apps.json'), manifest);
    regenerate(root);
  }

  async function check(options = {}, change, { skipBuild = false, remote = site, serve } = {}) {
    if (!skipBuild) buildSite(root, { build, ...options });
    fixture = await deploymentFixture(remote, change);
    const origins = new Set();
    const result = await checkDeployment(root, {
      ...options,
      request(url, init) {
        origins.add(url.origin);
        const next = () => fetch(fixture.address + url.pathname + url.search, init);
        return serve ? serve(url, next) : next();
      },
    });
    const origin = options.previewOrigin ?? (options.profile === 'preview' ? preview : production);
    assert.deepEqual([...origins], [origin]);
    assert.doesNotMatch(result.report, /[?]|secret|code=x|context=x|state=y/);
    return result;
  }

  it('checks an empty site and leaves real browser outcomes open', async () => {
    const { ok, report } = await check({}, (_path, { headers }) => {
      const key = 'content-security-policy';
      headers[key] = headers[key].split(';').reverse().join('; ');
    });
    assert.ok(ok, report);
    assert.match(report, /PASS \/apps.jsonld/);
    assert.match(report, /PASS Returned markup/);
    assert.match(report, /PASS Response policy/);
    assert.match(report, /UNVERIFIED Browser.*Pod.*installed/);
    assert.equal(fixture.requests.length, 3);
  });

  it('reads only the preview, including drafts, callbacks, each route and each pattern', async () => {
    apps();
    const { ok, report } = await check({ previewOrigin: 'https://pr-12.example.org' });
    assert.ok(ok, report);
    assert.match(report, /pr-12.example.org \(preview\)/);
    const urls = fixture.requests.map((req) => req.url);
    for (const req of fixture.requests) {
      assert.equal(req.method, 'GET');
      assert.equal(req.headers.authorization, undefined);
      assert.equal(req.headers.cookie, undefined);
    }
    for (const path of ['/apps/draft/', '/draft/', '/notes/callback?code=x&state=y',
      '/notes/open', '/notes/notes/new', '/notes/sw.js', '/notes/manifest.webmanifest'])
      assert.ok(urls.includes(path), path);
    assert.ok(urls.some((url) => /^\/notes\/notes\/[\w-]+\?context=x$/.test(url)));
    assert.ok(urls.some((url) => /^\/notes\/notes\/[\w-]+\/edit\?context=x$/.test(url)));
    assert.ok(!urls.includes('/draft/sw.js'));
    assert.ok(!urls.includes('/draft/manifest.webmanifest'));
  });

  function publicReader(context = 'main') {
    const file = join(root, 'apps/notes/app.json');
    const pod = 'https://pods.example/notes';
    const self = { pod, context: pod + '/_system/contexts/' + context, profile: 'self' };
    writeJson(file, { ...readJson(file), webMcp: { publicSources: [self] } });
    regenerate(root);
    return self;
  }

  it('checks a public reading projection against the current contract and its headers', async () => {
    apps();
    const self = publicReader('events/grüße');
    const { pod } = self;
    const { ok, report } = await check({}, (path, result) => {
      if (path === '/notes/data/reading.json') {
        delete result.headers['access-control-allow-origin'];
        result.headers['content-type'] = 'text/html';
        result.body = '{}';
      }
    });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/notes\/data\/reading.json .*Content-Type.*CORS.*metadata/);
    assert.doesNotMatch(report, /draft\/data\/reading.json/);
    const description = readJson(join(site, 'notes/app.jsonld'));
    const [source] = description['reading:publicSource'];
    assert.equal(source['reading:pod']['@id'], pod);
    assert.equal(source['reading:context']['@id'], self.context);
    assert.equal(source['dct:conformsTo']['@id'], description['dct:conformsTo']['@id']);
    assert.equal(source['reading:profileDocument']['@id'], production + '/notes/data/reading.json');
    assert.equal(source['reading:guidance']['@id'], production + '/notes/data/guidance.md');
    assert.equal(source['reading:mcpEndpoint']['@id'], pod + '/_system/mcp');
    assert.equal(readJson(join(site, 'draft/app.jsonld'))['reading:publicSource'], undefined);
  });

  it('catches a lost record path, a callback redirect, a soft 404 and the wrong app', async () => {
    apps();
    const { ok, report } = await check({}, (path, result) => {
      if (path.endsWith('/edit') || path === '/notes/callback') {
        result.status = 302;
        result.headers.location = '/notes/?secret';
      }
      if (path === '/notes/open')
        result.body = readFileSync(join(site, 'draft/index.html'));
      if (path.endsWith('__sempods-missing__')) {
        result.status = 200;
        result.body = readFileSync(join(site, 'index.html'));
      }
    });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/notes\/notes\/[^/]+\/edit .*Redirect/);
    assert.match(report, /FAIL \/notes\/callback .*Redirect/);
    assert.match(report, /FAIL \/notes\/open .*Wrong page/);
    assert.match(report, /FAIL .*instead of 404/);
    assert.ok(!fixture.requests.some((req) => req.url.includes('secret')));
  });

  it('checks the public-page shell on a synthetic 404 and leaves a known resource to try', async () => {
    apps();
    const { ok, report } = await check({}, undefined, {
      serve: (url, next) => url.searchParams.has('context')
        ? publicPage(new Request(url), next, {
            origins: { production, preview },
            lookup: async () => ({ kind: 'missing' }),
          })
        : next(),
    });
    assert.ok(ok, report);
    assert.match(report, /UNVERIFIED \/notes\/notes\/[\w-]+ .*HTTP 404.*known public resource/);
    assert.match(report, /UNVERIFIED \/notes\/notes\/[\w-]+\/edit .*HTTP 404/);
    assert.match(report, /PASS Returned markup/);
    assert.match(report, /PASS Response policy/);
    assert.match(report, /PASS \/notes\/callback .*HTTP 200/);
  });

  it('rejects a lost rewrite, a changed 404 shell and a callback returning the app with 404', async () => {
    apps();
    const { ok, report } = await check({}, (path, result) => {
      if (path === '/notes/callback') result.status = 404;
      if (!path.startsWith('/notes/notes/') || path.endsWith('/new')) return;
      result.status = 404;
      if (path.endsWith('/edit')) {
        result.body += '<script>secret()</script>';
        delete result.headers['content-security-policy'];
      } else {
        result.body = readFileSync(join(site, '404.html'));
      }
    });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/notes\/notes\/[\w-]+ .*Wrong page/);
    assert.match(report, /FAIL \/notes\/notes\/[\w-]+\/edit .*Framing.*Returned markup/);
    assert.match(report, /FAIL \/notes\/callback .*HTTP 404/);
    assert.match(report, /FAIL Returned markup/);
    assert.match(report, /FAIL Response policy/);
  });

  it('requires the deployed manifest type even if the host serves unknown files as binary', async () => {
    apps();
    const { ok, report } = await check({}, (path, { headers }) => {
      if (path.endsWith('/manifest.webmanifest')) headers['content-type'] = 'application/octet-stream';
    });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/notes\/manifest.webmanifest .*Wrong Content-Type/);
    assert.match(report, /PASS \/notes\/sw.js /);
  });

  it('separates changed response policy from markup and checks PWA revalidation', async () => {
    apps();
    const { ok, report } = await check({}, (path, { headers }) => {
      if (path === '/') delete headers['x-frame-options'];
      if (path === '/notes/') headers['content-security-policy'] += " 'unsafe-inline'";
      if (path === '/notes/sw.js' || path.endsWith('webmanifest')) delete headers['cache-control'];
    });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/ .*Framing/);
    assert.match(report, /FAIL \/notes\/ .*Response script policy/);
    assert.match(report, /PASS Returned markup/);
    assert.match(report, /FAIL Response policy/);
    assert.match(report, /FAIL \/notes\/sw.js .*revalidate/);
    assert.match(report, /FAIL \/notes\/manifest.webmanifest .*revalidate/);
  });

  const allowFraming = (path) => [
    path, '  ! X-Frame-Options', '  ! Content-Security-Policy',
    '  Content-Security-Policy: frame-ancestors https://intranet.example.org',
  ].join('\n');
  const denyFraming = (path) => [
    path, '  ! X-Frame-Options', '  ! Content-Security-Policy',
    "  Content-Security-Policy: frame-ancestors 'none'", '  X-Frame-Options: DENY',
  ].join('\n');
  const withoutOptionsDetach = (rule) => rule.replace('  ! X-Frame-Options\n', '');

  function withFraming(rules = [allowFraming('/notes/open'), allowFraming('/notes/notes/*')]) {
    apps();
    buildSite(root, { build });
    const file = join(site, '_headers');
    const generated = readFileSync(file, 'utf8');
    writeFileSync(file, frameHeaders(generated, rules.join('\n')));
    return generated;
  }

  it('checks exact and wildcard Pages framing rules, including paths with a query', async () => {
    withFraming();
    const { ok, report } = await check({}, undefined, { skipBuild: true });
    assert.ok(ok, report);
    assert.match(report, /PASS \/notes\/open /);
    assert.match(report, /PASS \/notes\/notes\/[\w-]+\/edit /);
    assert.match(report, /PASS \/notes\/callback /);
    assert.match(report, /PASS Response policy/);
  });

  const wholeApp = allowFraming('/notes/*');
  const callback = denyFraming('/notes/callback');
  for (const [name, rules] of [
    ['only a wildcard', [wholeApp]],
    ['a wildcard after the callback rule', [callback, wholeApp]],
  ]) {
    it(`rejects a frameable callback with ${name} even when the host matches the build`, async () => {
      withFraming(rules);
      const { ok, report } = await check({}, undefined, { skipBuild: true });
      assert.equal(ok, false);
      assert.match(report, /FAIL \/notes\/callback .*X-Frame-Options: DENY.*frame-ancestors 'none'/);
      assert.match(report, /PASS \/notes\/open /);
      assert.match(report, /PASS \/draft\/callback /);
      assert.match(report, /PASS Returned markup/);
      assert.match(report, /FAIL Response policy/);
    });
  }

  it('requires both callback protections independently of local overrides', async () => {
    withFraming([
      '/draft/callback\n  ! X-Frame-Options',
      withoutOptionsDetach(allowFraming('/notes/callback')),
    ]);
    const { ok, report } = await check({}, undefined, { skipBuild: true });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/draft\/callback .*Framing/);
    assert.match(report, /FAIL \/notes\/callback .*Framing/);
    assert.match(report, /FAIL Response policy/);
  });

  const restore = [callback, denyFraming('/notes/open')];
  for (const [name, rules] of [
    ['with a second X-Frame-Options detach', restore],
    ['without a second X-Frame-Options detach', restore.map(withoutOptionsDetach)],
  ]) {
    it(`restores protection on the callback and an ordinary page ${name}`, async () => {
      withFraming([wholeApp, ...rules]);
      const { ok, report } = await check({}, undefined, { skipBuild: true });
      assert.ok(ok, report);
      assert.match(report, /PASS \/notes\/callback /);
      assert.match(report, /PASS \/notes\/open /);
      assert.match(report, /PASS \/notes\/notes\/new /);
      assert.match(report, /PASS Response policy/);
    });
  }

  it('checks restored headers and still compares the shared CSP on the callback', async () => {
    withFraming([wholeApp, ...restore]);
    const { ok, report } = await check({}, (path, { headers }) => {
      if (path === '/notes/open') delete headers['x-frame-options'];
      if (path === '/notes/callback')
        headers['content-security-policy'] = headers['content-security-policy']
          .replace("object-src 'none'", 'object-src *');
    }, { skipBuild: true });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/notes\/open .*Framing/);
    assert.match(report, /FAIL \/notes\/callback .*Response script policy/);
    assert.match(report, /FAIL Response policy/);
  });

  it('keeps X-Frame-Options when a public resource rule replaces only the CSP', async () => {
    withFraming([withoutOptionsDetach(allowFraming('/notes/notes/*'))]);
    const { ok, report } = await check({}, undefined, { skipBuild: true });
    assert.ok(ok, report);
    assert.match(report, /PASS \/notes\/notes\/[\w-]+\/edit /);
    assert.match(report, /PASS Response policy/);
  });

  it('rejects a host that omits the configured framing exception', async () => {
    const generated = withFraming();
    const remote = join(root, 'remote');
    cpSync(site, remote, { recursive: true });
    writeFileSync(join(remote, '_headers'), generated);
    const { ok, report } = await check({}, undefined, { remote, skipBuild: true });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/notes\/open .*Framing/);
    assert.match(report, /PASS \/notes\/callback /);
    assert.match(report, /FAIL Response policy/);
  });

  it('still checks detached headers, script hashes and callback protection', async () => {
    withFraming();
    const { ok, report } = await check({}, (path, { headers }) => {
      const key = 'content-security-policy';
      if (path === '/notes/open') headers['x-frame-options'] = 'DENY';
      if (path === '/notes/notes/new') headers[key] = headers[key].replace('sha256-', 'sha384-');
      if (path.endsWith('/edit')) headers[key] = headers[key].replace('https://intranet.example.org', '*');
      if (path === '/notes/callback') {
        delete headers['x-frame-options'];
        headers[key] = headers[key].replace("frame-ancestors 'none'", 'frame-ancestors *');
      }
    }, { skipBuild: true });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/notes\/open .*Framing/);
    assert.match(report, /FAIL \/notes\/notes\/new .*Response script policy/);
    assert.match(report, /FAIL \/notes\/notes\/[\w-]+\/edit .*Framing/);
    assert.match(report, /FAIL \/notes\/callback .*Framing/);
    assert.match(report, /FAIL Response policy/);
  });

  it('keeps strict framing without a matching build', async () => {
    withFraming();
    const remote = join(root, 'remote');
    renameSync(site, remote);
    const { ok, report } = await check({}, undefined, { remote, skipBuild: true });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/notes\/open .*Framing/);
    assert.match(report, /PASS \/notes\/callback /);
    assert.match(report, /UNVERIFIED Returned markup/);
  });

  it('checks a draft WebAssembly opt-in across the site without allowing JavaScript eval', async () => {
    apps({ wasm: true });
    const { ok, report } = await check({ profile: 'preview' }, (path, { headers }) => {
      const key = 'content-security-policy';
      if (path === '/notes/') headers[key] = headers[key].replace(" 'wasm-unsafe-eval'", '');
      if (path === '/draft/') headers[key] += " 'unsafe-eval'";
    });
    assert.equal(ok, false);
    assert.match(report, /PASS \/notes\/callback /);
    assert.match(report, /FAIL \/notes\/ .*Response script policy/);
    assert.match(report, /FAIL \/draft\/ .*Response script policy/);
    assert.match(report, /PASS Returned markup/);
    assert.match(report, /FAIL Response policy/);
  });

  it('rejects a withdrawn WebAssembly permission even if site-dist still matches the host', async () => {
    apps({ wasm: true });
    buildSite(root, { build });
    const file = join(root, 'apps.json');
    const manifest = readJson(file);
    delete manifest.apps.find((app) => app.id === 'draft').wasm;
    writeJson(file, manifest);
    const { ok, report } = await check({}, undefined, { skipBuild: true });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/ .*Response script policy/);
    assert.match(report, /FAIL \/notes\/ .*Response script policy/);
    assert.match(report, /PASS Returned markup/);
    assert.match(report, /FAIL Response policy/);
  });

  it('detects an added script without printing its source or treating it as executed', async () => {
    apps();
    const { ok, report } = await check({}, (path, result) => {
      if (path === '/notes/callback')
        result.body += '<script src="https://secret.example/tracker"></script>';
    });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/notes\/callback .*Returned markup.*unexpected/);
    assert.match(report, /FAIL Returned markup/);
    assert.match(report, /PASS Response policy/);
    assert.match(report, /UNVERIFIED Browser/);
  });

  it('recognizes the early loader and reports a changed preload independently of the CSP', async () => {
    apps();
    const { ok, report } = await check({}, (path, result) => {
      if (path === '/notes/') {
        result.body = result.body.toString().replace('/notes/assets/app.js', '/notes/assets/other.js');
      }
      if (path === '/draft/') {
        result.body = result.body.toString().replace('data-sempods-entry', 'type="module"');
      }
    });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/notes\/ .*Returned markup/);
    assert.match(report, /FAIL \/draft\/ .*Wrong page/);
    assert.match(report, /PASS \/notes\/callback /);
    assert.match(report, /PASS Response policy/);
    assert.match(report, /FAIL Returned markup/);
  });

  it('checks fixed preview identities, indexing, catalog, contract, MIME types and CORS', async () => {
    apps();
    const { ok, report } = await check({ profile: 'preview' }, (path, result) => {
      if (path === '/apps.jsonld') result.body = '{}';
      if (path === '/apps/draft/') delete result.headers['x-robots-tag'];
      if (path.endsWith('/app.jsonld')) delete result.headers['access-control-allow-origin'];
      if (path === '/notes/data/examples.ttl') result.headers['content-type'] = 'text/plain';
      if (path === '/notes/data/shapes.ttl') result.body = 'secret';
      if (path === '/notes/did.json' || path === '/notes/client.json')
        result.body = result.body.toString().replaceAll('preview.example.org', 'apps.example.org');
      if (path === '/notes/manifest.webmanifest') result.body = '{"start_url":"/draft/"}';
    });
    assert.equal(ok, false);
    for (const path of ['/apps.jsonld', '/notes/did.json', '/notes/client.json'])
      assert.ok(report.includes(`FAIL ${path}  Published metadata`), report);
    assert.match(report, /FAIL \/apps\/draft\/ .*noindex/);
    assert.match(report, /FAIL \/notes\/app.jsonld .*CORS/);
    assert.match(report, /FAIL \/notes\/data\/examples.ttl .*Content-Type/);
    assert.match(report, /FAIL \/notes\/data\/shapes.ttl .*changed file/);
    assert.match(report, /FAIL \/notes\/manifest.webmanifest .*identity/);
  });

  function details() {
    apps();
    const dir = join(root, 'apps', 'notes');
    writeFileSync(join(dir, 'details.md'), '## Notes\n\nFor everyone.\n');
    writeFileSync(join(dir, 'details.de.md'), '## Notizen\n\nFür alle.\n');
    return dir;
  }

  for (const crlf of ['checkout', 'deployment']) {
    it(`allows CRLF in the ${crlf} for contracts, reading profiles and all detail languages`, async () => {
      const dir = details();
      const shapes = join(dir, 'data/shapes.ttl');
      writeFileSync(shapes, readFileSync(shapes, 'utf8').replace(
        /sh:description "[^"]+"@en/, 'sh:description """A note.\nWith a title."""@en',
      ));
      publicReader();
      const files = ['data/shapes.ttl', 'data/examples.ttl', 'data/guidance.md', 'details.md', 'details.de.md'];
      const setEol = (eol) => {
        for (const file of files) {
          const path = join(dir, file);
          writeFileSync(path, readFileSync(path, 'utf8').replace(/\r?\n/g, eol));
        }
      };
      setEol(crlf === 'deployment' ? '\r\n' : '\n');
      buildSite(root, { build });
      setEol(crlf === 'checkout' ? '\r\n' : '\n');
      const { ok, report } = await check({}, undefined, { skipBuild: true });
      assert.ok(ok, report);
      assert.match(report, /PASS \/notes\/app.jsonld /);
      assert.match(report, /PASS \/notes\/data\/reading.json /);
      assert.equal(readJson(join(site, 'notes/data/reading.json')).shapes[0].description.en, 'A note.\nWith a title.');
      assert.match(report, /PASS Returned markup/);
    });
  }

  it('still rejects changed contract and translated Markdown text', async () => {
    details();
    const { ok, report } = await check({}, (path, result) => {
      if (path === '/notes/app.jsonld')
        result.body = result.body.toString().replace('Für alle.', 'Für mich.');
      if (path === '/notes/data/guidance.md') result.body += 'Changed.\r\n';
    });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/notes\/app.jsonld .*Published metadata/);
    assert.match(report, /FAIL \/notes\/data\/guidance.md .*changed file/);
  });

  it('distinguishes login protection from a partial rollout and bounds response sizes', async () => {
    const { ok, report } = await check({}, (path, result) => {
      if (path === '/') result.body = '<input type="password" value="secret">';
      if (path === '/apps.jsonld') result.status = 404;
      if (path.endsWith('__sempods-missing__')) result.body = Buffer.alloc(4 * 1024 * 1024 + 1);
    });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/ .*host login/);
    assert.match(report, /FAIL \/apps.jsonld .*rollout/);
    assert.match(report, /FAIL .*exceeds 4 MiB/);
  });

  it('reports an unavailable host without echoing connection details', async () => {
    buildSite(root);
    fixture = await deploymentFixture(join(root, 'site-dist'));
    fixture.close();
    const { ok, report } = await checkDeployment(root, {
      request: (url, init) => fetch(`${fixture.address}/?secret`, init),
    });
    assert.equal(ok, false);
    assert.match(report, /Could not read the response/);
    assert.doesNotMatch(report, /secret|127.0.0.1/);
  });

  it('does not use a production build to approve the scripts of a preview', async () => {
    apps();
    buildSite(root, { build, profile: 'preview' });
    const remote = join(root, 'remote');
    renameSync(site, remote);
    buildSite(root, { build });
    const { ok, report } = await check({ profile: 'preview' }, undefined, { remote, skipBuild: true });
    assert.ok(ok, report);
    assert.match(report, /PASS \/notes\/client.json/);
    assert.match(report, /UNVERIFIED Returned markup/);
    assert.match(report, /UNVERIFIED Response policy/);
    assert.match(report, /pnpm run build-site/);
  });

  it('still rejects an absent script policy without a local build', async () => {
    buildSite(root);
    const remote = join(root, 'remote');
    renameSync(site, remote);
    const { ok, report } = await check({}, (path, result) => {
      if (path === '/') result.headers['content-security-policy'] = "frame-ancestors 'none'";
    }, { remote, skipBuild: true });
    assert.equal(ok, false);
    assert.match(report, /FAIL \/ .*Response script policy missing/);
    assert.match(report, /FAIL Response policy/);
    assert.match(report, /UNVERIFIED Returned markup/);
  });

  it('keeps independent checks when a matching local build is missing', async () => {
    buildSite(root);
    const remote = join(root, 'remote');
    renameSync(site, remote);
    const { report } = await check({}, undefined, { remote, skipBuild: true });
    assert.match(report, /PASS \/apps.jsonld/);
    assert.match(report, /UNVERIFIED Returned markup/);
    assert.match(report, /UNVERIFIED Response policy/);
    assert.match(report, /pnpm run build-site/);
    assert.doesNotMatch(report, /PASS Returned markup/);
  });
});
