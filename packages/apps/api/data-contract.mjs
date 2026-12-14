// @sempods/apps/data-contract: compares an app's fields() definitions with
// its data contract, data/shapes.ttl, by validating sample records with a
// SHACL engine. An app's test imports its definitions and calls it; runs in
// Node, inside the test runner.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DataFactory, Store } from 'n3';
import SHACLValidator from 'rdf-validate-shacl';
import { contractUse, RDF_TYPE, SH, shown, turtle } from '../scripts/lib/data-contract.mjs';
import { explained } from '../scripts/lib/shacl-report.mjs';

const XSD = 'http://www.w3.org/2001/XMLSchema#';
const CALLS_FIELDS = /\bfields\s*\(/;

/**
 * The modules below `src` that define fields(): `modules` are the .ts files
 * a test imports, `components` the .tsx files that should not define any.
 * Tests, generated files and src/examples/, the skeleton's optional layouts,
 * are left out.
 */
export function fieldModules(src) {
  const modules = [];
  const components = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!['examples', 'node_modules'].includes(entry.name)) visit(path);
        continue;
      }
      if (!/\.tsx?$/.test(entry.name) || /\.(test|generated|d)\.tsx?$/.test(entry.name)) continue;
      if (!CALLS_FIELDS.test(readFileSync(path, 'utf8'))) continue;
      if (entry.name.endsWith('.tsx'))
        components.push(relative(src, path).split(sep).join('/'));
      else modules.push(path);
    }
  };
  visit(src);
  return { modules: modules.sort(), components: components.sort() };
}

const XSD_DATE = `${XSD}date`;
const XSD_DATE_TIME = `${XSD}dateTime`;
const SAMPLE = 'https://pod.example.org/sample/';
const { blankNode, literal, namedNode, quad } = DataFactory;

// Parameters on what a value says rather than on its form. fields() does not
// fix what a person types, so a sample value cannot answer them; only a
// flag's two IRIs and empty text are values fields() writes itself. For a
// link, the class and shape of the linked record are content too: that
// record is not part of a sample.
const CONTENT = ['in', 'hasValue', 'pattern', 'flags', 'minLength', 'maxLength', 'minInclusive',
  'maxInclusive', 'minExclusive', 'maxExclusive', 'equals', 'disjoint', 'lessThan',
  'lessThanOrEquals'].map((name) => `${SH}${name}`);
const LINK_CONTENT = [...CONTENT, `${SH}class`, `${SH}node`];
const TARGETS = ['targetClass', 'targetNode', 'targetSubjectsOf', 'targetObjectsOf'].map((name) => `${SH}${name}`);
// What a broader qualified value shape makes too strict: more values match
// it, so an upper bound or disjointness from its siblings may fail where the
// full shape passes. A lower bound only gets easier and stays.
const QUALIFIED_UPPER = ['qualifiedMaxCount', 'qualifiedValueShapesDisjoint'].map((name) => `${SH}${name}`);
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';

/** The items of an RDF list. */
function list(store, node) {
  const items = [];
  while (node && node.value !== `${RDF}nil`) {
    const item = store.getObjects(node, `${RDF}first`, null)[0];
    if (!item) break;
    items.push(item);
    node = store.getObjects(node, `${RDF}rest`, null)[0];
  }
  return items;
}

/** A new RDF list of `items` in `graph`. */
function rdfList(graph, items) {
  let head = namedNode(`${RDF}nil`);
  for (const item of [...items].reverse()) {
    const node = blankNode();
    graph.addQuad(quad(node, namedNode(`${RDF}first`), item));
    graph.addQuad(quad(node, namedNode(`${RDF}rest`), head));
    head = node;
  }
  return head;
}

/**
 * Removes the content parameters of `shape` in `graph`, and of every shape
 * it nests through sh:node, sh:property, sh:qualifiedValueShape, sh:and,
 * sh:or, sh:xone and sh:not, the only ways SHACL Core nests shapes. Nested
 * shapes are replaced by copies, so a shape used elsewhere stays as it is.
 * Says whether it removed anything. Without content rules, sh:xone
 * alternatives may all match, so it becomes sh:or; sh:not would then reject
 * values the full shape accepts, so it goes, as do the upper bound and
 * disjointness of a qualified value shape; its lower bound stays.
 */
function withoutContent(graph, shape, link, copies = new Map()) {
  let removed = false;
  for (const parameter of link ? LINK_CONTENT : CONTENT) {
    const quads = graph.getQuads(shape, parameter, null, null);
    if (quads.length) graph.removeQuads(quads);
    removed ||= quads.length > 0;
  }
  // A copy of a nested shape without its targets, stripped in turn.
  const nested = (term) => {
    if (copies.has(term.value)) return copies.get(term.value);
    const entry = { copy: blankNode(), changed: false };
    copies.set(term.value, entry);
    for (const { predicate, object } of graph.getQuads(term, null, null, null))
      if (!TARGETS.includes(predicate.value)) graph.addQuad(quad(entry.copy, predicate, object));
    entry.changed = withoutContent(graph, entry.copy, link, copies);
    return entry;
  };
  const at = (key) => namedNode(`${SH}${key}`);
  for (const key of ['node', 'property', 'not', 'qualifiedValueShape'])
    for (const target of graph.getObjects(shape, at(key), null)) {
      const { copy, changed } = nested(target);
      graph.removeQuad(quad(shape, at(key), target));
      removed ||= changed;
      if (changed && key === 'qualifiedValueShape')
        for (const parameter of QUALIFIED_UPPER) graph.removeQuads(graph.getQuads(shape, parameter, null, null));
      if (!(changed && key === 'not')) graph.addQuad(quad(shape, at(key), copy));
    }
  for (const key of ['and', 'or', 'xone'])
    for (const members of graph.getObjects(shape, at(key), null)) {
      const entries = list(graph, members).map(nested);
      const changed = entries.some((entry) => entry.changed);
      graph.removeQuad(quad(shape, at(key), members));
      graph.addQuad(quad(shape, at(changed && key === 'xone' ? 'or' : key), rdfList(graph, entries.map((entry) => entry.copy))));
      removed ||= changed;
    }
  return removed;
}

const isDeactivated = (store, shape) =>
  store.getObjects(shape, `${SH}deactivated`, null).some((term) => term.value === 'true');

/** Whether the app writes a value for `field` whenever it saves a record. */
const alwaysWritten = (field) =>
  field.kind === 'flag' ? field.absent === undefined
    : field.kind === 'iri' ? true
      : !field.optional && !(field.kind === 'text' && field.empty === 'allow');

/** Whether `field` holds one value (per language for tagged text). */
const single = (field) => field.kind !== 'text' || field.language === null;

/**
 * One value fields() may write for `field`: `variant` 0 is the ordinary
 * one, 1 the other form (a flag off, an instant for orDateTime, empty text
 * where allowed), 2 a second, different value for the probe of one value.
 */
function sampleValue(key, field, variant) {
  const text = (value) => (field.language === null ? literal(value) : literal(value, field.language));
  switch (field.kind) {
    case 'text':
      return text(variant === 1 && field.empty === 'allow' ? '' : variant === 2 ? 'Another sample' : 'Sample');
    case 'flag':
      return namedNode(variant === 1 ? field.off : variant === 2 ? field.off : field.on);
    case 'iri':
      return namedNode(`${SAMPLE}linked/${encodeURIComponent(key)}${variant === 2 ? '-2' : ''}`);
    case 'dateTime':
      return literal(variant === 2 ? '2026-10-06T09:30:00+02:00' : '2026-10-05T09:30:00+02:00', namedNode(XSD_DATE_TIME));
    case 'date':
      return variant === 1 && field.orDateTime
        ? literal('2026-10-05T09:30:00+02:00', namedNode(XSD_DATE_TIME))
        : literal(variant === 2 ? '2026-10-06' : '2026-10-05', namedNode(XSD_DATE));
  }
}

/**
 * Compares `definitions`, fields() definitions by a name for messages, with
 * the active shapes of `shapesFile` for the same rdf:type: a shape that
 * targets the type (sh:targetClass) or, for a type the app shares with
 * others and reaches through sh:node, a node shape with that sh:class.
 *
 * Each field's predicate must be the path of an active property shape there.
 * The rest is left to a SHACL engine: records as fields() writes them (every
 * field, the other forms of each field, only the fields always written) must
 * conform, and records that break what fields() promises (a missing required
 * value, empty text where it is rejected, a second value) must not. Only the
 * paths the definition covers count, and constraints on what a person types,
 * such as sh:pattern or the class of a linked record, are not compared.
 * `problems` lists what disagrees. `notCovered` lists the shapes' predicates
 * that no definition covers, such as multi-valued ones written as JSON-LD,
 * and definitions of a type only another app's shape describes; they are not
 * checked.
 */
export async function compareFields(definitions, shapesFile) {
  const base = pathToFileURL(shapesFile).href;
  const store = turtle(readFileSync(shapesFile, 'utf8'), base);
  const active = store
    .getSubjects(RDF_TYPE, `${SH}NodeShape`, null)
    .filter((shape) => !isDeactivated(store, shape));
  const shapesFor = (type) =>
    active.filter(
      (shape) =>
        store.countQuads(shape, `${SH}targetClass`, type, null) > 0 ||
        store.countQuads(shape, `${SH}class`, type, null) > 0,
    );
  // The predicates of the active property shapes of `shapes`.
  const predicates = (shapes) =>
    new Set(
      shapes.flatMap((shape) =>
        store
          .getObjects(shape, `${SH}property`, null)
          .filter((property) => !isDeactivated(store, property))
          .map((property) => store.getObjects(property, `${SH}path`, null)[0])
          .filter((path) => path?.termType === 'NamedNode')
          .map((path) => path.value),
      ),
    );
  const { reads, writes } = contractUse(store, base);
  const external = [...reads, ...writes].some((iri) => iri.split('#')[0] !== base);
  const problems = [];
  const notCovered = [];
  const covered = new Map();
  for (const [name, definition] of Object.entries(definitions)) {
    if (!definition?.fields) {
      problems.push(`${name} is not a fields() definition`);
      continue;
    }
    if (!definition.type) {
      problems.push(`${name} declares no type: add { type } to fields() so it can be compared with the data contract`);
      continue;
    }
    const shapes = shapesFor(definition.type);
    if (shapes.length === 0) {
      // Another app's shape may describe it; the comparison reads only this
      // app's shapes.
      if (external) notCovered.push(`${name}: ${definition.type} has no shape here; the app uses shapes of other apps, which are not compared`);
      else problems.push(`${name}: no active shape in data/shapes.ttl describes ${definition.type}`);
      continue;
    }
    const inShape = predicates(shapes);
    const seen = covered.get(definition.type) ?? new Set();
    covered.set(definition.type, seen);
    const fields = Object.entries(definition.fields);
    for (const [key, field] of fields) {
      seen.add(field.predicate);
      if (!inShape.has(field.predicate))
        problems.push(`${name}.${key}: ${field.predicate} is not in the shape for ${definition.type}`);
    }
    const instants = Object.entries(definition.timestamps ?? {})
      .map(([instant, list]) => [instant, list[0]])
      .filter(([, predicate]) => predicate);
    for (const [instant, predicate] of instants) {
      seen.add(predicate);
      if (!inShape.has(predicate))
        problems.push(`${name}: the ${instant} instant ${predicate} is not in the shape for ${definition.type}`);
    }
    problems.push(...(await probe(store, shapes, name, definition, fields, instants, inShape)));
  }
  for (const [type, seen] of covered)
    for (const shape of shapesFor(type))
      for (const predicate of predicates([shape]))
        if (!seen.has(predicate))
          notCovered.push(`${shown(shape.value, base)} ${predicate}`);
  return { problems: [...new Set(problems)], notCovered: [...new Set(notCovered)] };
}

/**
 * Validates sample records of `definition` against `shapes` and lists what
 * the results say about the fields.
 */
async function probe(store, shapes, name, definition, fields, instants, inShape) {
  const data = new Store();
  const samples = [];
  const sample = (label, values, expect) => {
    const subject = namedNode(`${SAMPLE}${samples.length}`);
    data.addQuad(quad(subject, namedNode(RDF_TYPE), namedNode(definition.type)));
    for (const [predicate, object] of values)
      data.addQuad(quad(subject, namedNode(predicate), object));
    samples.push({ subject, label, expect });
  };
  const stamps = instants.map(([, predicate]) => [predicate, sampleValue('', { kind: 'dateTime' }, 0)]);
  const record = (variant, keep = () => true) => [
    ...fields.filter(([, field]) => keep(field)).map(([key, field]) => [field.predicate, sampleValue(key, field, variant)]),
    ...stamps,
  ];
  sample('a record with every field', record(0));
  sample("a record with each field's other form: flag off, instant, empty text", record(1));
  sample('a record with only the fields always written', record(0, alwaysWritten));
  for (const [key, field] of fields) {
    if (!inShape.has(field.predicate)) continue;
    const at = `${name}.${key} (${field.predicate})`;
    if (alwaysWritten(field))
      sample(null, record(0).filter(([predicate]) => predicate !== field.predicate), {
        path: field.predicate,
        problem: `${at} is required in fields() but optional in the shape: add sh:minCount 1`,
      });
    if (field.kind === 'text' && field.empty !== 'allow')
      sample(null, [...record(0, (other) => other !== field), [field.predicate, field.language === null ? literal('') : literal('', field.language)]], {
        path: field.predicate,
        problem: `${at} rejects empty text in fields(): add sh:minLength 1`,
      });
    sample(null, [...record(0), [field.predicate, sampleValue(key, field, 2)]], {
      path: field.predicate,
      problem: single(field)
        ? `${at} holds one value in fields(): add sh:maxCount 1`
        : `${at} holds one value per language in fields(): add sh:uniqueLang true`,
    });
  }

  // The shapes, applied to every sample also where they reach the type
  // through sh:class rather than sh:targetClass.
  const graph = new Store([...store]);
  for (const shape of shapes)
    for (const { subject } of samples) graph.addQuad(quad(shape, namedNode(`${SH}targetNode`), subject));
  // A copy without the content rules on the values a person chooses: text,
  // days, instants and links. Flags keep theirs.
  const chosen = new Map([
    ...fields.filter(([, field]) => field.kind !== 'flag').map(([, field]) => [field.predicate, field.kind === 'iri']),
    ...instants.map(([, predicate]) => [predicate, false]),
  ]);
  const form = new Store([...graph]);
  for (const shape of shapes)
    for (const property of form.getObjects(shape, `${SH}property`, null)) {
      const path = form.getObjects(property, `${SH}path`, null)[0]?.value;
      if (chosen.has(path)) withoutContent(form, property, chosen.get(path));
    }

  // The form of every value counts; the content rules only for empty text,
  // the one chosen value fields() itself may write: a result on "", or a
  // result without a value, such as a qualified count, that the record with
  // every field, which has no empty text, does not have.
  const paths = new Set([...fields.map(([, field]) => field.predicate), ...instants.map(([, predicate]) => predicate)]);
  const onPath = (result) => result.path?.termType === 'NamedNode' && paths.has(result.path.value);
  const empty = (result) => result.value?.termType === 'Literal' && result.value.value === '';
  const full = (await new SHACLValidator(graph).validate(data)).results.filter(onPath);
  const key = (result) =>
    [result.path.value, result.sourceShape?.value, result.sourceConstraintComponent?.value].join(' ');
  const everyField = new Set(full.filter((result) => result.focusNode?.value === samples[0].subject.value).map(key));
  const results = [
    ...(await new SHACLValidator(form).validate(data)).results.filter(onPath),
    ...full.filter((result) => empty(result) || (!result.value && !everyField.has(key(result)))),
  ];
  const bySubject = new Map(samples.map((item) => [item.subject.value, []]));
  for (const result of results) bySubject.get(result.focusNode?.value)?.push(result);

  // The field keys, and instants, by predicate.
  const keys = new Map();
  for (const [key, predicate] of [...fields.map(([key, field]) => [key, field.predicate]), ...instants])
    keys.set(predicate, [...(keys.get(predicate) ?? []), key]);
  const problems = new Map();
  const failing = new Set();
  for (const item of samples.filter((each) => each.label))
    for (const result of bySubject.get(item.subject.value)) {
      const path = result.path.value;
      const { reason } = explained(result, graph, 'en');
      failing.add(path);
      const at = `${name}.${keys.get(path).join('/')} (${path})`;
      if (!problems.has(`${at} ${reason}`)) problems.set(`${at} ${reason}`, `${at} ${reason}, in ${item.label}`);
    }
  for (const item of samples.filter((each) => !each.label)) {
    const { path, problem } = item.expect;
    if (!failing.has(path) && !bySubject.get(item.subject.value).some((result) => result.path.value === path))
      problems.set(problem, problem);
  }
  return [...problems.values()];
}
