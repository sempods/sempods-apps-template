// @sempods/apps/data-contract: compares an app's fields() definitions with
// its data contract, data/shapes.ttl. An app's test imports its definitions
// and calls it; runs in Node, inside the test runner.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { contractUse, RDF_TYPE, SH, shown, turtle } from '../scripts/lib/data-contract.mjs';

const XSD = 'http://www.w3.org/2001/XMLSchema#';
const LANG_STRING = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#langString';
const RDF_NIL = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#nil';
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

/** The items of an RDF list. */
function list(store, node) {
  const items = [];
  while (node && node.value !== RDF_NIL) {
    const item = store.getObjects(node, 'http://www.w3.org/1999/02/22-rdf-syntax-ns#first', null)[0];
    if (!item) break;
    items.push(item.value);
    node = store.getObjects(node, 'http://www.w3.org/1999/02/22-rdf-syntax-ns#rest', null)[0];
  }
  return items;
}

/**
 * Two sets of constraints on one predicate, as SHACL applies them: both
 * hold, so the stricter value of each wins.
 */
function both(a, b) {
  if (!a) return b;
  const meet = (x, y) => (x && y ? x.filter((value) => y.includes(value)) : (x ?? y));
  const lower = (x, y) => (x === undefined ? y : y === undefined ? x : Math.min(x, y));
  return {
    datatype: a.datatype ?? b.datatype,
    nodeKind: a.nodeKind ?? b.nodeKind,
    minCount: Math.max(a.minCount, b.minCount),
    maxCount: lower(a.maxCount, b.maxCount),
    minLength: Math.max(a.minLength, b.minLength),
    uniqueLang: a.uniqueLang || b.uniqueLang,
    // Each sh:languageIn holds on its own: a tag must match one range of each.
    languageIn: [...a.languageIn, ...b.languageIn],
    in: meet(a.in, b.in),
    class: a.class ?? b.class,
  };
}

/**
 * The constraints on each predicate of `shapes`, from every property shape
 * with that path, combined.
 */
function properties(store, shapes) {
  const result = new Map();
  for (const shape of shapes)
    for (const property of store.getObjects(shape, `${SH}property`, null)) {
      const path = store.getObjects(property, `${SH}path`, null)[0];
      // Only a predicate path can be a field's.
      if (path?.termType !== 'NamedNode') continue;
      const value = (key) => store.getObjects(property, `${SH}${key}`, null)[0];
      const number = (key) => (value(key) ? Number(value(key).value) : undefined);
      result.set(path.value, both(result.get(path.value), {
        datatype: value('datatype')?.value,
        nodeKind: value('nodeKind')?.value,
        minCount: number('minCount') ?? 0,
        maxCount: number('maxCount'),
        minLength: number('minLength') ?? 0,
        uniqueLang: value('uniqueLang')?.value === 'true',
        languageIn: value('languageIn') ? [list(store, value('languageIn'))] : [],
        in: value('in') && list(store, value('in')),
        class: value('class')?.value,
      }));
    }
  return result;
}

/**
 * Whether a language tag matches a basic language range, as SPARQL's
 * langMatches and so sh:languageIn compare them: case-insensitively, the
 * range itself or the range followed by a subtag, and "*" any tag.
 */
function matchesRange(tag, range) {
  const t = tag.toLowerCase();
  const r = range.toLowerCase();
  return r === '*' ? t !== '' : t === r || t.startsWith(`${r}-`);
}

const SINGLE = new Set(['flag', 'iri', 'date', 'dateTime']);

/** What a field implies that its property shape does not state. */
function fieldProblems(field, p) {
  const problems = [];
  const required =
    field.kind === 'flag' ? field.absent === undefined : field.kind === 'iri' ? true : !field.optional;
  if (required && p.minCount < 1)
    problems.push('is required in fields() but optional in the shape: add sh:minCount 1');
  if (!required && p.minCount > 0)
    problems.push('is optional in fields() but required in the shape: remove sh:minCount or make the field required');
  const single = SINGLE.has(field.kind) || (field.kind === 'text' && field.language === null);
  if (single && p.maxCount !== 1)
    problems.push('holds one value in fields(): add sh:maxCount 1');
  if (field.kind === 'text') {
    if (field.language === null) {
      if (p.datatype !== `${XSD}string`)
        problems.push('is untagged text in fields(): use sh:datatype xsd:string');
    } else {
      if (p.datatype !== LANG_STRING)
        problems.push(`is text tagged ${field.language} in fields(): use sh:datatype rdf:langString`);
      if (!p.languageIn.every((ranges) => ranges.some((range) => matchesRange(field.language, range))))
        problems.push(`is text tagged ${field.language} in fields(), which sh:languageIn does not allow`);
      if (p.maxCount !== 1 && !p.uniqueLang)
        problems.push('holds one value per language in fields(): add sh:uniqueLang true');
    }
    if (field.empty !== 'allow' && p.minLength < 1)
      problems.push('rejects empty text in fields(): add sh:minLength 1');
    if (field.empty === 'allow' && p.minLength > 0)
      problems.push('allows empty text in fields(), which sh:minLength forbids');
  }
  if (field.kind === 'date' && !field.orDateTime && p.datatype !== `${XSD}date`)
    problems.push('is a calendar day in fields(): use sh:datatype xsd:date');
  if (field.kind === 'date' && field.orDateTime && p.datatype !== undefined)
    problems.push('is a day or an instant in fields(): describe both instead of one sh:datatype, for example with sh:or');
  if (field.kind === 'dateTime' && p.datatype !== `${XSD}dateTime`)
    problems.push('is a point in time in fields(): use sh:datatype xsd:dateTime');
  if (field.kind === 'flag' || field.kind === 'iri') {
    if (p.nodeKind !== `${SH}IRI` && !p.class)
      problems.push('is a link in fields(): add sh:nodeKind sh:IRI');
  }
  if (field.kind === 'flag')
    for (const value of [field.on, field.off])
      if (p.in && !p.in.includes(value))
        problems.push(`can be ${value} in fields(), which sh:in does not list`);
  return problems;
}

/**
 * Compares `definitions`, fields() definitions by a name for messages, with
 * the active shapes of `shapesFile` for the same rdf:type: a shape that
 * targets the type (sh:targetClass) or, for a type the app shares with
 * others and reaches through sh:node, a node shape with that sh:class.
 * `problems` lists what disagrees: predicate, kind, optionality, language and
 * empty text. `notCovered` lists the shapes' predicates that no definition
 * covers, such as multi-valued ones written as JSON-LD, and definitions of a
 * type only another app's shape describes; they are not checked.
 */
export function compareFields(definitions, shapesFile) {
  const base = pathToFileURL(shapesFile).href;
  const store = turtle(readFileSync(shapesFile, 'utf8'), base);
  const active = store
    .getSubjects(RDF_TYPE, `${SH}NodeShape`, null)
    .filter((shape) => !store.getObjects(shape, `${SH}deactivated`, null).some((term) => term.value === 'true'));
  const shapesFor = (type) =>
    active.filter(
      (shape) =>
        store.countQuads(shape, `${SH}targetClass`, type, null) > 0 ||
        store.countQuads(shape, `${SH}class`, type, null) > 0,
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
    const props = properties(store, shapes);
    const seen = covered.get(definition.type) ?? new Set();
    covered.set(definition.type, seen);
    for (const [key, field] of Object.entries(definition.fields)) {
      seen.add(field.predicate);
      const p = props.get(field.predicate);
      if (!p) {
        problems.push(`${name}.${key}: ${field.predicate} is not in the shape for ${definition.type}`);
        continue;
      }
      for (const problem of fieldProblems(field, p))
        problems.push(`${name}.${key} (${field.predicate}) ${problem}`);
    }
    for (const [instant, predicates] of Object.entries(definition.timestamps ?? {})) {
      const predicate = predicates[0];
      if (!predicate) continue;
      seen.add(predicate);
      const p = props.get(predicate);
      if (!p || p.datatype !== `${XSD}dateTime`)
        problems.push(`${name}: the ${instant} instant ${predicate} needs a property with sh:datatype xsd:dateTime in the shape for ${definition.type}`);
    }
  }
  for (const [type, seen] of covered)
    for (const shape of shapesFor(type))
      for (const predicate of properties(store, [shape]).keys())
        if (!seen.has(predicate))
          notCovered.push(`${shown(shape.value, base)} ${predicate}`);
  return { problems, notCovered: [...new Set(notCovered)] };
}
