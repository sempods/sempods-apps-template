// Every app's data contract: the vocabulary of its read and write terms, what
// check requires of the shapes, the plain-language reports and the
// comparison of fields() definitions with the shapes.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { compareFields, fieldModules } from '../api/data-contract.mjs';
import { checkContract } from '../scripts/check-content.mjs';
import {
  APPS_NS,
  contractProblems,
  READS_SHAPE,
  turtle,
  WRITES_SHAPE,
} from '../scripts/lib/data-contract.mjs';
import { SKELETON, TOOLING } from '../scripts/lib/paths.mjs';
import { createApp } from '../scripts/new-app.mjs';
import { tempRepository } from './fixture.mjs';

const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const SH = 'http://www.w3.org/ns/shacl#';
const schema = 'https://schema.org/';
const PREFIXES = `@prefix apps: <${APPS_NS}> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix schema: <${schema}> .
@prefix sh: <${SH}> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
`;

describe('the sempods apps vocabulary', () => {
  const file = join(TOOLING, 'vocabulary', 'ns.ttl');
  const graph = turtle(readFileSync(file, 'utf8'), 'https://apps.sempods.org/ns');

  it('defines the read and write terms the tooling publishes', () => {
    for (const term of [READS_SHAPE, WRITES_SHAPE]) {
      assert.deepEqual(graph.getObjects(term, `${RDFS}domain`, null).map((t) => t.value), [`${schema}WebApplication`]);
      assert.deepEqual(graph.getObjects(term, `${RDFS}range`, null).map((t) => t.value), [`${SH}NodeShape`]);
      assert.deepEqual(graph.getObjects(term, `${RDFS}label`, null).map((t) => t.language).sort(), ['de', 'en']);
      assert.equal(graph.getObjects(term, `${RDFS}comment`, null).length, 1);
      assert.equal(graph.getObjects(term, `${RDFS}isDefinedBy`, null)[0].value, 'https://apps.sempods.org/ns');
    }
    // Only these two terms, in the namespace app.jsonld uses.
    const terms = graph.getSubjects(`${RDFS}isDefinedBy`, null, null).map((t) => t.value).sort();
    assert.deepEqual(terms, [READS_SHAPE, WRITES_SHAPE]);
  });

  it('states its stability rules and ships with the package', () => {
    const text = readFileSync(file, 'utf8');
    for (const rule of ['never changes', 'never narrowed', 'owl:deprecated'])
      assert.ok(text.includes(rule), rule);
    assert.ok(JSON.parse(readFileSync(join(TOOLING, 'package.json'), 'utf8')).files.includes('vocabulary/'));
  });
});

describe('what check requires of the shapes', () => {
  const base = 'file:///repo/apps/shelf/data/shapes.ttl';
  const problems = (text, languages = ['en', 'de']) =>
    contractProblems(turtle(`${PREFIXES}${text}`, base), base, { languages });
  const shape = (name, extra = '') => `<#${name}> a sh:NodeShape ; sh:targetClass schema:${name} ;
    sh:name "${name}"@en, "${name}"@de ${extra}.`;

  it('accepts a versioned contract that names the shapes the app reads and writes', () => {
    assert.deepEqual(
      problems(`<> owl:versionInfo "1.0.0" .
        <../> apps:readsShape <#Release>, <https://catalog.example.org/music/data/shapes.ttl#Album> ;
          apps:writesShape <#Copy> .
        ${shape('Release')} ${shape('Copy')}
        <#Artist> a sh:NodeShape ; sh:targetClass schema:Person ; sh:deactivated true .`),
      [],
    );
  });

  it('names what is missing in the terms the assistant writes', () => {
    const found = problems(`<> apps:readsShape <#Copy> .
      <../> apps:writesShape <#Gone>, <#Staged>, <urn:other> .
      ${shape('Copy')} ${shape('Release')}
      <#Staged> a sh:NodeShape ; sh:targetClass schema:Thing ; sh:deactivated true .`).join('\n');
    assert.match(found, /has no single version: add <> owl:versionInfo "1\.0\.0"/);
    assert.match(found, /names <> as the app; write the app as <\.\.\/>/);
    assert.match(found, /uses <#Gone>, which is not a sh:NodeShape in this file/);
    assert.match(found, /<#Staged> is deactivated, so the app does not use it yet/);
    assert.match(found, /uses <urn:other>; name a shape of this file as <#Name> or another app's published shape by its https address/);
    assert.match(found, /<#Copy> has a target, but the app neither reads nor writes it/);
    assert.match(found, /<#Release> has a target, but the app neither reads nor writes it/);
    assert.match(
      problems('<> owl:versionInfo "1" .').join(),
      /does not say which data the app uses: add <\.\.\/> apps:readsShape <#Name>/,
    );
  });

  it('needs a name in each language the app is shown in for each shape it uses', () => {
    const found = problems(`<> owl:versionInfo "1" . <../> apps:readsShape <#Copy> .
      <#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ; sh:name "Copy"@en ;
        sh:property [ sh:path schema:name ; sh:name "Title"@en, "Titel"@de ] .`);
    assert.deepEqual(found, ['data/shapes.ttl: <#Copy> has no sh:name in de; name it in every language the app is shown in']);
    assert.deepEqual(
      problems(`<> owl:versionInfo "1" . <../> apps:readsShape <#Copy> .
        <#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ; sh:name "Copy"@en ;
          sh:property [ sh:path schema:name ] .`, ['en']),
      ['data/shapes.ttl: the property <https://schema.org/name> of <#Copy> has no sh:name in en; name it in every language the app is shown in'],
    );
  });
});

describe('checking an app contract', () => {
  let dir;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sempods-contract-'));
    cpSync(join(SKELETON, 'data'), join(dir, 'data'), { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("validates the skeleton's examples against its shapes", async () => {
    assert.equal(await checkContract(dir, { languages: ['en', 'de'] }), 2);
  });

  it("reports invalid examples with the shapes' names in the owner's language", async () => {
    writeFileSync(
      join(dir, 'data/examples.ttl'),
      `${PREFIXES}<https://pod.example.org/notes/1> a schema:NoteDigitalDocument ;
        schema:name "Briefmarken"@de, "" ; schema:text <https://example.org/text> .
      <https://pod.example.org/notes/2> a schema:NoteDigitalDocument .`,
    );
    const error = await checkContract(dir, { languages: ['en', 'de'], language: 'de' }).catch((e) => e);
    const lines = error.message.split('\n');
    assert.equal(lines[0], 'data/examples.ttl does not match data/shapes.ttl:');
    assert.deepEqual(lines.slice(1).sort(), [
      'https://pod.example.org/notes/1 (Notiz): Text [https://schema.org/text] must be text without a language tag (found: <https://example.org/text>)',
      'https://pod.example.org/notes/1 (Notiz): Titel [https://schema.org/name] has more than one value',
      'https://pod.example.org/notes/1 (Notiz): Titel [https://schema.org/name] must be text without a language tag (found: "Briefmarken"@de)',
      'https://pod.example.org/notes/1 (Notiz): Titel [https://schema.org/name] must not be empty (found: "")',
      'https://pod.example.org/notes/2 (Notiz): Titel [https://schema.org/name] is missing',
    ]);
    assert.doesNotMatch(error.message, /ConstraintComponent/);
  });

  it('explains value lists, links, patterns and referenced records', async () => {
    writeFileSync(
      join(dir, 'data/shapes.ttl'),
      `${PREFIXES}<> owl:versionInfo "1" . <../> apps:writesShape <#Copy> .
      <#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ; sh:name "Copy"@en, "Exemplar"@de ;
        sh:property [ sh:path schema:format ; sh:name "Format"@en, "Format"@de ; sh:in (<#Vinyl> <#Cassette>) ],
          [ sh:path schema:owner ; sh:name "Owner"@en, "Besitzer"@de ; sh:nodeKind sh:IRI ; sh:node <#Owner> ],
          [ sh:path schema:release ; sh:name "Release"@en, "Veröffentlichung"@de ; sh:class schema:MusicRelease ],
          [ sh:path schema:purchaseDate ; sh:name "Bought"@en, "Gekauft"@de ; sh:pattern "^[0-9]{4}(-[0-9]{2})?$" ] .
      <#Owner> a sh:NodeShape ; sh:name "Owner"@en, "Besitzer"@de ;
        sh:property [ sh:path schema:name ; sh:minCount 1 ] .
      <#Vinyl> sh:name "Vinyl"@en, "Vinyl"@de .
      <#Cassette> sh:name "Cassette"@en, "Kassette"@de .`,
    );
    writeFileSync(
      join(dir, 'data/examples.ttl'),
      `${PREFIXES}<urn:copy> a schema:Copy ; schema:format <urn:cd> ; schema:owner <urn:me> ;
        schema:release <urn:release> ; schema:purchaseDate "May 2024" .`,
    );
    const error = await checkContract(dir, { languages: ['en', 'de'], language: 'de' }).catch((e) => e);
    assert.deepEqual(error.message.split('\n').slice(1).sort(), [
      'urn:copy (Exemplar): Besitzer [https://schema.org/owner] does not match Besitzer (found: <urn:me>)',
      'urn:copy (Exemplar): Format [https://schema.org/format] must be one of: Vinyl, Kassette (found: <urn:cd>)',
      'urn:copy (Exemplar): Gekauft [https://schema.org/purchaseDate] does not match the pattern ^[0-9]{4}(-[0-9]{2})?$ (found: "May 2024")',
      'urn:copy (Exemplar): Veröffentlichung [https://schema.org/release] must point to a MusicRelease described in the same data (found: <urn:release>)',
    ]);
  });

  it('refuses a contract whose own shapes have no target', async () => {
    writeFileSync(
      join(dir, 'data/shapes.ttl'),
      `${PREFIXES}<> owl:versionInfo "1" . <../> apps:writesShape <#Copy> .
      <#Copy> a sh:NodeShape ; sh:name "Copy"@en ;
        sh:property [ sh:path schema:name ; sh:name "Title"@en ; sh:minCount 1 ] .`,
    );
    await assert.rejects(
      checkContract(dir, { languages: ['en'] }),
      /no shape of the app has an active target, so the examples would check nothing/,
    );
  });

  it('names a missing contract and invalid Turtle', async () => {
    rmSync(join(dir, 'data'), { recursive: true });
    await assert.rejects(
      checkContract(dir, { languages: ['en'] }),
      /has no data contract\. Every app describes the data it reads and writes in data\/shapes\.ttl, data\/examples\.ttl and data\/guidance\.md/,
    );
    cpSync(join(SKELETON, 'data'), join(dir, 'data'), { recursive: true });
    writeFileSync(join(dir, 'data/examples.ttl'), '<a> <b> .');
    await assert.rejects(checkContract(dir, { languages: ['en'] }), { message: /^data\/examples\.ttl is not valid Turtle/ });
  });

  it('only parses the examples of an app that uses shapes of other apps', async () => {
    writeFileSync(
      join(dir, 'data/shapes.ttl'),
      `${PREFIXES}<> owl:versionInfo "1.0.0" .
      <../> apps:readsShape <https://journal.example.org/journal/data/shapes.ttl#Article> .`,
    );
    assert.equal(await checkContract(dir, { languages: ['en'] }), 0);
  });

  it('gives a new app a contract that passes', async () => {
    const root = tempRepository('sempods-contract-app-');
    try {
      createApp(root, { id: 'shelf', title: 'Record shelf', language: 'en' });
      const app = join(root, 'apps', 'shelf');
      assert.equal(await checkContract(app, { languages: ['en'] }), 2);
      const guidance = readFileSync(join(app, 'data/guidance.md'), 'utf8');
      assert.match(guidance, /^# Record shelf: data guidance$/m);
      assert.match(guidance, /check-content <address>\/shapes\.ttl/);
      assert.ok(readFileSync(join(app, 'src/contract.test.ts'), 'utf8').includes('@sempods/apps/data-contract'));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('follows the outline of the guidance in the skeleton and the reference', () => {
    const outline = [
      'Status and version',
      'Contexts and addresses',
      'Read and write',
      'Lifecycle',
      'Extension policy',
      'People and rights',
      'Language and order',
      'Changes and migration',
      'Check',
    ];
    for (const file of [
      join(SKELETON, 'data/guidance.md'),
      join(TOOLING, 'instructions/examples/articles/guidance.md'),
    ]) {
      const text = readFileSync(file, 'utf8');
      assert.deepEqual([...text.matchAll(/^## (.*)$/gm)].map((m) => m[1]), outline, file);
      assert.ok(text.split('\n').length <= 80, `${file} stays short`);
    }
  });
});

describe('fields() against the shapes', () => {
  let dir;
  let shapes;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sempods-fields-'));
    shapes = join(dir, 'shapes.ttl');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  // The parts of fields() definitions the comparison reads, as the SDK's
  // text(), flag(), iri(), date() and dateTime() set them.
  const text = (predicate, options = {}) => ({
    kind: 'text', predicate, language: null, empty: 'reject', optional: false, ...options,
  });
  const definition = (fields, type, extra = {}) => ({ fields, type, ...extra });

  it("finds the skeleton's notes as the contract describes them", async () => {
    const note = definition(
      { name: text(`${schema}name`, { trim: true }), text: text(`${schema}text`, { trim: true, optional: true }) },
      `${schema}NoteDigitalDocument`,
    );
    assert.deepEqual((await compareFields({ note }, join(SKELETON, 'data/shapes.ttl'))), { problems: [], notCovered: [] });
  });

  it('reports predicate, kind, optionality, language and empty text', async () => {
    writeFileSync(
      shapes,
      `${PREFIXES}@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
      <#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ;
        sh:property [ sh:path schema:name ; sh:datatype xsd:string ; sh:maxCount 1 ],
          [ sh:path schema:headline ; sh:datatype rdf:langString ; sh:languageIn ("en") ; sh:minLength 1 ],
          [ sh:path schema:status ; sh:nodeKind sh:IRI ; sh:minCount 1 ; sh:maxCount 1 ; sh:in (schema:A) ],
          [ sh:path schema:release ; sh:minCount 1 ; sh:maxCount 1 ],
          [ sh:path schema:purchaseDate ; sh:datatype xsd:dateTime ; sh:minCount 1 ; sh:maxCount 1 ],
          [ sh:path schema:note ; sh:datatype xsd:string ; sh:maxCount 1 ; sh:minLength 1 ; sh:minCount 1 ],
          [ sh:path schema:keywords ; sh:datatype xsd:string ] .`,
    );
    const copy = definition(
      {
        title: text(`${schema}name`),
        headline: text(`${schema}headline`, { language: 'de', optional: true }),
        status: { kind: 'flag', predicate: `${schema}status`, on: `${schema}A`, off: `${schema}B` },
        release: { kind: 'iri', predicate: `${schema}release` },
        bought: { kind: 'date', predicate: `${schema}purchaseDate`, optional: false },
        note: text(`${schema}note`, { optional: true }),
        missing: text(`${schema}price`, { optional: true }),
      },
      `${schema}Copy`,
      { timestamps: { created: [`${schema}dateCreated`], modified: [] } },
    );
    const { problems, notCovered } = (await compareFields({ 'src/copy.ts#copy': copy }, shapes));
    assert.deepEqual(problems, [
      'src/copy.ts#copy.missing: https://schema.org/price is not in the shape for https://schema.org/Copy',
      'src/copy.ts#copy: the created instant https://schema.org/dateCreated is not in the shape for https://schema.org/Copy',
      'src/copy.ts#copy.headline (https://schema.org/headline) must be in one of the languages en (found: "Sample"@de), in a record with every field',
      'src/copy.ts#copy.bought (https://schema.org/purchaseDate) must be a date and time with a time zone, such as 2026-10-05T09:30:00+02:00 (found: "2026-10-05"), in a record with every field',
      "src/copy.ts#copy.status (https://schema.org/status) must be one of: A (found: <https://schema.org/B>), in a record with each field's other form: flag off, instant, empty text",
      'src/copy.ts#copy.note (https://schema.org/note) is missing, in a record with only the fields always written',
      'src/copy.ts#copy.title (https://schema.org/name) is required in fields() but optional in the shape: add sh:minCount 1',
      'src/copy.ts#copy.title (https://schema.org/name) rejects empty text in fields(): add sh:minLength 1',
    ]);
    // A multi-valued property written as JSON-LD is listed, not checked.
    assert.deepEqual(notCovered, ['<#Copy> https://schema.org/keywords']);
  });

  it('combines property shapes on one predicate, in one shape or several', async () => {
    writeFileSync(
      shapes,
      `${PREFIXES}<#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ;
        sh:property [ sh:path schema:name ; sh:datatype xsd:string ; sh:minLength 1 ],
          [ sh:path schema:name ; sh:minCount 1 ; sh:maxCount 1 ] .
      <#Listed> a sh:NodeShape ; sh:targetClass schema:Copy ;
        sh:property [ sh:path schema:text ; sh:maxCount 1 ] .
      <#Text> a sh:NodeShape ; sh:targetClass schema:Copy ;
        sh:property [ sh:path schema:text ; sh:datatype xsd:string ; sh:minLength 1 ] .`,
    );
    const copy = definition(
      { name: text(`${schema}name`), text: text(`${schema}text`, { optional: true }) },
      `${schema}Copy`,
    );
    assert.deepEqual((await compareFields({ copy }, shapes)), { problems: [], notCovered: [] });
  });

  it('matches a tag against sh:languageIn as language ranges', async () => {
    writeFileSync(
      shapes,
      `${PREFIXES}@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
      <#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ;
        sh:property [ sh:path schema:headline ; sh:datatype rdf:langString ; sh:uniqueLang true ; sh:minLength 1 ;
          sh:languageIn ("EN" "de") ],
          [ sh:path schema:headline ; sh:languageIn ("en-GB" "fr") ] .`,
    );
    const headline = (language) =>
      definition({ headline: text(`${schema}headline`, { language, optional: true }) }, `${schema}Copy`);
    assert.deepEqual((await compareFields({ copy: headline('en-gb') }, shapes)).problems, []);
    // Each sh:languageIn holds: de passes the first, not the second.
    assert.deepEqual((await compareFields({ copy: headline('de') }, shapes)).problems, [
      'copy.headline (https://schema.org/headline) must be in one of the languages en-GB, fr (found: "Sample"@de), in a record with every field',
    ]);
    assert.deepEqual((await compareFields({ copy: headline('en') }, shapes)).problems, [
      'copy.headline (https://schema.org/headline) must be in one of the languages en-GB, fr (found: "Sample"@en), in a record with every field',
    ]);
  });

  it('expects a record that breaks fields() to fail the shape', async () => {
    writeFileSync(
      shapes,
      `${PREFIXES}@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
      <#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ;
        sh:property [ sh:path schema:name ; sh:datatype xsd:string ; sh:minCount 1 ; sh:minLength 1 ],
          [ sh:path schema:headline ; sh:datatype rdf:langString ; sh:minLength 1 ],
          [ sh:path schema:status ; sh:nodeKind sh:IRI ; sh:minCount 1 ; sh:maxCount 1 ; sh:in (schema:A schema:B) ] .`,
    );
    const copy = definition(
      {
        name: text(`${schema}name`),
        headline: text(`${schema}headline`, { language: 'en', optional: true }),
        status: { kind: 'flag', predicate: `${schema}status`, on: `${schema}A`, off: `${schema}B` },
      },
      `${schema}Copy`,
    );
    assert.deepEqual((await compareFields({ copy }, shapes)).problems, [
      'copy.name (https://schema.org/name) holds one value in fields(): add sh:maxCount 1',
      'copy.headline (https://schema.org/headline) holds one value per language in fields(): add sh:uniqueLang true',
    ]);
  });

  it('writes flags off, days as instants and empty text where fields() allows them', async () => {
    writeFileSync(
      shapes,
      `${PREFIXES}<#Task> a sh:NodeShape ; sh:targetClass schema:Action ;
        sh:property [ sh:path schema:actionStatus ; sh:in (schema:CompletedActionStatus schema:ActiveActionStatus) ;
            sh:minCount 1 ; sh:maxCount 1 ],
          [ sh:path schema:endTime ; sh:or ([ sh:datatype xsd:date ] [ sh:datatype xsd:dateTime ]) ; sh:maxCount 1 ],
          [ sh:path schema:description ; sh:datatype xsd:string ; sh:maxCount 1 ] .`,
    );
    const task = (fields) => definition(fields, `${schema}Action`);
    const done = { kind: 'flag', predicate: `${schema}actionStatus`, on: `${schema}CompletedActionStatus`, off: `${schema}ActiveActionStatus` };
    const due = { kind: 'date', predicate: `${schema}endTime`, optional: true, orDateTime: true };
    const notes = text(`${schema}description`, { optional: true, empty: 'allow' });
    assert.deepEqual((await compareFields({ task: task({ done, due, notes }) }, shapes)).problems, []);

    writeFileSync(
      shapes,
      `${PREFIXES}<#Task> a sh:NodeShape ; sh:targetClass schema:Action ;
        sh:property [ sh:path schema:actionStatus ; sh:in (schema:CompletedActionStatus) ; sh:minCount 1 ; sh:maxCount 1 ],
          [ sh:path schema:endTime ; sh:datatype xsd:date ; sh:maxCount 1 ],
          [ sh:path schema:description ; sh:datatype xsd:string ; sh:maxCount 1 ; sh:minLength 1 ] .`,
    );
    const other = "in a record with each field's other form: flag off, instant, empty text";
    assert.deepEqual((await compareFields({ task: task({ done: { ...done, absent: false }, due, notes }) }, shapes)).problems, [
      `task.done (https://schema.org/actionStatus) must be one of: CompletedActionStatus (found: <https://schema.org/ActiveActionStatus>), ${other}`,
      `task.due (https://schema.org/endTime) must be a calendar day such as 2026-10-05 (found: "2026-10-05T09:30:00+02:00"), ${other}`,
      `task.notes (https://schema.org/description) must not be empty (found: ""), ${other}`,
      // A flag with a value for absence may be left out.
      'task.done (https://schema.org/actionStatus) is missing, in a record with only the fields always written',
    ]);

    // Each form of a day-or-instant field must pass the shape's sh:or.
    writeFileSync(
      shapes,
      `${PREFIXES}<#Task> a sh:NodeShape ; sh:targetClass schema:Action ;
        sh:property [ sh:path schema:endTime ; sh:minCount 1 ; sh:maxCount 1 ; sh:or ([ sh:datatype xsd:string ]) ] .`,
    );
    assert.deepEqual((await compareFields({ task: task({ due: { ...due, optional: false } }) }, shapes)).problems, [
      'task.due (https://schema.org/endTime) matches none of the allowed alternatives (found: "2026-10-05"), in a record with every field',
      `task.due (https://schema.org/endTime) matches none of the allowed alternatives (found: "2026-10-05T09:30:00+02:00"), ${other}`,
    ]);
  });

  it('leaves what a person types and linked records to the app', async () => {
    writeFileSync(
      shapes,
      `${PREFIXES}<#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ; sh:closed true ;
        sh:ignoredProperties (<http://www.w3.org/1999/02/22-rdf-syntax-ns#type>) ;
        sh:property [ sh:path schema:isbn ; sh:datatype xsd:string ; sh:pattern "^[0-9X-]+$" ; sh:minCount 1 ;
            sh:maxCount 1 ; sh:minLength 10 ],
          [ sh:path schema:shelf ; sh:class schema:Place ; sh:nodeKind sh:IRI ; sh:minCount 1 ; sh:maxCount 1 ;
            sh:node [ sh:property [ sh:path schema:name ; sh:minCount 1 ] ] ] .`,
    );
    const copy = definition(
      { isbn: text(`${schema}isbn`), shelf: { kind: 'iri', predicate: `${schema}shelf` } },
      `${schema}Copy`,
    );
    assert.deepEqual((await compareFields({ copy }, shapes)).problems, []);
    // sh:closed still counts on the paths fields() writes.
    const extra = definition({ ...copy.fields, name: text(`${schema}name`) }, `${schema}Copy`);
    assert.deepEqual((await compareFields({ extra }, shapes)).problems, [
      'extra.name: https://schema.org/name is not in the shape for https://schema.org/Copy',
      'extra.name (https://schema.org/name) has a property this shape does not allow (found: "Sample"), in a record with every field',
    ]);
  });

  it('leaves content rules inside sh:or, sh:xone and sh:not to the app, but not the form', async () => {
    writeFileSync(
      shapes,
      `${PREFIXES}<#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ;
        sh:property [ sh:path schema:identifier ; sh:datatype xsd:string ; sh:minCount 1 ; sh:maxCount 1 ;
            sh:or ([ sh:pattern "^ISBN" ] [ sh:pattern "^ISSN" ]) ],
          [ sh:path schema:sku ; sh:datatype xsd:string ; sh:maxCount 1 ;
            sh:xone ([ sh:pattern "^A" ] [ sh:pattern "^B" ]) ; sh:not [ sh:pattern "^X" ] ],
          [ sh:path schema:version ; sh:maxCount 1 ;
            sh:or ([ sh:datatype xsd:integer ; sh:minInclusive 1 ] [ sh:datatype xsd:decimal ]) ] .`,
    );
    const copy = (version) => definition(
      {
        id: text(`${schema}identifier`),
        sku: text(`${schema}sku`, { optional: true, empty: 'allow' }),
        ...(version ? { version } : {}),
      },
      `${schema}Copy`,
    );
    // Empty text is a value fields() writes itself, so its content counts.
    const emptySku =
      "copy.sku (https://schema.org/sku) must match exactly one of the alternatives (found: \"\"), in a record with each field's other form: flag off, instant, empty text";
    assert.deepEqual((await compareFields({ copy: copy() }, shapes)).problems, [emptySku]);
    // A datatype inside sh:or is the value's form and still counts.
    assert.deepEqual((await compareFields({ copy: copy(text(`${schema}version`, { optional: true })) }, shapes)).problems, [
      'copy.version (https://schema.org/version) matches none of the allowed alternatives (found: "Sample"), in a record with every field',
      emptySku,
    ]);
  });

  it('follows sh:node and sh:qualifiedValueShape, keeping the form of nested rules', async () => {
    const write = (rules) =>
      writeFileSync(
        shapes,
        `${PREFIXES}<#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ;
          sh:property [ sh:path schema:name ; sh:datatype xsd:string ; sh:minCount 1 ; sh:maxCount 1 ; sh:minLength 1 ;
            ${rules} ] .
        <#Code> a sh:NodeShape ; sh:targetClass schema:Code ; sh:pattern "^ISBN" .`,
      );
    const copy = definition({ name: text(`${schema}name`) }, `${schema}Copy`);
    // A datatype behind sh:node is the value's form and counts.
    write('sh:node [ sh:datatype xsd:integer ]');
    assert.deepEqual((await compareFields({ copy }, shapes)).problems, [
      'copy.name (https://schema.org/name) does not match its nested rules (found: "Sample"), in a record with every field',
    ]);
    // A pattern behind sh:node, here in a shape with targets of its own, is
    // what a person types.
    write('sh:node <#Code>');
    assert.deepEqual((await compareFields({ copy }, shapes)).problems, []);
    // A qualified shape with content rules says how many values may say
    // something; that is the app's to keep.
    write('sh:qualifiedValueShape [ sh:pattern "^X" ] ; sh:qualifiedMaxCount 0');
    assert.deepEqual((await compareFields({ copy }, shapes)).problems, []);
    // Its lower bound still holds against the broader shape: a required
    // field described only through it stays required.
    writeFileSync(
      shapes,
      `${PREFIXES}<#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ;
        sh:property [ sh:path schema:name ; sh:maxCount 1 ;
          sh:qualifiedValueShape [ sh:datatype xsd:string ; sh:minLength 1 ] ; sh:qualifiedMinCount 1 ] .`,
    );
    assert.deepEqual((await compareFields({ copy }, shapes)).problems, []);
    writeFileSync(
      shapes,
      `${PREFIXES}<#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ;
        sh:property [ sh:path schema:name ; sh:maxCount 1 ;
          sh:qualifiedValueShape [ sh:datatype xsd:string ] ; sh:qualifiedMinCount 1 ] .`,
    );
    assert.deepEqual((await compareFields({ copy }, shapes)).problems, [
      'copy.name (https://schema.org/name) rejects empty text in fields(): add sh:minLength 1',
    ]);
    write('sh:qualifiedValueShape [ sh:datatype xsd:string ] ; sh:qualifiedMinCount 2');
    assert.deepEqual((await compareFields({ copy }, shapes)).problems, [
      'copy.name (https://schema.org/name) needs at least 2 values that match its nested rules, in a record with every field',
    ]);
  });

  it('leaves deactivated property shapes out', async () => {
    writeFileSync(
      shapes,
      `${PREFIXES}<#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ;
        sh:property [ sh:path schema:name ; sh:datatype xsd:string ; sh:minCount 1 ; sh:maxCount 1 ; sh:minLength 1 ],
          [ sh:path schema:name ; sh:maxLength 3 ; sh:deactivated true ],
          [ sh:path schema:text ; sh:datatype xsd:string ; sh:minCount 1 ; sh:deactivated true ] .`,
    );
    const copy = definition(
      { name: text(`${schema}name`), text: text(`${schema}text`, { optional: true }) },
      `${schema}Copy`,
    );
    assert.deepEqual(await compareFields({ copy }, shapes), {
      problems: ['copy.text: https://schema.org/text is not in the shape for https://schema.org/Copy'],
      notCovered: [],
    });
  });

  it('reaches a shared type through sh:node and leaves staged shapes out', async () => {
    writeFileSync(
      shapes,
      `${PREFIXES}<#Copy> a sh:NodeShape ; sh:targetClass schema:Copy ;
        sh:property [ sh:path schema:owner ; sh:node <#Owner> ; sh:minCount 1 ; sh:maxCount 1 ] .
      <#Owner> a sh:NodeShape ; sh:class schema:Person ;
        sh:property [ sh:path schema:name ; sh:datatype xsd:string ; sh:minCount 1 ; sh:maxCount 1 ; sh:minLength 1 ] .
      <#Artist> a sh:NodeShape ; sh:targetClass schema:MusicGroup ; sh:deactivated true .`,
    );
    const owner = definition({ name: text(`${schema}name`) }, `${schema}Person`);
    const artist = definition({ name: text(`${schema}name`) }, `${schema}MusicGroup`);
    assert.deepEqual((await compareFields({ owner }, shapes)).problems, []);
    assert.deepEqual((await compareFields({ artist, untyped: { fields: {} } }, shapes)).problems, [
      'artist: no active shape in data/shapes.ttl describes https://schema.org/MusicGroup',
      'untyped declares no type: add { type } to fields() so it can be compared with the data contract',
    ]);
  });

  it("lists a type only another app's shape describes as not compared", async () => {
    writeFileSync(
      shapes,
      `${PREFIXES}<> owl:versionInfo "1" .
      <../> apps:readsShape <https://shelf.example.org/shelf/data/shapes.ttl#Copy> .`,
    );
    const copy = definition({ name: text(`${schema}name`) }, `${schema}Copy`);
    assert.deepEqual((await compareFields({ copy }, shapes)), {
      problems: [],
      notCovered: ['copy: https://schema.org/Copy has no shape here; the app uses shapes of other apps, which are not compared'],
    });
  });

  it('finds the modules that define fields() and the components that should not', async () => {
    const src = join(dir, 'src');
    mkdirSync(join(src, 'examples'), { recursive: true });
    mkdirSync(join(src, 'data'));
    writeFileSync(join(src, 'note.ts'), 'export const note = fields({});');
    writeFileSync(join(src, 'data', 'copy.ts'), 'export const copy = fields ({});');
    writeFileSync(join(src, 'Screen.tsx'), 'const item = fields({});');
    writeFileSync(join(src, 'places.ts'), 'export const places = [];');
    writeFileSync(join(src, 'note.test.ts'), 'fields({});');
    writeFileSync(join(src, 'examples', 'List.tsx'), 'const item = fields({});');
    assert.deepEqual(fieldModules(src), {
      modules: [join(src, 'data', 'copy.ts'), join(src, 'note.ts')],
      components: ['Screen.tsx'],
    });
    assert.deepEqual(fieldModules(join(SKELETON, 'src')), {
      modules: [join(SKELETON, 'src', 'note.ts')],
      components: [],
    });
  });
});
