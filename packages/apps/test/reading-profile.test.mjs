import assert from 'node:assert/strict';
import { cpSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { publicReading } from '../api/web-mcp.mjs';
import { contractUse, turtle } from '../scripts/lib/data-contract.mjs';
import { validateDescription } from '../scripts/lib/describe.mjs';
import { readingProfile } from '../scripts/lib/reading-profile.mjs';
import { readJson, writeJson } from '../scripts/lib/json.mjs';
import { serveReading } from '../scripts/lib/serve-reading.mjs';
import { createApp } from '../scripts/new-app.mjs';
import { regenerate } from '../scripts/regenerate.mjs';
import { tempRepository } from './fixture.mjs';

const pod = 'https://pods.example/journal';
const context = pod + '/_system/contexts/main';
const self = { pod, context, profile: 'self' };
const other = { pod: 'https://pods.example/events' };
const app = 'https://site.example/journal/';
const url = app + 'data/shapes.ttl';
const text = readFileSync(new URL('../instructions/examples/articles/shapes.ttl', import.meta.url), 'utf8');
function project(ttl) {
  const graph = turtle(ttl, url);
  return readingProfile(graph, url, contractUse(graph, url));
}

it('only accepts intentional public sources and a single interpretation per Pod', () => {
  const problems = (...publicSources) => validateDescription({
    name: 'Journal', lang: 'en', webMcp: { publicSources },
  });
  assert.deepEqual(problems(self, other), []);
  assert.deepEqual(problems(other), []);
  for (const sources of [
    [], [null], [self, { pod }], [self, self], [{ pod, profile: 'self' }], [{ pod, context }],
    [{ ...self, context: other.pod + '/_system/contexts/main' }],
    [{ ...self, profile: 'https://untrusted.example/profile' }],
    [{ ...self, context: context + '?token=private' }], [{ ...self, session: 'private' }],
    ...['http://pods.example', 'https://a:b@pods.example', pod + '?token', pod + '#state',
      pod + '/', pod + '/../private'].map((pod) => [{ pod }]),
  ]) {
    const errors = problems(...sources).join(' ');
    assert.match(errors, /webMcp/);
    assert.doesNotMatch(errors, /private|token|untrusted/);
  }
});

it('starts a standalone development reader but rejects stale or withdrawn sources', (t) => {
  const root = tempRepository('sempods-reader-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  createApp(root, { id: 'notes', title: 'Notes' });
  const dir = join(root, 'apps/notes');
  const file = join(dir, 'app.json');
  const about = readJson(file);
  writeJson(file, { ...about, webMcp: { publicSources: [self, other] } });
  regenerate(root);
  const standalone = join(root, 'copy');
  cpSync(dir, standalone, { recursive: true });
  const start = (root) => serveReading({ config: { root }, middlewares: { use() {} } }, 'notes', '/notes/', {
    language: 'en', publicSources: [self, other],
  });
  start(standalone);
  writeJson(file, { ...about, webMcp: { publicSources: [self] } });
  assert.throws(() => start(dir), /regenerate/);
  writeJson(file, about);
  assert.throws(() => start(dir), /regenerate/);
  regenerate(root);
  assert.doesNotMatch(readFileSync(join(dir, 'src/sempods.generated.ts'), 'utf8'), /publicSources|web-mcp/);
});

it('projects only active declared reads, following direct links only inside that set', () => {
  const profile = project(text + `
    <../> apps:readsShape <#Person>, <#Disabled>, <https://other.example/#Remote> ;
      apps:writesShape <#Editor> .
    <#Person> a sh:NodeShape ; sh:name "Name" .
    <#Editor> a sh:NodeShape ; sh:name "Write only" .
    <#Disabled> a sh:NodeShape ; sh:deactivated true .
    <#Article> sh:property [ sh:path schema:author ; sh:node <#Person> ],
      [ sh:path schema:editor ; sh:node <#Editor> ],
      [ sh:path schema:secret ; sh:deactivated true ],
      [ sh:path schema:extra ; sh:deactivated "1"^^xsd:boolean ] ;
      sh:message "Editorial note" .`);
  assert.equal(profile.url, url);
  assert.equal(profile.version, '1.0.0');
  assert.equal(profile.shapes.length, 2);
  const article = profile.shapes.find((shape) => shape.iri === url + '#Article');
  assert.deepEqual(article.types, ['https://schema.org/Article']);
  assert.deepEqual(article.name, { de: 'Artikel', en: 'Article' });
  assert.equal(profile.shapes.find((shape) => shape.iri === url + '#Person').name[''], 'Name');
  assert.equal(article.fields.find(({ path }) => path.endsWith('author')).node, url + '#Person');
  assert.equal(article.fields.find(({ path }) => path.endsWith('editor')).node, undefined);
  assert.doesNotMatch(JSON.stringify(profile), /secret|extra|Remote|Disabled|Editorial|Write only|#Editor/);
  assert.throws(() => project(text.replace('sh:path schema:headline', 'sh:path [ sh:inversePath schema:headline ]')), /Complex paths/);
  assert.throws(() => project(text.replace('apps:readsShape', 'apps:writesShape')), /active local/);
  assert.throws(() => project(text + ' <#Article> sh:name "Another"@en .'), /one sh:name/);
});

it('loads only the bound profile, lazily and anonymously, retrying stale and aborted responses', async (t) => {
  const data = project(text);
  globalThis.location = new URL(app + 'items/42?session=private');
  t.after(() => { delete globalThis.location; });
  const replies = [{ ...data, url: 'https://other.example' }, { ...data, version: '2' }, data, data];
  const controller = new AbortController();
  const calls = t.mock.method(globalThis, 'fetch', async (address, options) => {
    assert.equal(address, app + 'data/reading.json');
    assert.equal(options.mode, 'same-origin');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    const reply = replies.shift();
    if (replies.length === 1) controller.abort();
    return Response.json(reply);
  });
  for (const invalid of ['https://other.example/app/', '//other.example/', '/journal/../elsewhere/', '/journal/?secret'])
    assert.throws(() => publicReading(invalid, [self], data.version), /local app base/);
  const { publicPods, shapesUrl } = publicReading('/journal/', [self, other], data.version);
  assert.equal(shapesUrl, url);
  assert.deepEqual(publicPods[1], other);
  const [binding] = publicPods[0].profiles;
  assert.equal(binding.context, context);
  assert.equal(binding.profile, app + 'app.jsonld#data');
  assert.equal(calls.mock.callCount(), 0);
  const signal = new AbortController().signal;
  await assert.rejects(binding.loadProfile(signal), /does not match/);
  await assert.rejects(binding.loadProfile(signal), /does not match/);
  await assert.rejects(binding.loadProfile(controller.signal), { name: 'AbortError' });
  assert.deepEqual(await binding.loadProfile(signal), data);
  assert.deepEqual(await binding.loadProfile(signal), data);
  assert.equal(calls.mock.callCount(), 4);
});
