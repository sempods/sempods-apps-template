// Project only named, active reads. A shape used for writing or validation
// alone is never pulled in by following sh:node, a class or a shared path.
import { contractProblems, contractUse, RDF_TYPE, SH, SHAPES_FILE, shown, turtle } from './data-contract.mjs';
import { uiLanguages } from './texts.mjs';

/**
 * The app's shapes graph read with its published address as base. Throws
 * with what check reports when the contract is missing or does not say which
 * data the app uses.
 */
export function contractAt(files, app, origin, preview = false) {
  const address = origin + app.path + SHAPES_FILE;
  const text = files[SHAPES_FILE].toString('utf8');
  let shapes;
  try {
    shapes = turtle(text, address);
  } catch (error) {
    throw new Error(`apps/${app.id}/${SHAPES_FILE} is not valid Turtle: ${error.message}`, { cause: error });
  }
  const problems = contractProblems(shapes, address, { languages: uiLanguages(app) });
  if (problems.length > 0)
    throw new Error(`apps/${app.id}: ${problems.join('; ')}; run pnpm run check for details.`);
  const contract = contractUse(shapes, address);
  const sources = preview ? undefined : app.webMcp?.publicSources;
  let reading;
  if (sources?.some(({ profile }) => profile === 'self')) {
    try {
      reading = readingProfile(shapes, address, contract);
    } catch (error) {
      throw new Error(`apps/${app.id}: ${error.message}`, { cause: error });
    }
  }
  return { contract, shapes, shapesAddress: address, sources, reading };
}

export function readingProfile(graph, url, { version, reads }) {
  const objects = (subject, key) => graph.getObjects(subject, SH + key, null);
  const active = (subject) =>
    !objects(subject, 'deactivated').some(({ value }) => value === 'true' || value === '1');
  const iris = new Set(reads.filter((iri) =>
    iri.startsWith(url + '#') && graph.countQuads(iri, RDF_TYPE, SH + 'NodeShape', null) && active(iri),
  ));
  if (!version?.trim() || !iris.size)
    throw new Error('webMcp: the self profile needs a version and an active local apps:readsShape in data/shapes.ttl.');

  function labels(subject, key) {
    const texts = new Map();
    for (const term of objects(subject, key)) {
      if (term.termType !== 'Literal') continue;
      if (texts.has(term.language))
        throw new Error(`webMcp: use one sh:${key} per language on ${shown(subject.value ?? subject, url)}.`);
      // Multiline Turtle literals inherit the checkout's line endings.
      texts.set(term.language, term.value.replaceAll('\r\n', '\n'));
    }
    return Object.fromEntries(texts);
  }
  const describe = (term) => ({ name: labels(term, 'name'), description: labels(term, 'description') });
  const shapes = Array.from(iris, (iri) => {
    const fields = objects(iri, 'property').filter(active).map((field) => {
      const paths = objects(field, 'path');
      if (paths.length !== 1 || paths[0].termType !== 'NamedNode')
        throw new Error(`webMcp: ${shown(iri, url)} needs a single predicate IRI for each sh:path. Complex paths cannot be described in the reading profile.`);
      const nodes = objects(field, 'node').filter((term) => term.termType === 'NamedNode' && iris.has(term.value));
      if (nodes.length > 1)
        throw new Error(`webMcp: ambiguous sh:node for ${shown(iri, url)} <${paths[0].value}>.`);
      return { path: paths[0].value, ...(nodes.length === 1 && { node: nodes[0].value }), ...describe(field) };
    });
    const types = objects(iri, 'targetClass').filter((term) => term.termType === 'NamedNode').map((term) => term.value);
    return { iri, types, ...describe(iri), fields };
  });
  return { url, version, shapes };
}
