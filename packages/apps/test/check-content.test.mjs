import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Parser, Store } from 'n3';
import { checkContent, checkContract } from '../scripts/check-content.mjs';

const example = fileURLToPath(new URL('../instructions/examples/articles/', import.meta.url));
const shapes = join(example, 'shapes.ttl');
const pod = 'https://pod.example.org/ferries';
const context = pod + '/_system/contexts/journal';
const schema = 'https://schema.org/';
const journal = 'https://apps.example.org/journal/data/shapes.ttl#';
const article = 'urn:uuid:66f920ff-41eb-4022-a5c6-b2bf647b80bf';
const uri = (value) => ({ type: 'uri', value });
const rdfType = uri('http://www.w3.org/1999/02/22-rdf-syntax-ns#type');
const literal = (value) => ({ type: 'literal', value });
const bindings = [
  { s: uri(article), p: rdfType, o: uri(schema + 'Article') },
  { s: uri(article), p: rdfType, o: uri(schema + 'CreativeWork') },
  { s: uri(article), p: uri(schema + 'headline'), o: { ...literal('The night ferry'), 'xml:lang': 'en' } },
  { s: uri(article), p: uri(schema + 'creativeWorkStatus'), o: uri(journal + 'published') },
  { s: uri(article), p: uri(schema + 'about'), o: { type: 'bnode', value: 'route' } },
  { s: { type: 'bnode', value: 'route' }, p: uri(schema + 'position'),
    o: { ...literal('1'), datatype: 'http://www.w3.org/2001/XMLSchema#integer' } },
];
const select = (bindings) => ({ head: { vars: ['s', 'p', 'o'] }, results: { bindings } });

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
const json = (value, type = 'application/ld+json') => Response.json(value, { headers: { 'Content-Type': type } });

it('keeps the journal status IRIs stable when the shapes are read from a preview', () => {
  const graph = new Store(new Parser({ baseIRI: 'https://preview.example.org/journal/data/shapes.ttl' })
    .parse(readFileSync(shapes, 'utf8')));
  const set = journal + 'publication-status';
  assert.equal(graph.countQuads(set, rdfType.value, schema + 'DefinedTermSet', null), 1);
  for (const id of [journal + 'published', journal + 'withdrawn']) {
    assert.equal(graph.countQuads(id, rdfType.value, schema + 'DefinedTerm', null), 1);
    assert.equal(graph.countQuads(id, schema + 'inDefinedTermSet', set, null), 1);
    assert.deepEqual(graph.getObjects(id, schema + 'name', null).map((name) => name.language).sort(), ['de', 'en']);
  }
});

it('counts distinct focus nodes in the Turtle examples and an MCP SELECT export offline', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('an offline check sent a request'));
  assert.equal(await checkContent(shapes, { data: join(example, 'examples.ttl') }), 2);
  const dir = mkdtempSync(join(tmpdir(), 'sempods-content-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(example, join(dir, 'data'), { recursive: true });
  assert.equal(await checkContract(dir, { languages: ['en', 'de'] }), 2);
  const data = join(dir, 'journal.srj');
  writeFileSync(data, JSON.stringify(select(bindings)));
  assert.equal(await checkContent(shapes, { data }), 1);
  const legacy = bindings.map((row) => row.p.value === schema + 'headline'
    ? { ...row, o: literal('The night ferry') } : row);
  writeFileSync(data, JSON.stringify(select(legacy)));
  await assert.rejects(checkContent(shapes, { data }), /urn:uuid:.*https:\/\/schema\.org\/headline/);
  writeFileSync(data, JSON.stringify(select([...bindings, { ...bindings[0], o: { type: 'triple' } }])));
  await assert.rejects(checkContent(shapes, { data }), /unsupported RDF term/);
  writeFileSync(data, JSON.stringify({ head: { vars: ['article'] }, results: { bindings: [] } }));
  await assert.rejects(checkContent(shapes, { data }), /SELECT \?s \?p \?o/);
});

it('reads published shapes and validates exactly the named context anonymously', async (t) => {
  const source = 'https://preview.example.org/journal/data/shapes.ttl';
  const requests = [];
  let graph = bindings;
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
    assert.equal(init.body, 'SELECT ?s ?p ?o WHERE { ?s ?p ?o }');
    return json(select(graph), 'application/sparql-results+json');
  });
  assert.equal(await checkContent(source, { pod, context }), 1);
  assert.deepEqual(requests, ['/journal/data/shapes.ttl', '/ferries/_system/contexts', '/ferries/_system/sparql/query']);
  const invalidStatuses = [literal('published'), literal(journal + 'published'),
    uri(journal + 'misspelled'), uri(source + '#published')];
  for (const invalid of invalidStatuses) {
    graph = bindings.map((row) => row.p.value === schema + 'creativeWorkStatus'
      ? { ...row, o: invalid } : row);
    await assert.rejects(checkContent(source, { pod, context }), /creativeWorkStatus/);
  }
  graph = [];
  await assert.rejects(checkContent(source, { pod, context }), /empty.*No data was checked/);
  graph = [{ s: uri(article), p: rdfType, o: uri(schema + 'Event') }];
  await assert.rejects(checkContent(source, { pod, context }), /No data matched an active SHACL target/);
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
    [] a sh:NodeShape ; sh:targetNode <${article}> ; sh:nodeKind sh:IRI .
    [] a sh:NodeShape ; sh:targetNode <${article}> ; sh:nodeKind sh:IRI .
    [] a sh:NodeShape ; sh:targetNode <urn:ignored> ; sh:deactivated true ; sh:nodeKind sh:IRI .`);
  assert.equal(await checkContent(oneRecord, { data }), 1);
});
