#!/usr/bin/env node
// Check one context against the same shapes an assistant gets from app.jsonld.
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { anonymous, createPod } from '@sempods/client-sdk';
import { DataFactory, Store } from 'n3';
import SHACLValidator from 'rdf-validate-shacl';
import {
  contractProblems,
  contractUse,
  EXAMPLES_FILE,
  readContract,
  SH,
  SHAPES_FILE,
  turtle,
} from './lib/data-contract.mjs';
import { explain } from './lib/shacl-report.mjs';
import { scriptArgs } from './lib/pnpm.mjs';

const USAGE = 'Usage: sempods-apps check-content <shapes.ttl or URL> (--pod <url> --context <iri> | --data <file.ttl or file.srj>) [--language de|en]';
const IRI = /^[A-Za-z][A-Za-z0-9+.-]*:[^\s\u0000-\u0020<>"{}|^`\\]+$/u;

function shapesValidator(shapes, baseIRI, { targeted = true } = {}) {
  if (['sparql', 'select', 'ask', 'js'].some((term) => shapes.countQuads(null, SH + term, null, null)))
    throw new Error(`${baseIRI} uses constraints outside SHACL Core.`);
  const validator = new SHACLValidator(shapes);
  if (targeted && !hasTargets(validator))
    throw new Error(`${baseIRI} has no active, targeted SHACL constraints.`);
  return { validator, shapes };
}

const hasTargets = (validator) =>
  validator.shapesGraph.shapesWithTarget.some((shape) => !shape.deactivated);

async function readShapes(source) {
  if (/^https?:\/\//i.test(source)) {
    const response = await fetch(source, {
      headers: { Accept: 'text/turtle' },
      credentials: 'omit',
    });
    if (!response.ok) throw new Error(`Reading ${source} returned HTTP ${response.status}.`);
    return shapesValidator(turtle(await response.text(), response.url), response.url);
  }
  const base = pathToFileURL(source).href;
  return shapesValidator(turtle(await readFile(source, 'utf8'), base), base);
}

// The SDK names IRIs and blank nodes "iri" and "blank". An MCP export uses
// the SPARQL Results JSON spellings "uri", "bnode" and "xml:lang".
function rdfTerm(binding) {
  const { type, value, datatype } = binding ?? {};
  if (typeof value === 'string') {
    const keys = Object.keys(binding);
    if (keys.length === 2) {
      if ((type === 'iri' || type === 'uri') && IRI.test(value)) return DataFactory.namedNode(value);
      if ((type === 'blank' || type === 'bnode') && value) return DataFactory.blankNode(value);
      if (type === 'literal') return DataFactory.literal(value);
    }
    if (type === 'literal' && keys.length === 3) {
      const lang = binding.language ?? binding['xml:lang'];
      if (typeof lang === 'string' && /^[a-z]{1,8}(-[a-z\d]{1,8})*$/i.test(lang))
        return DataFactory.literal(value, lang);
      if (typeof datatype === 'string' && IRI.test(datatype))
        return DataFactory.literal(value, DataFactory.namedNode(datatype));
    }
  }
  throw new Error('Invalid or unsupported RDF term in the context query result.');
}

function selectGraph(variables, rows) {
  if (
    !Array.isArray(variables) || variables.length !== 3 ||
    !['s', 'p', 'o'].every((name) => variables.includes(name)) || !Array.isArray(rows)
  )
    throw new Error('Expected the complete SPARQL Results JSON for SELECT ?s ?p ?o.');
  const graph = new Store();
  for (const row of rows) {
    const subject = rdfTerm(row?.s);
    const predicate = rdfTerm(row?.p);
    if (subject.termType === 'Literal' || predicate.termType !== 'NamedNode')
      throw new Error('Invalid subject or predicate in the context query result.');
    graph.addQuad(subject, predicate, rdfTerm(row.o));
  }
  return graph;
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
  const result = await view.sparql.select('SELECT ?s ?p ?o WHERE { ?s ?p ?o }');
  const { variables, rows } = okBody(result, 'Reading the public context');
  return selectGraph(variables, rows);
}

async function fileGraph(path) {
  const text = await readFile(path, 'utf8');
  if (/\.ttl$/i.test(path)) return turtle(text, pathToFileURL(path).href);
  if (/\.(srj|json)$/i.test(path)) {
    const result = JSON.parse(text);
    return selectGraph(result?.head?.vars, result?.results?.bindings);
  }
  throw new Error('Use a Turtle file (.ttl) or a SPARQL Results JSON export (.srj).');
}

async function validateGraph({ validator, shapes }, graph, { language = 'en', targeted = true } = {}) {
  if (graph.size === 0)
    throw new Error('The context or export is empty. No data was checked.');
  const report = await validator.validate(graph);
  if (!report.conforms)
    throw new Error(report.results.map((result) => explain(result, shapes, language)).join('\n'));
  if (!targeted) return 0;
  const focusNodes = validator.factory.termMap();
  for (const shape of validator.shapesGraph.shapesWithTarget) {
    if (shape.deactivated) continue;
    for (const node of shape.getTargetNodes(validator.$data)) focusNodes.set(node, true);
  }
  if (focusNodes.size === 0)
    throw new Error('No data matched an active SHACL target. Check the context and the record types.');
  return focusNodes.size;
}

/**
 * Checks an app's data contract in apps/<id>/data offline: the three files,
 * what the shapes say about the app, and the examples against the shapes.
 * Reports name the shapes in `language`, the owner's. Returns the number of
 * distinct examples checked against the app's own targeted shapes: none for
 * an app that only uses shapes another app publishes.
 */
export async function checkContract(dir, { languages, language = 'en' }) {
  const files = readContract(dir);
  const base = (file) => pathToFileURL(join(dir, file)).href;
  const parse = (file) => {
    try {
      return turtle(files[file].toString('utf8'), base(file));
    } catch (error) {
      throw new Error(`${file} is not valid Turtle: ${error.message}`, { cause: error });
    }
  };
  const checked = shapesValidator(parse(SHAPES_FILE), base(SHAPES_FILE), { targeted: false });
  const problems = contractProblems(checked.shapes, base(SHAPES_FILE), { languages });
  if (problems.length > 0) throw new Error(problems.join('\n'));
  // Only a contract that uses no shape of its own has nothing to target.
  const { reads, writes } = contractUse(checked.shapes, base(SHAPES_FILE));
  const own = [...reads, ...writes].some((iri) => iri.split('#')[0] === base(SHAPES_FILE));
  const targeted = hasTargets(checked.validator);
  if (own && !targeted)
    throw new Error(
      `${SHAPES_FILE}: no shape of the app has an active target, so the examples would check nothing; give each of the app's own types a sh:targetClass`,
    );
  const examples = parse(EXAMPLES_FILE);
  try {
    return await validateGraph(checked, examples, { language, targeted });
  } catch (error) {
    throw new Error(`${EXAMPLES_FILE} does not match ${SHAPES_FILE}:\n${error.message}`, { cause: error });
  }
}

/** Returns the number of distinct focus nodes checked against active shapes. */
export async function checkContent(source, { data, pod, context, language }) {
  const localFile = data && pod === undefined && context === undefined;
  const publicContext = pod && context && data === undefined;
  if (!source || (!localFile && !publicContext)) throw new Error(USAGE);
  const validator = await readShapes(source);
  const graph = data ? await fileGraph(data) : await publicGraph(pod, context);
  return validateGraph(validator, graph, { language });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values, positionals } = parseArgs({
      args: scriptArgs(),
      allowPositionals: true,
      options: {
        data: { type: 'string' },
        pod: { type: 'string' },
        context: { type: 'string' },
        language: { type: 'string' },
      },
    });
    if (positionals.length !== 1) throw new Error(USAGE);
    const count = await checkContent(positionals[0], values);
    console.log(`Content conforms (${count} focus ${count === 1 ? 'node' : 'nodes'} checked).`);
  } catch (error) {
    console.error(`check-content: ${error.message}`);
    process.exitCode = 1;
  }
}
