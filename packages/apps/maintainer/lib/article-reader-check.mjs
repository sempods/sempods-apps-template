import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { demoCheck } from './demo-check.mjs';

// Turn the temporary owner's app into the reader from the installed recipe.
// The browser uses the actual SDK and site build with synthetic Pod replies.
export async function articleReaderCheck({ repo, fixture, pnpmRun, chromium }) {
  const app = join(repo, 'apps', fixture);
  const examples = join(repo, 'node_modules/@sempods/apps/instructions/examples');
  cpSync(join(examples, 'articles'), join(app, 'data'), { recursive: true });
  cpSync(join(examples, 'ArticleReader.tsx'), join(app, 'src/ArticleReader.tsx'));
  const preview = join(app, 'src/demo/Demo.tsx');
  writeFileSync(preview, readFileSync(preview, 'utf8')
    .replace("import { DemoNotes } from './Notes.tsx';", "import { ArticlePreview } from '../ArticleReader.tsx';")
    .replace('<DemoNotes pod={pod} />', '<ArticlePreview pod={pod} />'));
  await demoCheck({ app, chromium, reader: true });
  // As the recipe says: the note fields go with the screens that use them,
  // so the app's contract test compares only what the reader defines.
  for (const file of ['App.tsx', 'OverviewScreen.tsx', 'NoteEditor.tsx', 'NoteRow.tsx', 'NewNote.tsx', 'note.ts', 'demo/Notes.tsx', 'examples/CollectionScreen.tsx'])
    rmSync(join(app, 'src', file));
  // The public-pages recipe's module, type-checked by the app's build.
  cpSync(join(examples, 'public-page.ts'), join(app, 'src/public-page.ts'));
  const origin = 'https://apps.example.org';
  const pod = origin + '/test-pod';
  const catalogue = pod + '/_system/contexts';
  const context = catalogue + '/journal';
  writeFileSync(join(app, 'src/main.tsx'), `import './index.css';
import { createRoot } from 'react-dom/client';
import { createBrowserRuntime } from '@sempods/app-sdk';
import { AppAccess, SempodsProvider, TargetScreen } from '@sempods/app-sdk/react';
import { ArticleReader } from './ArticleReader.tsx';
import { runtimeOptions } from './sempods.generated.ts';
const runtime = createBrowserRuntime({ ...runtimeOptions, signIn: 'none',
  preset: { podUrl: '${pod}', contextIri: '${context}' } });
createRoot(document.getElementById('root')!).render(
  <SempodsProvider runtime={runtime} language="de">
    <AppAccess appName="Journal" />
    <TargetScreen><ArticleReader /></TargetScreen>
  </SempodsProvider>,
);
`);
  pnpmRun(repo, 'check:content', `apps/${fixture}/data/shapes.ttl`, '--data', `apps/${fixture}/data/examples.ttl`);
  pnpmRun(repo, 'build-site');
  const out = join(repo, 'site-dist', fixture);
  assert.equal(JSON.parse(readFileSync(join(out, 'app.jsonld')))['reading:publicSource'], undefined);
  assert.ok(!existsSync(join(out, 'data/reading.json')));

  const uri = (value) => ({ type: 'uri', value });
  const nightFerry = 'urn:uuid:66f920ff-41eb-4022-a5c6-b2bf647b80bf';
  const binding = (field, value, lang, id = nightFerry) => ({
    article: uri(id),
    field: uri('https://schema.org/' + field),
    value: { type: 'literal', value, ...(lang ? { 'xml:lang': lang } : {}) },
  });
  let bindings = [
    binding('headline', 'Die Nachtfähre', 'de'), binding('headline', 'The night ferry', 'en'),
    binding('keywords', 'boats'), binding('keywords', 'travel'),
    binding('headline', 'Älteste Fähre', 'de', 'urn:uuid:ff000000-0000-4000-8000-000000000001'),
    binding('headline', 'Zweiter Hafen', undefined, 'urn:uuid:aa000000-0000-4000-8000-000000000002'),
  ];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const unexpected = [];
    await page.addInitScript(() => {
      Object.defineProperty(globalThis, 'toolManager', { value: { registerTool() { window.registered = true; } } });
    });
    page.on('request', (request) => {
      if (/\/_system\/mcp|\/reading\.json/.test(request.url())) unexpected.push(request.url());
    });
    page.setDefaultTimeout(5000);
    await page.route('**/*', (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (url.href === catalogue) {
        const refs = [{ '@id': context }];
        const sd = 'http://www.w3.org/ns/sparql-service-description#';
        return route.fulfill({ contentType: 'application/ld+json', json: {
          '@id': catalogue, '@type': [sd + 'GraphCollection'], [sd + 'namedGraph']: refs,
          'https://schema.sempods.org/readableContext': refs,
        } });
      }
      if (url.pathname === '/test-pod/_system/sparql/query') {
        assert.equal(request.headers().authorization, undefined);
        assert.equal(url.searchParams.get('default-graph-uri'), context);
        assert.equal(url.searchParams.get('named-graph-uri'), context);
        assert.ok(request.postData().includes('PREFIX journal: <https://apps.example.org/journal/data/shapes.ttl#>'));
        assert.match(request.postData(), /a schema:Article ; schema:creativeWorkStatus journal:published/);
        return route.fulfill({ contentType: 'application/sparql-results+json', json: {
          head: { vars: ['article', 'field', 'value'] }, results: { bindings },
        } });
      }
      if (!url.pathname.startsWith(`/${fixture}/`)) return route.abort();
      const path = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
      return route.fulfill({ path: join(repo, 'site-dist', path) });
    });
    await page.goto(`${origin}/${fixture}/`);
    await page.getByText('Die Nachtfähre', { exact: true }).waitFor();
    assert.deepEqual(await page.getByRole('listitem').allTextContents(), [
      'Älteste Fähre', 'Die Nachtfähre · boats, travel', 'Zweiter Hafen',
    ]);
    assert.equal(await page.locator('form').count(), 0);
    const showTab = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    bindings = [binding('headline', 'A new crossing', 'en-GB')];
    await showTab();
    await page.getByText('A new crossing').waitFor();
    assert.equal(await page.getByText('A new crossing').getAttribute('lang'), 'en-gb');
    assert.equal(await page.getByRole('listitem').innerText(), 'A new crossing');
    bindings = [];
    await showTab();
    await page.getByText('Noch keine Artikel.').waitFor();
    assert.deepEqual(unexpected, []);
    assert.equal(await page.evaluate(() => window.registered), undefined);
    console.log('✓ public article reader refreshes edits and withdrawals anonymously');
  } finally {
    await browser.close();
  }
}
