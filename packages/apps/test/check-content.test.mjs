import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkContent, checkExamples } from '../scripts/check-content.mjs';

const example = fileURLToPath(new URL('../instructions/examples/articles/', import.meta.url));
const shapes = join(example, 'shapes.ttl');
const pod = 'https://pod.example.org/ferries';
const context = pod + '/_system/contexts/journal';
const schema = 'https://schema.org/';
const article = {
  '@id': 'urn:uuid:66f920ff-41eb-4022-a5c6-b2bf647b80bf',
  '@type': [schema + 'Article', schema + 'CreativeWork'],
  [schema + 'headline']: [{ '@value': 'The night ferry', '@language': 'en' }],
  [schema + 'creativeWorkStatus']: [{ '@value': 'published' }],
  [schema + 'url']: [{ '@id': 'https://ferry.example.org/' }],
};

function catalogue(iris) {
  const refs = iris.map((iri) => ({ '@id': iri }));
  const sd = 'http://www.w3.org/ns/sparql-service-description#';
  return {
    '@id': pod + '/_system/contexts',
    '@type': [sd + 'GraphCollection'],
    [sd + 'namedGraph']: refs,
    'https://schema.sempods.org/readableContext': refs,
  };
}
const json = (value) => Response.json(value, { headers: { 'Content-Type': 'application/ld+json' } });

it('validates the shipped Turtle examples and an expanded JSON-LD export locally', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('an offline check sent a request'));
  assert.equal(await checkContent(shapes, { data: join(example, 'examples.ttl') }), 10);
  const dir = mkdtempSync(join(tmpdir(), 'sempods-content-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(example, join(dir, 'data'), { recursive: true });
  assert.equal(await checkExamples(dir), 10);
  const data = join(dir, 'journal.jsonld');
  writeFileSync(data, JSON.stringify([article]));
  assert.equal(await checkContent(shapes, { data }), 5);
  writeFileSync(data, JSON.stringify([{ ...article, [schema + 'headline']: [] }]));
  await assert.rejects(checkContent(shapes, { data }), /urn:uuid:.*https:\/\/schema\.org\/headline/);
});

it('reads published shapes and validates exactly the named context anonymously', async (t) => {
  const source = 'https://apps.example.org/journal/data/shapes.ttl';
  const requests = [];
  let graph = [article];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    requests.push(url.pathname);
    assert.equal(new Headers(init.headers).get('authorization'), null);
    assert.equal(init.credentials, 'omit');
    if (url.href === source) {
      const response = new Response(readFileSync(shapes), { headers: { 'Content-Type': 'text/turtle' } });
      return Object.defineProperty(response, 'url', { value: source });
    }
    if (url.href === pod + '/_system/contexts') return json(catalogue([context]));
    assert.equal(url.origin + url.pathname, pod + '/_system/sparql/query');
    assert.equal(url.searchParams.get('default-graph-uri'), context);
    assert.equal(url.searchParams.get('named-graph-uri'), context);
    assert.equal(init.method, 'POST');
    assert.match(init.body, /^CONSTRUCT /);
    return json(graph);
  });
  assert.equal(await checkContent(source, { pod, context }), 5);
  assert.deepEqual(requests, ['/journal/data/shapes.ttl', '/ferries/_system/contexts', '/ferries/_system/sparql/query']);
  graph = [{ ...article, [schema + 'creativeWorkStatus']: [{ '@value': 'misspelled' }] }];
  await assert.rejects(checkContent(source, { pod, context }), /creativeWorkStatus/);
  graph = [];
  assert.equal(await checkContent(source, { pod, context }), 0);
});

it('fails before querying when the context is absent from the public catalogue', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => json(catalogue([context + '-other'])));
  await assert.rejects(checkContent(shapes, { pod, context }), /not listed as anonymously readable/);
  assert.equal(fetch.mock.callCount(), 1);
});

it('rejects ambiguous sources and a shape graph that would check nothing', async (t) => {
  const data = join(example, 'examples.ttl');
  await assert.rejects(checkContent(shapes, { data, pod, context }), /Usage:/);
  await assert.rejects(checkContent(shapes, { pod }), /Usage:/);
  await assert.rejects(checkContent(data, { data }), /no active, targeted SHACL constraints/);
  const dir = mkdtempSync(join(tmpdir(), 'sempods-shapes-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const oneRecord = join(dir, 'shapes.ttl');
  writeFileSync(oneRecord, `@prefix sh: <http://www.w3.org/ns/shacl#> .
    [] a sh:NodeShape ; sh:targetNode <${article['@id']}> ; sh:nodeKind sh:IRI .`);
  assert.equal(await checkContent(oneRecord, { data }), 10);
});
