#!/usr/bin/env node
// Check one context against the same shapes an assistant gets from app.jsonld.
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { anonymous, createPod } from '@sempods/client-sdk';
import jsonld from 'jsonld';
import { Parser, Store } from 'n3';
import SHACLValidator from 'rdf-validate-shacl';
import { EXAMPLES_FILE, readContract, SHAPES_FILE } from './lib/data-contract.mjs';
import { scriptArgs } from './lib/pnpm.mjs';

const USAGE = 'Usage: sempods-apps check-content <shapes.ttl or URL> (--pod <url> --context <iri> | --data <file.ttl or file.jsonld>)';
const SH = 'http://www.w3.org/ns/shacl#';

function turtle(text, baseIRI) {
  return new Store(new Parser({ format: 'text/turtle', baseIRI }).parse(text));
}

function shapesValidator(text, baseIRI) {
  const shapes = turtle(text, baseIRI);
  if (['sparql', 'select', 'ask', 'js'].some((term) => shapes.countQuads(null, SH + term, null, null)))
    throw new Error(`${baseIRI} uses constraints outside SHACL Core.`);
  const validator = new SHACLValidator(shapes);
  if (!validator.shapesGraph.shapesWithTarget.some((shape) => !shape.deactivated))
    throw new Error(`${baseIRI} has no active, targeted SHACL constraints.`);
  return validator;
}

async function readShapes(source) {
  if (/^https?:\/\//i.test(source)) {
    const response = await fetch(source, {
      headers: { Accept: 'text/turtle' },
      credentials: 'omit',
    });
    if (!response.ok) throw new Error(`Reading ${source} returned HTTP ${response.status}.`);
    return shapesValidator(await response.text(), response.url);
  }
  return shapesValidator(await readFile(source, 'utf8'), pathToFileURL(source).href);
}

async function jsonLdGraph(document, base) {
  if (!document || typeof document !== 'object')
    throw new Error('Expected a JSON-LD document containing the context graph.');
  const quads = await jsonld.toRDF(document, {
    base,
    safe: true,
    documentLoader() {
      throw new Error('Use the expanded JSON-LD graph from the context read.');
    },
  });
  if (quads.some(({ graph }) => graph.termType !== 'DefaultGraph'))
    throw new Error('Expected the graph of one context. Export its CONSTRUCT result.');
  return new Store(quads);
}

function okBody(result, operation) {
  if (result.kind !== 'ok')
    throw new Error(`${operation}: ${result.kind} ${result.status ?? ''}`.trim());
  return result.body;
}

async function publicGraph(podUrl, contextIri) {
  const pod = createPod(podUrl, { auth: anonymous(), development: 'loopback-http' });
  const view = pod.context(contextIri);
  // An inaccessible graph can answer a scoped query with no statements.
  const contexts = okBody(await pod.catalogue(), 'Reading the public context catalogue');
  if (!contexts.some(({ iri, readable }) => iri === contextIri && readable))
    throw new Error(`${contextIri} is not listed as anonymously readable on ${podUrl}.`);
  const result = await view.sparql.construct('CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }');
  return jsonLdGraph(okBody(result, 'Reading the public context'), contextIri);
}

async function fileGraph(path) {
  const text = await readFile(path, 'utf8');
  const base = pathToFileURL(path).href;
  return /\.json(ld)?$/i.test(path) ? jsonLdGraph(JSON.parse(text), base) : turtle(text, base);
}

async function validateGraph(validator, graph) {
  const report = await validator.validate(graph);
  if (!report.conforms) {
    const problems = report.results.map(({ focusNode, path, message, sourceConstraintComponent }) => {
      const reason = message.map((term) => term.value).join(' / ') || sourceConstraintComponent?.value;
      return [focusNode?.value, path?.value, reason].filter(Boolean).join(' — ');
    });
    throw new Error(problems.join('\n'));
  }
  return graph.size;
}

/** The repository check only consumes the local, opted-in artifacts. */
export function checkExamples(dir) {
  const files = readContract(dir);
  const base = (file) => pathToFileURL(join(dir, file)).href;
  const validator = shapesValidator(files[SHAPES_FILE].toString('utf8'), base(SHAPES_FILE));
  const examples = turtle(files[EXAMPLES_FILE].toString('utf8'), base(EXAMPLES_FILE));
  return validateGraph(validator, examples);
}

/** Returns the size of the checked graph, or throws with the failed constraints. */
export async function checkContent(source, { data, pod, context }) {
  const localFile = data && pod === undefined && context === undefined;
  const publicContext = pod && context && data === undefined;
  if (!source || (!localFile && !publicContext)) throw new Error(USAGE);
  const validator = await readShapes(source);
  const graph = data ? await fileGraph(data) : await publicGraph(pod, context);
  return validateGraph(validator, graph);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values, positionals } = parseArgs({
      args: scriptArgs(),
      allowPositionals: true,
      options: { data: { type: 'string' }, pod: { type: 'string' }, context: { type: 'string' } },
    });
    if (positionals.length !== 1) throw new Error(USAGE);
    const count = await checkContent(positionals[0], values);
    console.log(`Content conforms (${count} triples).`);
  } catch (error) {
    console.error(`check-content: ${error.message}`);
    process.exitCode = 1;
  }
}
