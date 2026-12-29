// The generated article reader after a tooling upgrade. All network traffic
// stays in the fixture. The app and (when available) the SDK are real.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJson, writeJson } from '../../scripts/lib/json.mjs';
import { turtle, SH, VERSION_INFO } from '../../scripts/lib/data-contract.mjs';
import { withNodeEnv } from './demo-check.mjs';
import { deploymentFixture } from './deployment-fixture.mjs';

const record = 'items/night-ferry?context=private&state=secret';
const visitor = { Origin: 'https://reader.example' };

// Follow only the HTML link and the published documents. No page script,
// cookies, owner configuration or knowledge of the local checkout.
async function discover(base, address, sources) {
  async function get(url, type) {
    const target = new URL(url);
    assert.equal(target.origin, new URL(base).origin);
    const response = await fetch(address + target.pathname + target.search, { headers: visitor, redirect: 'error' });
    assert.equal(response.status, 200, url);
    assert.equal(response.headers.get('content-type')?.split(';')[0], type, url);
    if (type !== 'text/html') assert.equal(response.headers.get('access-control-allow-origin'), '*', url);
    return response.text();
  }
  const html = await get(base + record, 'text/html');
  const link = html.match(/<link [^>]*type="application\/ld\+json"[^>]*href="([^"]+)"/)?.[1];
  assert.ok(link);
  const description = new URL(link, base + record).href;
  assert.equal(description, base + 'app.jsonld');
  const json = await get(description, 'application/ld+json');
  assert.doesNotMatch(json, /private|secret/);
  const metadata = JSON.parse(json);
  const entries = metadata['reading:publicSource'];
  assert.deepEqual(entries.map((entry) => entry['reading:pod']['@id']), sources.map(({ pod }) => pod));
  if (entries.length > 1)
    assert.deepEqual(Object.keys(entries[1]), ['reading:pod', 'reading:mcpEndpoint']);
  const first = entries[0];
  assert.equal(first['reading:context']['@id'], sources[0].context);
  assert.equal(first['dct:conformsTo']['@id'], description + '#data');
  await get(first['reading:guidance']['@id'], 'text/markdown');
  const profile = JSON.parse(await get(first['reading:profileDocument']['@id'], 'application/json'));
  assert.equal(profile.url, base + 'data/shapes.ttl');
  const graph = turtle(await get(profile.url, 'text/turtle'), profile.url);
  assert.equal(profile.version, graph.getObjects(profile.url, VERSION_INFO, null)[0].value);
  assert.equal(profile.version, metadata['dct:conformsTo']['owl:versionInfo']);
  const article = profile.shapes.find(({ iri }) => iri === profile.url + '#Article');
  assert.equal(article.iri, profile.url + '#Article');
  for (const field of article.fields) {
    const property = graph.getSubjects(SH + 'path', field.path, null)[0];
    assert.equal(field.node, graph.getObjects(property, SH + 'node', null)[0]?.value);
    const meanings = graph.getObjects(property, SH + 'description', null);
    assert.deepEqual(field.description, Object.fromEntries(meanings.map((item) => [item.language, item.value])));
  }
  return profile;
}

export async function readingCheck({ repo, fixture, origin, pnpmRun, chromium, supported }) {
  const app = join(repo, 'apps', fixture);
  const about = join(app, 'app.json');
  const config = readJson(about);
  assert.equal(config.webMcp, undefined);
  const pod = origin + '/test-pod';
  const self = { pod, context: pod + '/_system/contexts/journal', profile: 'self' };
  const events = { pod: origin + '/events' };
  const declare = (...publicSources) => {
    writeJson(about, { ...config, webMcp: { publicSources } });
    pnpmRun(repo, 'regenerate');
  };
  declare(self);
  const vite = createRequire(join(app, 'package.json')).resolve('vite');
  const { createServer } = await import(pathToFileURL(vite).href);
  // Like an independent copy, the app must start and serve the full
  // description without its owner's manifest.
  const manifest = join(repo, 'apps.json');
  renameSync(manifest, manifest + '.saved');
  let server;
  try {
    server = await withNodeEnv('development', () => createServer({
      root: app, server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent',
    }));
    await server.listen();
    const base = server.resolvedUrls.local[0];
    await discover(base, new URL(base).origin, [self]);
  } finally {
    renameSync(manifest + '.saved', manifest);
    await server?.close();
  }

  // A single change in Turtle has to reach the visitor's language.
  const shapes = join(app, 'data/shapes.ttl');
  const meaning = 'Der Status entscheidet, ob ein Beitrag im Journal steht.';
  writeFileSync(shapes, readFileSync(shapes, 'utf8')
    .replace('Bestimmt, ob der Artikel im Journal erscheint.', meaning)
    .replace('owl:versionInfo "1.0.0"', 'owl:versionInfo "1.1.0"') + `
<../> apps:readsShape <#Port> .
<#Port> a sh:NodeShape ; sh:name "Port"@en, "Hafen"@de .
<#Article> sh:property [
  sh:path schema:contentLocation ; sh:node <#Port> ; sh:name "Location"@en, "Ort"@de
] .
`);
  declare(self, events);
  const base = origin + '/' + fixture + '/';
  if (supported) {
    // Type-check and run the actual fragment we ship to the assistant.
    const guide = readFileSync(join(repo, 'node_modules/@sempods/apps/instructions/web-mcp.md'), 'utf8');
    const fragment = guide.split('```tsx\n')[1].split('```')[0];
    writeFileSync(join(app, 'src/useJournalTools.ts'), fragment);
    const main = join(app, 'src/main.tsx');
    writeFileSync(main, readFileSync(main, 'utf8')
      .replace('const runtime =', "import { source, useJournalTools } from './useJournalTools.ts';\nconst runtime =")
      .replace(/preset: \{ podUrl: .*? \}/, 'preset: source')
      .replace('<ArticleReader />', '<Story />') + `
function Story() {
  useJournalTools({ publicAndReady: true, canonicalUrl: '${base}items/night-ferry', article: 'urn:night-ferry' });
  return <ArticleReader />;
}
`);
  }
  pnpmRun(repo, 'build-site');
  const site = join(repo, 'site-dist');
  const host = await deploymentFixture(site);
  try {
    const profile = await discover(base, host.address, [self, events]);
    assert.equal(profile.shapes.length, 2);
    assert.match(JSON.stringify(profile), new RegExp(meaning));
    console.log('✓ pre-script deep-link discovery with one Pod in dev and two on the built site');
    if (supported) {
      assert.ok(existsSync(join(site, fixture, 'licenses/web-mcp/LICENSE')));
      await browserTools(chromium, base, host.address, self, events, meaning);
    } else console.log('• installed SDK has no useWebMcpView yet, skipping optional WebMCP registration');
  } finally {
    host.close();
  }
  const preview = 'https://pr-7.apps.example.org';
  pnpmRun(repo, 'build-site', '--preview-origin', preview);
  assert.equal(readJson(join(site, fixture, 'app.jsonld'))['reading:publicSource'], undefined);
  assert.ok(!existsSync(join(site, fixture, 'data/reading.json')));
  if (supported) {
    const host = await deploymentFixture(site);
    try {
      await browserTools(chromium, preview + '/' + fixture + '/', host.address, self, events, meaning, true);
    } finally {
      host.close();
    }
  }
}

async function browserTools(chromium, base, address, self, events, meaning, preview = false) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    page.setDefaultTimeout(10000);
    const calls = [];
    let loads = 0;
    await page.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.href.startsWith(base)) {
        if (url.pathname.endsWith('/reading.json')) loads++;
        const response = await fetch(address + url.pathname);
        return route.fulfill({ contentType: response.headers.get('content-type'), body: Buffer.from(await response.arrayBuffer()) });
      }
      const context = self.context;
      if (url.href === self.pod + '/_system/contexts') {
        const refs = [{ '@id': context }];
        const sd = 'http://www.w3.org/ns/sparql-service-description#';
        return route.fulfill({ json: {
          '@id': url.href, '@type': [sd + 'GraphCollection'], [sd + 'namedGraph']: refs,
          'https://schema.sempods.org/readableContext': refs,
        }, contentType: 'application/ld+json' });
      }
      if (url.pathname === '/test-pod/_system/sparql/query') {
        return route.fulfill({ contentType: 'application/sparql-results+json', json: {
          head: { vars: ['article', 'field', 'value'] }, results: { bindings: [{
            article: { type: 'uri', value: 'urn:night-ferry' },
            field: { type: 'uri', value: 'https://schema.org/headline' },
            value: { type: 'literal', value: 'Die Nachtfähre', 'xml:lang': 'de' },
          }] },
        } });
      }
      if (![self, events].some(({ pod }) => url.href === pod + '/_system/mcp')) return route.abort();
      assert.equal(request.headers().authorization, undefined);
      assert.equal(request.headers().cookie, undefined);
      const { id, method, params } = request.postDataJSON();
      calls.push([url.href, method]);
      if (method === 'notifications/initialized') return route.fulfill({ status: 202 });
      if (method === 'tools/call') {
        assert.deepEqual(params, { name: 'find', arguments: { text: 'Jazz' } });
        const content = [{ type: 'text', text: JSON.stringify([{ name: 'Jazz am Hafen', start: '20:30' }]) }];
        return route.fulfill({ json: { jsonrpc: '2.0', id, result: { content } } });
      }
      const result = method === 'initialize' ? { protocolVersion: params.protocolVersion } : {
        tools: [{ name: 'find', inputSchema: {
          type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false,
        } }],
      };
      return route.fulfill({ json: { jsonrpc: '2.0', id, result } });
    });

    await page.addInitScript(() => {
      const tools = new Map();
      const manager = sessionStorage.supported && {
        registerTool(tool, { signal }) {
          tools.set(tool.name, tool);
          signal.addEventListener('abort', () => tools.delete(tool.name));
        },
      };
      Object.defineProperty(globalThis, 'toolManager', { value: manager });
      Object.defineProperty(document, 'modelContext', { value: undefined });
      window.tools = tools;
    });
    await page.goto(base + record);
    await page.getByText('Die Nachtfähre', { exact: true }).waitFor();
    assert.deepEqual(calls, []);
    assert.equal(loads, 0);
    await page.evaluate(() => { sessionStorage.supported = 'yes'; });
    await page.reload();
    if (preview) {
      await page.getByText('Die Nachtfähre', { exact: true }).waitFor();
      assert.deepEqual(calls, []);
      assert.equal(await page.evaluate(() => window.tools.size), 0);
      return;
    }
    await page.waitForFunction(() => window.tools.has('describe_pod'));
    assert.equal(loads, 0);
    const call = (name, args = {}) => page.evaluate(([name, args]) => window.tools.get(name).execute(args), [name, args]);
    const view = await call('describe_view');
    assert.equal(view.url, base + 'items/night-ferry');
    assert.equal(view.reading_shape, base + 'data/shapes.ttl#Article');
    assert.equal(view.profile_version, '1.1.0');
    assert.equal(view.context_iri, self.context);
    assert.deepEqual(view.sources.map(({ pod }) => pod), [self.pod, events.pod]);
    // “Was entscheidet, ob ein Beitrag im Journal erscheint?”
    const { shapes } = (await call('describe_pod')).pods[0].result;
    assert.equal(shapes[0].fields.find((field) => field.path === 'schema:contentLocation').next_shape, '#Port');
    assert.equal(shapes[0].fields.find((field) => field.path === 'schema:creativeWorkStatus').meaning, meaning);
    for (const args of [{ targets: [events.pod] }, { targets: [self.pod], context_iri: ['urn:missing'] }])
      assert.equal((await call('describe_pod', args)).pods[0].result.profile, null);
    const found = await call('find', { targets: [events.pod], text: 'Jazz' });
    assert.equal(found.pods[0].result[0].start, '20:30');
    assert.deepEqual(calls.filter(([, method]) => method === 'tools/call'), [[events.pod + '/_system/mcp', 'tools/call']]);
    assert.equal(loads, 1);
    console.log('✓ generated public reader works without browser AI and explains the selected article in German');
  } finally {
    await browser.close();
  }
}
