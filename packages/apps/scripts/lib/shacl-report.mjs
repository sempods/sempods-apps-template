// SHACL validation results in plain words: the record, the shape's and the
// property's sh:name in the owner's language, and what is wrong, rather than
// the IRI of the constraint component. check, check:content and the fields()
// comparison report with it.
import { RDF_TYPE, SH, textOf } from './data-contract.mjs';

const XSD = 'http://www.w3.org/2001/XMLSchema#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';

/** A value as Turtle writes it, with its language tag. */
const found = (term) =>
  term.termType === 'Literal'
    ? `${JSON.stringify(term.value)}${term.language ? `@${term.language}` : ''}`
    : term.termType === 'NamedNode' ? `<${term.value}>` : 'a blank node';

/** The last segment of an IRI, as a fallback name. */
const localName = (iri) => iri.replace(/^.*[#/]/, '') || iri;

// Datatypes in the words of a report.
const DATATYPES = {
  [`${XSD}string`]: 'text without a language tag',
  [`${RDF}langString`]: 'text with a language tag',
  [`${XSD}date`]: 'a calendar day such as 2026-10-05',
  [`${XSD}dateTime`]: 'a date and time with a time zone, such as 2026-10-05T09:30:00+02:00',
  [`${XSD}boolean`]: 'true or false',
  [`${XSD}integer`]: 'a whole number',
  [`${XSD}decimal`]: 'a decimal number',
};

/**
 * One validation result in plain words: the record, the shape's and the
 * property's sh:name in `language`, and what is wrong, rather than the IRI of
 * the SHACL constraint component.
 */
export function explain(result, shapes, language) {
  const { what, property, path, reason } = explained(result, shapes, language);
  return [
    `${result.focusNode?.value}${what ? ` (${what})` : ''}:`,
    property ? `${property}${path ? ` [${path}]` : ''}` : '',
    reason,
  ].filter(Boolean).join(' ');
}

/**
 * The parts of a result in words: the shape's name `what`, the property's
 * name and path, and the `reason` with the value found.
 */
export function explained(result, shapes, language) {
  const source = result.sourceShape;
  const name = (term) => textOf(shapes, term, `${SH}name`, language);
  const isNodeShape = source && shapes.countQuads(source, RDF_TYPE, `${SH}NodeShape`, null) > 0;
  const nodeShape = isNodeShape ? source : source && shapes.getSubjects(`${SH}property`, source, null)[0];
  const parameter = (key) => source && shapes.getObjects(source, `${SH}${key}`, null);
  const first = (key) => parameter(key)?.[0]?.value;
  const values = (key) => {
    // An RDF list, such as the values of sh:in or sh:languageIn.
    const items = [];
    let node = parameter(key)?.[0];
    while (node && node.value !== `${RDF}nil`) {
      const item = shapes.getObjects(node, `${RDF}first`, null)[0];
      if (!item) break;
      items.push(item.termType === 'Literal' ? item.value : name(item) ?? localName(item.value));
      node = shapes.getObjects(node, `${RDF}rest`, null)[0];
    }
    return items.join(', ');
  };
  const count = (n, one, many) => (n === '1' ? one : many.replace('{n}', n));
  const component = localName(result.sourceConstraintComponent?.value ?? '').replace(/ConstraintComponent$/, '');
  const reasons = {
    MinCount: () => count(first('minCount'), 'is missing', 'needs at least {n} values'),
    MaxCount: () => count(first('maxCount'), 'has more than one value', 'has more than {n} values'),
    Datatype: () => `must be ${DATATYPES[first('datatype')] ?? `of type ${localName(first('datatype'))}`}`,
    NodeKind: () => (first('nodeKind') === `${SH}IRI` ? 'must be a link (an IRI)' : first('nodeKind') === `${SH}Literal` ? 'must be a value, not a link' : `must be a ${localName(first('nodeKind'))}`),
    Class: () => `must point to a ${localName(first('class'))} described in the same data`,
    In: () => `must be one of: ${values('in')}`,
    Pattern: () => `does not match the pattern ${first('pattern')}`,
    MinLength: () => count(first('minLength'), 'must not be empty', 'needs at least {n} characters'),
    MaxLength: () => `is longer than ${first('maxLength')} characters`,
    LanguageIn: () => `must be in one of the languages ${values('languageIn')}`,
    UniqueLang: () => 'has more than one value in the same language',
    Node: () => {
      const node = parameter('node')?.[0];
      const named = node && name(node);
      return named || node?.termType !== 'BlankNode' ? `does not match ${named ?? localName(first('node'))}` : 'does not match its nested rules';
    },
    HasValue: () => `must include ${first('hasValue')}`,
    Closed: () => 'has a property this shape does not allow',
    QualifiedMinCount: () => count(first('qualifiedMinCount'), 'needs a value that matches its nested rules', 'needs at least {n} values that match its nested rules'),
    QualifiedMaxCount: () => `has more than ${first('qualifiedMaxCount')} values that match its nested rules`,
    Or: () => 'matches none of the allowed alternatives',
    Xone: () => 'must match exactly one of the alternatives',
    And: () => 'does not match all of the required rules',
    Not: () => 'matches a rule it must not match',
  };
  const reason =
    reasons[component]?.() ??
    (result.message.map((term) => term.value).join(' / ') || `fails ${component || 'a constraint'}`);
  const what = nodeShape ? name(nodeShape) ?? localName(nodeShape.value) : undefined;
  const path = result.path?.value;
  const property = isNodeShape || !source ? undefined : name(source) ?? (path && localName(path));
  const value = result.value ? ` (found: ${found(result.value)})` : '';
  return { what, property, path, reason: `${reason}${value}` };
}
