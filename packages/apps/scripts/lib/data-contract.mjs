// An app's data contract: apps/<id>/data/ with SHACL shapes, synthetic
// examples and a guidance for other builders. Every app has one; build-site
// publishes it unchanged under /<id>/data/ and links it from app.jsonld. The
// shapes graph also says which shapes the app reads and writes, with the
// terms of the sempods apps vocabulary (vocabulary/ns.ttl) and the app
// written as <../>: the app's address beside its data folder.
import {
  constants,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import { Parser, Store } from 'n3';

export const SHAPES_FILE = 'data/shapes.ttl';
export const EXAMPLES_FILE = 'data/examples.ttl';
export const GUIDANCE_FILE = 'data/guidance.md';
export const CONTRACT_RESOURCES = [
  { file: SHAPES_FILE, role: 'validation', type: 'text/turtle' },
  { file: EXAMPLES_FILE, role: 'example', type: 'text/turtle' },
  { file: GUIDANCE_FILE, role: 'guidance', type: 'text/markdown' },
];

export const APPS_NS = 'https://apps.sempods.org/ns#';
export const READS_SHAPE = `${APPS_NS}readsShape`;
export const WRITES_SHAPE = `${APPS_NS}writesShape`;
export const SH = 'http://www.w3.org/ns/shacl#';
export const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
export const VERSION_INFO = 'http://www.w3.org/2002/07/owl#versionInfo';

// Where the workflow explains the contract, as check names it.
const HOW = 'see “Describe the data contract” in the app workflow';

/** Parses Turtle with `baseIRI` into a store. */
export function turtle(text, baseIRI) {
  return new Store(new Parser({ format: 'text/turtle', baseIRI }).parse(text));
}

export function readContract(dir) {
  const data = join(dir, 'data');
  const missing = `${dir} has no data contract. Every app describes the data it reads and writes in data/shapes.ttl, data/examples.ttl and data/guidance.md; ${HOW}.`;
  if (!lstatSync(data, { throwIfNoEntry: false })?.isDirectory())
    throw new Error(missing);
  const entries = readdirSync(data, { withFileTypes: true });
  const flag = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const files = {};
  for (const { file } of CONTRACT_RESOURCES) {
    const path = join(dir, file);
    const invalid = `${path} must be a non-empty regular file of the public data contract; ${HOW}.`;
    if (!entries.some((entry) => entry.name === basename(file) && entry.isFile()))
      throw new Error(invalid);
    const bytes = readFileSync(path, { flag });
    if (!bytes.toString('utf8').trim()) throw new Error(invalid);
    files[file] = bytes;
  }
  return files;
}

// Publish the very bytes the descriptions and reading profile came from.
export function publishContract(out, files) {
  const destination = join(out, 'data');
  if (lstatSync(destination, { throwIfNoEntry: false })?.isSymbolicLink())
    throw new Error(`${destination} must be a directory in the built app.`);
  mkdirSync(destination, { recursive: true });
  for (const [file, bytes] of Object.entries(files)) {
    try {
      writeFileSync(join(out, file), bytes, { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      throw new Error(`The app already builds ${file}. Remove the duplicate from its public assets so the data contract can publish that file.`, { cause: error });
    }
  }
}

const withoutFragment = (iri) => iri.split('#')[0];

/** An IRI as the owner's assistant writes it in shapes.ttl: <#Name> for a local one. */
export function shown(iri, base) {
  if (iri === withoutFragment(base)) return '<>';
  if (iri === new URL('../', base).href) return '<../>';
  return withoutFragment(iri) === withoutFragment(base) && iri.includes('#')
    ? `<#${iri.split('#')[1]}>`
    : `<${iri}>`;
}

/** The node shapes of a shapes graph, as IRIs or blank node labels. */
const nodeShapes = (store) =>
  store.getSubjects(RDF_TYPE, `${SH}NodeShape`, null);

const isTrue = (store, subject, predicate) =>
  store.getObjects(subject, predicate, null).some((term) => term.value === 'true');

const TARGETS = ['targetClass', 'targetNode', 'targetSubjectsOf', 'targetObjectsOf'];

/**
 * What the shapes graph at `base` says about its app: the version, and the
 * shapes it reads and writes, as absolute IRIs. A local shape is one of this
 * document; another app's published shape is named by its https address.
 */
export function contractUse(store, base) {
  const app = new URL('../', base).href;
  const objects = (predicate) =>
    store.getObjects(app, predicate, null).map((term) => term.value);
  const version = store.getObjects(base, VERSION_INFO, null);
  return {
    app,
    version: version.length === 1 && version[0].termType === 'Literal' ? version[0].value : undefined,
    reads: objects(READS_SHAPE),
    writes: objects(WRITES_SHAPE),
  };
}

const local = (iri, base) => withoutFragment(iri) === withoutFragment(base);

/**
 * Every problem of an app's shapes graph that validation does not find: the
 * version, which shapes the app reads and writes, staged and unused shapes,
 * and a name in each of `languages` for each shape the app uses.
 */
export function contractProblems(store, base, { languages }) {
  const problems = [];
  const use = contractUse(store, base);
  const where = SHAPES_FILE;
  if (use.version === undefined)
    problems.push(
      `${where} has no single version: add <> owl:versionInfo "1.0.0" . with the owl: prefix <http://www.w3.org/2002/07/owl#>`,
    );
  for (const predicate of [READS_SHAPE, WRITES_SHAPE])
    for (const subject of store.getSubjects(predicate, null, null))
      if (subject.value !== use.app)
        problems.push(
          `${where} names ${shown(subject.value, base)} as the app; write the app as <../>, the app's address beside its data folder`,
        );
  if (use.reads.length + use.writes.length === 0)
    problems.push(
      `${where} does not say which data the app uses: add <../> apps:readsShape <#Name> or apps:writesShape <#Name> for each shape, with the apps: prefix <${APPS_NS}>`,
    );
  const shapes = new Set(nodeShapes(store).map((term) => term.value));
  const used = new Set([...use.reads, ...use.writes]);
  for (const iri of used) {
    if (local(iri, base)) {
      if (!shapes.has(iri))
        problems.push(`${where}: the app uses ${shown(iri, base)}, which is not a sh:NodeShape in this file`);
      else if (isTrue(store, iri, `${SH}deactivated`))
        problems.push(
          `${where}: ${shown(iri, base)} is deactivated, so the app does not use it yet; remove it from apps:readsShape and apps:writesShape until the app's code reads or writes that data`,
        );
    } else if (!iri.startsWith('https://'))
      problems.push(
        `${where}: the app uses ${shown(iri, base)}; name a shape of this file as <#Name> or another app's published shape by its https address`,
      );
  }
  for (const shape of shapes) {
    const targeted = TARGETS.some((target) => store.countQuads(shape, `${SH}${target}`, null, null) > 0);
    if (targeted && !used.has(shape) && !isTrue(store, shape, `${SH}deactivated`))
      problems.push(
        `${where}: ${shown(shape, base)} has a target, but the app neither reads nor writes it; add it to apps:readsShape or apps:writesShape, or mark it sh:deactivated true while the app does not store that data yet`,
      );
  }
  // The app's page and the check's reports name the data in these languages.
  const named = (subject, what) => {
    const names = store.getObjects(subject, `${SH}name`, null);
    for (const language of languages)
      if (!names.some((name) => name.language === language))
        problems.push(`${where}: ${what} has no sh:name in ${language}; name it in every language the app is shown in`);
  };
  for (const shape of used) {
    if (!local(shape, base) || !shapes.has(shape)) continue;
    named(shape, shown(shape, base));
    for (const property of store.getObjects(shape, `${SH}property`, null)) {
      const path = store.getObjects(property, `${SH}path`, null)[0];
      const which = path?.termType === 'NamedNode' ? `the property <${path.value}>` : 'a property';
      named(property, `${which} of ${shown(shape, base)}`);
    }
  }
  return problems;
}

/**
 * A text of `subject` by `predicate` in `language`, else in English, else in
 * any language; undefined without one.
 */
export function textOf(store, subject, predicate, language) {
  const texts = store.getObjects(subject, predicate, null).filter((term) => term.termType === 'Literal');
  return (
    texts.find((term) => term.language === language) ??
    texts.find((term) => term.language === 'en') ??
    texts[0]
  )?.value;
}

/**
 * The data an app uses, for its page: each shape it reads or writes with its
 * names by language and whether it reads and writes it. A shape of another
 * app has no names here; the page names it by its address.
 */
export function dataUse(store, base, languages) {
  const { reads, writes } = contractUse(store, base);
  return [...new Set([...reads, ...writes])].map((iri) => {
    const name = {};
    for (const language of languages) {
      const text = store
        .getObjects(iri, `${SH}name`, null)
        .find((term) => term.language === language)?.value;
      if (text !== undefined) name[language] = text;
    }
    return { iri, name, reads: reads.includes(iri), writes: writes.includes(iri) };
  });
}
