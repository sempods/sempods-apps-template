import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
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

  async function check(options = {}, change, { skipBuild = false, remote = site } = {}) {
    if (!skipBuild) buildSite(root, { build, ...options });
    fixture = await deploymentFixture(remote, change);
    const origins = new Set();
    const result = await checkDeployment(root, {
      ...options,
      request(url, init) {
        origins.add(url.origin);
        return fetch(fixture.address + url.pathname + url.search, init);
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
