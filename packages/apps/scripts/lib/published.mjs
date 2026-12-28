// What build-site publishes about each app besides the app itself, all from
// the same app.json, apps.json and site origin: the JSON-LD description for
// the overview, the store and any RDF reader (app.jsonld), the Client ID
// Metadata Document for authorization servers (client.json), the list of the
// published files with their digests (build.json) and the site catalog
// (/apps.jsonld). Every document names the app by its IRI, the HTTPS address
// of its start page; identifierProblems checks that they agree. The catalog's
// pages embed what these documents say (collectionPage, appPage), and
// _headers links each page to its document.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { publicReading, READING_FILE } from '../../api/web-mcp.mjs';
import { isDraft, LANGUAGES, siteIdentity } from './apps.mjs';
import { APPS_NS, CONTRACT_RESOURCES } from './data-contract.mjs';
import { appDir } from './describe.mjs';
import { formatJson, ifPresent } from './json.mjs';
import { sitePolicy } from './script-policy.mjs';
import { DETAILS_FILE, uiLanguages } from './texts.mjs';

export const APP_DESCRIPTION = 'app.jsonld';
export const CLIENT_DOCUMENT = 'client.json';
export const BUILD_LIST = 'build.json';
export const SITE_CATALOG = 'apps.jsonld';
// The Client ID Metadata Document draft recommends that a server read at most
// 5 kilobytes of it; the stricter reading, in bytes as written.
export const CLIENT_LIMIT = 5000;

// schema.org, with the localized texts as language maps.
const CONTEXT = [
  'https://schema.org/',
  {
    name: { '@container': '@language' },
    description: { '@container': '@language' },
    caption: { '@container': '@language' },
  },
];

// app.jsonld adds the terms of its data contract: a PROF profile of the
// contract's files and, from the sempods apps vocabulary, the shapes the app
// reads and writes.
const DESCRIPTION_CONTEXT = [
  ...CONTEXT,
  {
    apps: APPS_NS,
    dct: 'http://purl.org/dc/terms/',
    owl: 'http://www.w3.org/2002/07/owl#',
    prof: 'http://www.w3.org/ns/dx/prof/',
    role: 'http://www.w3.org/ns/dx/prof/role/',
  },
];

function dataProfile(iri, version) {
  return {
    '@id': `${iri}${APP_DESCRIPTION}#data`,
    '@type': 'prof:Profile',
    ...(version === undefined ? {} : { 'owl:versionInfo': version }),
    'prof:hasResource': CONTRACT_RESOURCES.map(({ file, role, type }) => ({
      '@type': 'prof:ResourceDescriptor',
      'prof:hasRole': { '@id': `role:${role}` },
      'prof:hasArtifact': { '@id': `${iri}${file}` },
      'dct:format': type,
    })),
  };
}

/** The app's IRI on a site origin: the address of its start page. */
export const appIri = (origin, app) => `${origin}${app.path}`;

/**
 * The address of the app's page in the catalog, /apps/<id>/: the address to
 * share, outside the app's scope. The app's IRI stays its launch address.
 */
export const detailPage = (origin, app) => `${origin}/apps/${app.id}/`;

/**
 * The languages of a text: those the app is shown in, then any other with a
 * translation, so a listing keeps translations an app's UI does not show.
 */
const textLanguages = (app, localized) => {
  const shown = uiLanguages(app);
  return [
    ...shown,
    ...LANGUAGES.filter(
      (language) => !shown.includes(language) && localized?.[language] !== undefined,
    ),
  ];
};

/**
 * A language map over `languages`: the base text in `lang`, the translations
 * from `localized`, and `fallback` for a language without one.
 */
function languageMap(languages, lang, base, localized, fallback) {
  const map = {};
  for (const language of languages) {
    const text =
      language === lang ? base : (localized?.[language] ?? fallback);
    if (text !== undefined) map[language] = text;
  }
  return map;
}

/**
 * The detail texts of an app as schema.org TextObjects, one per language
 * with a text: details.md in the base language, details.<lang>.md in others.
 */
function detailTexts(root, app) {
  const shown = uiLanguages(app);
  const languages = [...shown, ...LANGUAGES.filter((l) => !shown.includes(l))];
  return languages.flatMap((language) => {
    const file =
      language === app.about.lang ? DETAILS_FILE : `details.${language}.md`;
    const text = ifPresent(() =>
      readFileSync(join(appDir(root, app.id), file), 'utf8'),
    );
    return text === undefined
      ? []
      : [
          {
            '@type': 'TextObject',
            inLanguage: language,
            encodingFormat: 'text/markdown',
            text,
          },
        ];
  });
}

const shapeLinks = (key, shapes) =>
  shapes?.length ? { [key]: shapes.map((shape) => ({ '@id': shape })) } : {};

/** A screenshot of app.json as a schema.org ImageObject. */
function screenshotImage(iri, about, { src, sizes, type, label, label_localized }) {
  const [width, height] = sizes.split('x').map(Number);
  return {
    '@type': 'ImageObject',
    contentUrl: `${iri}${src}`,
    encodingFormat: type,
    width,
    height,
    caption: { [about.lang]: label, ...label_localized },
  };
}

/**
 * The app's JSON-LD description, app.jsonld. `icon` is the address of its
 * largest icon when it has one; `publisher` the catalog's WebID; `contract`
 * what its data contract says (contractUse): the contract's version and the
 * absolute IRIs of the shapes the app reads and writes. `inLanguage`
 * names the languages the app is shown in; the texts carry every translation
 * app.json has, so a store can list the app in those languages too. A draft
 * (`listing` in apps.json) says so with `creativeWorkStatus`.
 */
export function appDescription(root, app, origin, { icon, publisher, contract, sources } = {}) {
  const iri = appIri(origin, app);
  const { about } = app;
  const languages = uiLanguages(app);
  // A name needs no translation, so every language the app is shown in has
  // at least the base.
  const name = languageMap(
    textLanguages(app, about.name_localized),
    about.lang,
    about.name,
    about.name_localized,
    about.name,
  );
  const description = languageMap(
    textLanguages(app, about.description_localized),
    about.lang,
    about.description,
    about.description_localized,
  );
  const details = detailTexts(root, app);
  return {
    '@context': sources
      ? [...DESCRIPTION_CONTEXT, { reading: 'https://apps.sempods.org/experimental/reading#' }]
      : DESCRIPTION_CONTEXT,
    '@id': iri,
    '@type': 'WebApplication',
    name,
    ...(Object.keys(description).length > 0 ? { description } : {}),
    ...(details.length > 0 ? { subjectOf: details } : {}),
    'dct:conformsTo': dataProfile(iri, contract?.version),
    ...(sources && { 'reading:publicSource': sourceDescriptions(iri, sources, contract.version) }),
    ...shapeLinks('apps:readsShape', contract?.reads),
    ...shapeLinks('apps:writesShape', contract?.writes),
    ...(about.categories ? { applicationCategory: about.categories } : {}),
    inLanguage: languages,
    url: iri,
    mainEntityOfPage: { '@id': detailPage(origin, app) },
    ...(icon ? { image: icon } : {}),
    ...(about.screenshots
      ? { screenshot: about.screenshots.map((shot) => screenshotImage(iri, about, shot)) }
      : {}),
    ...(isDraft(app) ? { creativeWorkStatus: 'Draft' } : {}),
    isPartOf: { '@id': `${origin}/` },
    ...(publisher ? { publisher: { '@id': publisher } } : {}),
    identifier: [
      siteIdentity(origin, app).clientId,
      `${iri}${CLIENT_DOCUMENT}`,
    ],
  };
}

// Each blank node associates one anonymous Pod with exactly its declared
// interpretation. The existing PROF node holds the version and resources.
function sourceDescriptions(iri, sources, version) {
  const { publicPods } = publicReading(iri, sources, version);
  return publicPods.map(({ pod, profiles, guidance }) => ({
    'reading:pod': { '@id': pod },
    'reading:mcpEndpoint': { '@id': pod + '/_system/mcp' },
    ...(profiles && {
      'reading:context': { '@id': profiles[0].context },
      'dct:conformsTo': { '@id': profiles[0].profile },
      'reading:guidance': { '@id': guidance },
      'reading:profileDocument': { '@id': iri + READING_FILE },
    }),
  }));
}

/**
 * The Client ID Metadata Document, client.json: the app as a public client
 * without secrets or keys, named in its base language and, with RFC 7591's
 * `#<language>` suffix, in every other language it is shown in. The draft
 * names the authentication methods in `token_endpoint_auth_methods_supported`;
 * the singular RFC 7591 field, which the draft still allows for backwards
 * compatibility, keeps servers that read only it from assuming a secret.
 */
export function clientDocument(app, origin, { icon } = {}) {
  const iri = appIri(origin, app);
  const { about } = app;
  const names = Object.fromEntries(
    uiLanguages(app)
      .filter((language) => language !== about.lang)
      .map((language) => [
        `client_name#${language}`,
        about.name_localized?.[language] ?? about.name,
      ]),
  );
  return {
    client_id: `${iri}${CLIENT_DOCUMENT}`,
    client_name: about.name,
    ...names,
    client_uri: iri,
    ...(icon ? { logo_uri: icon } : {}),
    redirect_uris: [siteIdentity(origin, app).redirectUri],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_methods_supported: ['none'],
    token_endpoint_auth_method: 'none',
    application_type: 'web',
  };
}

/** A card of the site catalog: the fields of a description a list shows. */
const CARD_KEYS = [
  '@id',
  '@type',
  'name',
  'description',
  'applicationCategory',
  'inLanguage',
  'url',
  'mainEntityOfPage',
  'image',
  'screenshot',
  'creativeWorkStatus',
];

/** The keys of `object` among `keys`, in that order, where it has them. */
const only = (object, keys) =>
  Object.fromEntries(
    keys.filter((key) => object[key] !== undefined).map((key) => [key, object[key]]),
  );

/** The card of an app's description, as the site catalog lists it. */
const card = (description) => only(description, CARD_KEYS);

/**
 * The site catalog, /apps.jsonld: the catalog's texts and publisher from
 * apps.json and one card per app, so a reader needs one request for the list.
 */
export function siteCatalog(origin, descriptions, catalog) {
  const text = (base, localized) =>
    catalog?.lang
      ? languageMap(
          [catalog.lang, ...Object.keys(localized ?? {})],
          catalog.lang,
          base,
          localized,
        )
      : base;
  return {
    '@context': CONTEXT,
    '@id': `${origin}/`,
    '@type': 'ItemList',
    ...(catalog?.name
      ? { name: text(catalog.name, catalog.name_localized) }
      : {}),
    ...(catalog?.description
      ? {
          description: text(
            catalog.description,
            catalog.description_localized,
          ),
        }
      : {}),
    ...(catalog?.publisher ? { publisher: { '@id': catalog.publisher } } : {}),
    numberOfItems: descriptions.length,
    itemListElement: descriptions.map((description, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: card(description),
    })),
  };
}

/**
 * What the overview embeds of the site catalog, `siteCatalog`'s document: a
 * CollectionPage at the site's address whose main entity is the same list,
 * with the same items, positions, texts and draft status. The cards leave out
 * their screenshots, which each app's page carries. The site's address names
 * the list, as in apps.jsonld, so the page itself has no `@id`.
 */
export function collectionPage(siteDocument) {
  const { '@context': context, ...list } = siteDocument;
  return {
    '@context': context,
    '@type': 'CollectionPage',
    url: list['@id'],
    ...only(list, ['name', 'description']),
    mainEntity: {
      ...list,
      itemListElement: list.itemListElement.map((entry) => ({
        ...entry,
        item: only(entry.item, CARD_KEYS.filter((key) => key !== 'screenshot')),
      })),
    },
  };
}

/**
 * What an app's page embeds of its description, `appDescription`'s
 * document: a WebPage at the page's address whose main entity is the app,
 * with the fields of its card in the site catalog.
 */
export function appPage(description) {
  const address = description.mainEntityOfPage['@id'];
  return {
    '@context': CONTEXT,
    '@id': address,
    '@type': 'WebPage',
    url: address,
    // The app's mainEntityOfPage is this page, which says so by mainEntity.
    mainEntity: only(description, CARD_KEYS.filter((key) => key !== 'mainEntityOfPage')),
  };
}

// Cloudflare Pages reads at most this many rules from _headers.
export const HEADER_RULE_LIMIT = 100;

/** The number of rules in a _headers file: the lines that name a path. */
export const headerRules = (text) =>
  text.split('\n').filter((line) => line.startsWith('/')).length;

/** Why a _headers file is too long for Cloudflare Pages, otherwise undefined. */
export function headersProblem(text) {
  const rules = headerRules(text);
  return rules > HEADER_RULE_LIMIT
    ? `_headers has ${rules} rules, more than the ${HEADER_RULE_LIMIT} Cloudflare Pages accepts; there, the last apps' pages may lose their Link header.`
    : undefined;
}

/** Every file below `dir`, as paths relative to it with forward slashes. */
function filesBelow(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'),
    );
}

/**
 * build.json: every published file of the app with its address and SHA-256
 * digest, sorted by address. Its own digest is the build's fingerprint: any
 * other content, under any name, gives another one.
 */
export function buildList(appOut, app) {
  const files = filesBelow(appOut)
    .filter((file) => file !== BUILD_LIST)
    .map((file) => ({
      path: `${app.path}${file}`,
      sha256: createHash('sha256')
        .update(readFileSync(join(appOut, file)))
        .digest('hex'),
    }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { files };
}

/**
 * The _headers file Netlify and Cloudflare Pages read:
 * - the same build-specific script policy for the whole site, including
 *   the fallback, callbacks and pages on a secondary host;
 * - no other site may frame a page: embedding is not supported, and refusing
 *   it keeps the sign-in safe from clickjacking;
 * - the descriptions may be read from any origin, for example by the store's
 *   page. They are public and the request carries no credentials. GitHub
 *   Pages sends that header for every file by itself;
 * - each installed app's service worker and manifest are revalidated on
 *   every request, so the app sees a new deploy;
 * - the overview, each app's page and each app's start page link their
 *   JSON-LD document with a `Link` header, which JSON-LD processors follow
 *   while they ignore `<link>` elements in HTML. GitHub Pages cannot send
 *   headers; there, the pages embed the same data.
 * A header every app gets alike has one rule for all of them, with the
 * placeholder `:app` for the app's path segment, which both hosts match: a
 * file it names exists only where an app publishes it, and Cloudflare Pages
 * reads at most HEADER_RULE_LIMIT rules. Only a `Link` names its app's own
 * document in its value, which Netlify does not fill in from a placeholder,
 * so it has a rule per page.
 * With `noindex`, as for a preview, every response asks search engines not
 * to index it, in the rule all paths share.
 * An owner may append rules of their own to the written file.
 */
export function headersFile(apps, { noindex = false, policy = sitePolicy([]) } = {}) {
  const csp = `Content-Security-Policy: ${policy}`;
  // Cloudflare Pages limits each _headers line, including the indentation.
  if (`  ${csp}`.length > 2000)
    throw new Error(
      'The Content-Security-Policy line in _headers exceeds 2000 characters. Cloudflare Pages may drop it. Move startup scripts into app modules or split the apps across sites before publishing.',
    );
  const rule = (path, ...headers) =>
    [path, ...headers.map((header) => `  ${header}`)].join('\n');
  const open = (path, ...headers) =>
    rule(path, 'Access-Control-Allow-Origin: *', ...headers);
  const fresh = (path, ...headers) =>
    rule(path, 'Cache-Control: public, max-age=0, must-revalidate', ...headers);
  const linked = (path, document) =>
    rule(path, `Link: <${document}>; rel="alternate"; type="application/ld+json"`);
  const headers = [
    rule(
      '/*',
      'X-Frame-Options: DENY',
      csp,
      ...(noindex ? ['X-Robots-Tag: noindex'] : []),
    ),
    open(`/${SITE_CATALOG}`),
    linked('/', `/${SITE_CATALOG}`),
  ];
  const any = (test) => apps.some(test);
  if (any(() => true)) {
    headers.push(open(`/:app/${APP_DESCRIPTION}`));
    for (const app of apps) {
      if (noindex || !app.webMcp) continue;
      headers.push(rule(app.path + APP_DESCRIPTION, 'Content-Type: application/ld+json; charset=utf-8'));
      if (app.webMcp.publicSources.some(({ profile }) => profile === 'self'))
        headers.push(open(app.path + READING_FILE, 'Content-Type: application/json; charset=utf-8'));
    }
    // Every app publishes its data contract.
    for (const { file, type } of CONTRACT_RESOURCES)
      headers.push(open(`/:app/${file}`, `Content-Type: ${type}; charset=utf-8`));
  }
  if (any((app) => app.pwa)) {
    headers.push(fresh('/:app/sw.js'));
    headers.push(fresh('/:app/manifest.webmanifest', 'Content-Type: application/manifest+json'));
  }
  for (const app of apps)
    for (const page of [`/apps/${app.id}/`, app.path])
      headers.push(linked(page, `${app.path}${APP_DESCRIPTION}`));
  return `# Generated by pnpm run build-site: no other site may frame a page, the
# published descriptions may be read from any origin, installed apps
# revalidate their service worker and manifest, and the pages link their
# JSON-LD descriptions.${noindex ? '\n# A preview keeps search engines out.' : ''}
${headers.join('\n')}
`;
}

/**
 * `value` as a URL resolved against `base`, or undefined for anything a
 * manifest processor skips: a value that is not a string, the empty string
 * and an address that does not parse.
 */
function parsed(value, base) {
  if (typeof value !== 'string' || value === '') return undefined;
  try {
    return new URL(value, base);
  } catch {
    return undefined;
  }
}

/**
 * The addresses a browser takes from a web app manifest served at
 * `manifestUrl`, step by step as the W3C manifest processing defines them:
 * - `start_url` resolves against the manifest's address. Unset, invalid or
 *   of another origin, it becomes the address of the page that links the
 *   manifest; that differs by page, so only the raw value is returned then.
 * - `id` resolves against the start URL's origin, without its fragment.
 *   Unset, invalid or of another origin, it is the start URL.
 * - `scope` resolves against the manifest's address, without query and
 *   fragment. Unset, invalid or not containing the start URL, it is the
 *   start URL's directory.
 */
export function manifestAddresses(manifest, manifestUrl) {
  const start = parsed(manifest.start_url, manifestUrl);
  if (start?.origin !== new URL(manifestUrl).origin)
    return { start_url: manifest.start_url };
  let id = start;
  const ownId = parsed(manifest.id, start.origin);
  if (ownId?.origin === start.origin) {
    ownId.hash = '';
    id = ownId;
  }
  let scope = new URL('.', start);
  const ownScope = parsed(manifest.scope, manifestUrl);
  if (ownScope) {
    ownScope.search = '';
    ownScope.hash = '';
    if (
      ownScope.origin === start.origin &&
      start.pathname.startsWith(ownScope.pathname)
    )
      scope = ownScope;
  }
  return { id: id.href, start_url: start.href, scope: scope.href };
}

/**
 * Where the published documents of one app name it differently: the
 * description, the client document, the DID document and, for a PWA, the
 * built web app manifest must all lead to the app's IRI and identity.
 */
export function identifierProblems(app, origin, { description, client, did, manifest }) {
  const iri = appIri(origin, app);
  const { clientId, redirectUri } = siteIdentity(origin, app);
  const where = `apps/${app.id}`;
  const problems = [];
  const expect = (what, actual, expected) => {
    if (actual !== expected)
      problems.push(
        `${where}: ${what} is ${JSON.stringify(actual)}, not ${JSON.stringify(expected)}`,
      );
  };
  expect(`${APP_DESCRIPTION} @id`, description['@id'], iri);
  expect(`${CLIENT_DOCUMENT} client_uri`, client.client_uri, iri);
  expect(`${CLIENT_DOCUMENT} client_id`, client.client_id, `${iri}${CLIENT_DOCUMENT}`);
  expect('did.json id', did.id, clientId);
  expect(
    `${CLIENT_DOCUMENT} redirect_uris`,
    JSON.stringify(client.redirect_uris),
    JSON.stringify([redirectUri]),
  );
  for (const identifier of [did.id, client.client_id])
    if (!description.identifier?.includes(identifier))
      problems.push(`${where}: ${APP_DESCRIPTION} does not name ${identifier}`);
  if (app.pwa) {
    if (!manifest)
      problems.push(`${where}: the build wrote no manifest.webmanifest`);
    else {
      const addresses = manifestAddresses(manifest, `${iri}manifest.webmanifest`);
      for (const [key, address] of Object.entries(addresses))
        expect(`manifest.webmanifest ${key}`, address, iri);
    }
  }
  // Measured as build-site writes it.
  if (Buffer.byteLength(formatJson(client)) > CLIENT_LIMIT)
    problems.push(
      `${where}: ${CLIENT_DOCUMENT} is larger than ${CLIENT_LIMIT} bytes; shorten the app's names`,
    );
  return problems;
}
