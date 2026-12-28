#!/usr/bin/env node
// Builds every app with a published profile into its path of one static site
// folder, site-dist/, with a page for each route, and writes the overview, a
// page per app at /apps/<id>/ to share, and the host's routing files:
// 404.html, and _redirects for resource patterns.
// Beside each app it publishes the app's descriptions (app.jsonld,
// client.json, did.json) and the list of its files (build.json), and at the
// root the site catalog (apps.jsonld) and _headers. Without apps it publishes
// the overview with its empty state, so a host can serve the site before the
// first app. A draft (`listing` in apps.json) is built and published like any
// app, with its page; only a `draft` stays off the overview and the catalog.
// apps/<id>/dist keeps the app's local build.
// With --preview-origin, one preview build gets the identities of an address
// that apps.json does not record, such as one per pull request; nothing in
// the repository changes.
// Usage: pnpm run build-site [--profile production|preview]
//        [--preview-origin <origin>]
//        (or SEMPODS_SITE_PROFILE=<profile> and SEMPODS_PREVIEW_ORIGIN=<origin>
//        in the host's environment)
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { sdkAcceptsOrigin } from './configure-site.mjs';
import {
  invalidOrigin,
  listed,
  SITE_PROFILES,
  siteIdentity,
} from './lib/apps.mjs';
import {
  contractProblems,
  contractUse,
  CONTRACT_RESOURCES,
  dataUse,
  publishContract,
  readContract,
  SHAPES_FILE,
  turtle,
} from './lib/data-contract.mjs';
import { describedApps, screenshotProblems } from './lib/describe.mjs';
import {
  PREVIEW_ORIGIN_MODE,
  PREVIEW_ORIGIN_VALUES,
  PROFILE_MODES,
  staleGenerated,
} from './lib/generate.mjs';
import { PNG_ICONS } from './lib/icon.mjs';
import { builtPageProblems } from './lib/page.mjs';
import { ifPresent, readJson, writeJson } from './lib/json.mjs';
import {
  catalogIcon,
  catalogScripts,
  detailPath,
  renderAppPage,
  renderNotFound,
  renderOverview,
} from './lib/overview.mjs';
import { repositoryRoot } from './lib/paths.mjs';
import { pnpm, scriptArgs } from './lib/pnpm.mjs';
import {
  APP_DESCRIPTION,
  appDescription,
  appIri,
  appPage,
  BUILD_LIST,
  buildList,
  CLIENT_DOCUMENT,
  clientDocument,
  collectionPage,
  headersFile,
  headersProblem,
  identifierProblems,
  SITE_CATALOG,
  siteCatalog,
} from './lib/published.mjs';
import { SDK } from './lib/sdk.mjs';
import { appShell, MODULES, reviseShell, sitePolicy, wasmWarning } from './lib/script-policy.mjs';
import { textCompleteness, uiLanguages } from './lib/texts.mjs';

export const SITE_DIR = 'site-dist';

/**
 * Runs the app's own build script with a site mode into `outDir`; `values`
 * are the build values the mode reads, as Vite takes them from the
 * environment.
 */
function appBuild(appDir, mode, outDir, values = {}) {
  // pnpm appends these to the script's final `vite build`. The output path is
  // relative to the app, so no user directory name passes through the Windows
  // shell (lib/pnpm.mjs).
  const args = [
    ...['run', 'build', '--mode', mode],
    ...['--outDir', relative(appDir, outDir), '--emptyOutDir'],
    '--manifest', MODULES,
  ];
  // Only build-site sets them, and only for the mode that reads them.
  const env = { ...process.env, SEMPODS_SITE_BUILD: '1' };
  for (const name of Object.values(PREVIEW_ORIGIN_VALUES)) delete env[name];
  Object.assign(env, values);
  return pnpm(args, { cwd: appDir, env }).status === 0;
}

/**
 * Why `previewOrigin` cannot be built with `profile`, otherwise undefined.
 * Checked like configure-site checks an origin it records.
 */
function previewOriginProblem(previewOrigin, profile, site) {
  if (profile !== 'preview')
    return `--preview-origin builds the preview profile, not ${profile}; leave out --profile ${profile} (and SEMPODS_SITE_PROFILE=${profile}).`;
  const reason = invalidOrigin(previewOrigin);
  if (reason) return `--preview-origin ${reason}.`;
  if (!sdkAcceptsOrigin(previewOrigin))
    return `--preview-origin ${previewOrigin} is not a published address the SDK accepts: use a public HTTPS host, such as https://pr-12.apps.pages.dev.`;
  if (previewOrigin === site?.production)
    return `--preview-origin ${previewOrigin} is the published site; build it with --profile production.`;
  return undefined;
}

// Paths build-site reserves in each app's output, so an app's own copies are
// left out: the documents written here, host files that hosts read only at
// the site root (Cloudflare would serve a nested 404.html), and the callback:
// `callback.html` is written here, and an extensionless `callback` would
// answer the callback path before it.
const RESERVED = [
  'did.json',
  APP_DESCRIPTION,
  CLIENT_DOCUMENT,
  BUILD_LIST,
  '_redirects',
  '_headers',
  '404.html',
  'callback',
  'callback.html',
];

const REDIRECTS_HEADER = `# Generated by pnpm run build-site from the resource patterns in apps.json.
# Each line serves an app's page for its resource addresses.
`;

/** Removes a file or directory and reports whether there was one. */
const removeIfPresent = (path) =>
  ifPresent(() => rmSync(path, { recursive: true }) ?? true) ?? false;

/** Copies a file and reports whether there was one to copy. */
const copyIfPresent = (from, to) =>
  ifPresent(() => copyFileSync(from, to) ?? true) ?? false;

/**
 * The Apache-2.0 notices of the SDK packages the app declares, which travel
 * with the published code.
 */
function copyLicences(roots, appOut, appId) {
  const { dependencies = {} } = readJson(join(roots[0], 'package.json'));
  for (const pkg of SDK.filter((name) => dependencies[name])) {
    const to = join(appOut, 'licenses', pkg.split('/')[1]);
    mkdirSync(to, { recursive: true });
    const from = roots
      .map((base) => join(base, 'node_modules', pkg))
      .find((dir) => copyIfPresent(join(dir, 'LICENSE'), join(to, 'LICENSE')));
    if (!from)
      throw new Error(
        `${pkg} with its LICENSE is not installed for apps/${appId}; run pnpm install.`,
      );
    copyIfPresent(join(from, 'NOTICE'), join(to, 'NOTICE'));
  }
}

/**
 * The overview entry of a built app, from its published description, so the
 * overview shows what every other reader of app.jsonld sees. The name comes
 * from app.json instead: the description repeats an untranslated name in
 * every language, and the overview must keep marking it in its own.
 */
function overviewEntry(app, description, outDir) {
  const details = description.subjectOf?.map((text) => [text.inLanguage, text.text]);
  const screenshots = app.about.screenshots?.map((shot, i) => ({
    src: `${app.path}${shot.src}`,
    url: description.screenshot[i].contentUrl,
    sizes: shot.sizes,
    type: shot.type,
    form_factor: shot.form_factor,
    label: description.screenshot[i].caption,
  }));
  return {
    id: app.id,
    href: app.path,
    page: description.mainEntityOfPage['@id'],
    lang: app.about.lang,
    name: { ...app.about.name_localized, [app.about.lang]: app.about.name },
    ...(description.description ? { description: description.description } : {}),
    ...(details ? { details: Object.fromEntries(details) } : {}),
    ...(description.applicationCategory ? { categories: description.applicationCategory } : {}),
    languages: description.inLanguage,
    installable: app.pwa === true,
    // The overview's cards are small: the smaller icon, by path, so the
    // overview also works on another origin, such as a local preview.
    ...(existsSync(join(outDir, PNG_ICONS[0])) ? { icon: `${app.path}${PNG_ICONS[0]}` } : {}),
    // A link preview loads the largest icon from the published address.
    ...(description.image ? { image: description.image } : {}),
    ...(screenshots ? { screenshots } : {}),
    ...(description.creativeWorkStatus === 'Draft' ? { draft: true } : {}),
    data: appPage(description),
  };
}

/**
 * The app's shapes graph read with its published address as base. Throws
 * with what check reports when the contract is missing or does not say which
 * data the app uses.
 */
function dataContract(appDir, app, address) {
  const text = readContract(appDir)[SHAPES_FILE].toString('utf8');
  let shapes;
  try {
    shapes = turtle(text, address);
  } catch (error) {
    throw new Error(`apps/${app.id}/${SHAPES_FILE} is not valid Turtle: ${error.message}`, { cause: error });
  }
  const problems = contractProblems(shapes, address, { languages: uiLanguages(app) });
  if (problems.length > 0)
    throw new Error(`apps/${app.id}: ${problems.join('; ')}; run pnpm run check for details.`);
  return shapes;
}

/** Resolve the same identity and site-wide permission for a build and its deployment check. */
export function siteTarget(
  root,
  { previewOrigin, profile = previewOrigin === undefined ? 'production' : 'preview' } = {},
) {
  if (!SITE_PROFILES.includes(profile))
    throw new Error(`The profile is one of ${SITE_PROFILES.join(', ')}.`);
  const { apps, site, catalog } = describedApps(root);
  if (previewOrigin !== undefined) {
    const problem = previewOriginProblem(previewOrigin, profile, site);
    if (problem) throw new Error(problem);
  } else if (!site?.[profile])
    throw new Error(
      `apps.json has no site.${profile}; run pnpm run configure-site first.`,
    );
  // The shared header covers every app, including drafts.
  const wasm = apps.some((app) => app.wasm === true);
  return { apps, site, catalog, profile, origin: previewOrigin ?? site[profile], wasm };
}

/** What a published app says about itself, including its data contract. */
export function publishedDocuments(root, app, origin, catalog, assets) {
  const { clientId } = siteIdentity(origin, app);
  const did = { '@context': 'https://www.w3.org/ns/did/v1', id: clientId };
  const icon = existsSync(join(assets, PNG_ICONS.at(-1)))
    ? `${appIri(origin, app)}${PNG_ICONS.at(-1)}`
    : undefined;
  // The shapes name themselves and the app relative to their published
  // address, so another app reads the same IRIs as app.jsonld states.
  const shapesAddress = `${appIri(origin, app)}${SHAPES_FILE}`;
  const shapes = dataContract(join(root, 'apps', app.id), app, shapesAddress);
  const description = appDescription(root, app, origin, {
    icon,
    publisher: catalog?.publisher,
    contract: contractUse(shapes, shapesAddress),
  });
  const client = clientDocument(app, origin, { icon });
  return { did, description, client, shapes, shapesAddress };
}

/**
 * Builds the site for `profile`; returns what it built, for which origin, and
 * any warnings. `previewOrigin` builds the preview profile for that origin
 * instead of site.preview of apps.json, which need not be set.
 */
export function buildSite(root, { build = appBuild, ...options } = {}) {
  const { apps, site, catalog, profile, origin, wasm } = siteTarget(root, options);
  const { previewOrigin } = options;
  const out = join(root, SITE_DIR);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  // A hand edit of apps.json would build one identity and publish another.
  for (const app of apps) {
    const stale = staleGenerated(join(root, 'apps', app.id), app, site);
    if (stale.length > 0)
      throw new Error(
        `apps/${app.id}/${stale[0]} does not match apps.json, apps/${app.id}/app.json or the app's theme; run pnpm run regenerate.`,
      );
    // Readers get every text in every language the app is shown in, and
    // every screenshot as app.json describes it.
    const problems = [
      ...textCompleteness(root, app),
      ...screenshotProblems(root, app.id, app.about),
    ];
    if (problems.length > 0)
      throw new Error(
        `${problems.join('; ')}. Fix them as pnpm run check explains, then build again.`,
      );
  }
  const descriptions = [];

  // Every cached shell must pick up the first opt-in and the last withdrawal.
  const policyFor = (scripts) => sitePolicy(scripts, { wasm });
  const entries = [];
  const scripts = [];
  const warnings = [];
  const rewrites = [];
  for (const app of apps) {
    const appDir = join(root, 'apps', app.id);
    const appOut = join(out, app.id);
    const { clientId, redirectUri } = siteIdentity(origin, app);
    // A preview origin of its own reaches the app's generated configuration
    // as build values; the repository's files stay as apps.json has them.
    const built =
      previewOrigin === undefined
        ? build(appDir, PROFILE_MODES[profile], appOut)
        : build(appDir, PREVIEW_ORIGIN_MODE, appOut, {
            [PREVIEW_ORIGIN_VALUES.clientId]: clientId,
            [PREVIEW_ORIGIN_VALUES.redirectUri]: redirectUri,
          });
    if (!built) throw new Error(`apps/${app.id}: the build failed.`);
    const index = join(appOut, 'index.html');
    const builtHtml = ifPresent(() => readFileSync(index, 'utf8'));
    if (builtHtml === undefined)
      throw new Error(
        `apps/${app.id}: the build wrote no index.html to ${SITE_DIR}/${app.id}; the app's build script must end with vite build.`,
      );
    const pageProblems = builtPageProblems(appOut, app);
    if (pageProblems.length > 0) throw new Error(pageProblems.join('; '));
    const { html, scripts: allowed } = appShell(app, appDir, appOut, builtHtml);
    scripts.push(...allowed);
    writeFileSync(index, html);
    const undecided = wasmWarning(app, appOut);
    if (undecided) warnings.push(undecided);

    for (const file of RESERVED)
      if (removeIfPresent(join(appOut, file)))
        warnings.push(
          `apps/${app.id}/public/${file} is not published: build-site reserves this path.`,
        );
    // The manifest, the app's page and the catalog link every screenshot.
    for (const { src } of app.about.screenshots ?? [])
      if (!existsSync(join(appOut, src)))
        throw new Error(
          `apps/${app.id}/public/${src} is a screenshot in app.json, but build-site does not publish it, as it reserves its path; move it, such as to screenshots/, and change app.json.`,
        );

    // Some Pods resolve the did:web document before they accept the app.
    const { did, description, client, shapes, shapesAddress } =
      publishedDocuments(root, app, origin, catalog, appOut);
    writeJson(join(appOut, 'did.json'), did);
    const problems = identifierProblems(app, origin, {
      description,
      client,
      did,
      manifest: ifPresent(() =>
        readJson(join(appOut, 'manifest.webmanifest')),
      ),
    });
    if (problems.length > 0) throw new Error(problems.join('; '));
    writeJson(join(appOut, APP_DESCRIPTION), description);
    writeJson(join(appOut, CLIENT_DOCUMENT), client);
    if (listed(app)) descriptions.push(description);
    copyLicences([appDir, root], appOut, app.id);
    publishContract(appDir, appOut);

    // The callback must answer 200 at its exact path with its query intact.
    // Static hosts serve <path>.html for an extensionless path; Netlify does
    // so without a redirect.
    const callback = new URL(redirectUri).pathname;
    writeFileSync(join(out, `${callback.slice(1)}.html`), html);
    // Each route answers the same way from a copy of the page, so the host
    // needs no rewrite for it and unknown paths still show the not-found page.
    // A route with several segments gets its copy in a subfolder.
    const routes = app.routes ?? [];
    for (const route of routes)
      if (['', '.html'].some((ext) => existsSync(join(appOut, route + ext))))
        throw new Error(
          `apps/${app.id}: the route ${route} collides with ${route} in the app's build output; rename one of them.`,
        );
    for (const route of routes) {
      mkdirSync(dirname(join(appOut, route)), { recursive: true });
      writeFileSync(join(appOut, `${route}.html`), html);
    }
    // Rewrite only declared resources to the app's canonical directory.
    // Cloudflare can redirect an index.html target to that directory, losing
    // the resource path before the app sees it.
    for (const pattern of app.resources ?? [])
      rewrites.push(`${app.path}${pattern} ${app.path} 200`);

    entries.push({
      ...overviewEntry(app, description, appOut),
      uses: dataUse(shapes, shapesAddress, uiLanguages(app)),
      contract: CONTRACT_RESOURCES.map(({ file, role }) => ({ role, href: `${app.path}${file}` })),
      listed: listed(app),
    });
    // A cached page gets the full response policy, but changes to another
    // app or the catalog alone must not announce an update to this app.
    if (app.pwa) reviseShell(appOut, app, policyFor(allowed));
    // Include the final worker and shell bytes in the file digests.
    writeJson(join(appOut, BUILD_LIST), buildList(appOut, app));
  }

  const siteDocument = siteCatalog(origin, descriptions, catalog);
  writeJson(join(out, SITE_CATALOG), siteDocument);
  // No search engine should index a preview of the site.
  const policy = policyFor([...catalogScripts(entries, catalog), ...scripts]);
  const headers = headersFile(apps, { noindex: profile === 'preview', policy });
  writeFileSync(join(out, '_headers'), headers);
  const tooMany = headersProblem(headers);
  if (tooMany) warnings.push(tooMany);

  const customIcon = join(root, 'favicon.svg');
  const iconOut = join(out, 'favicon.svg');
  if (existsSync(customIcon)) copyFileSync(customIcon, iconOut);
  else writeFileSync(iconOut, catalogIcon(catalog?.theme));

  const shown = entries.filter((entry) => entry.listed);
  writeFileSync(
    join(out, 'index.html'),
    renderOverview(shown, catalog, collectionPage(siteDocument)),
  );
  // Each app's page in the catalog, the address to share: outside every
  // app's path, so no app's service worker or scope reaches it. A page
  // offers the languages the overview would have with its app listed, so an
  // unlisted draft looks as it will once published: the catalog's languages,
  // or without a catalog those of the apps.
  for (const entry of entries) {
    const dir = join(out, ...detailPath(entry).split('/').filter(Boolean));
    mkdirSync(dir, { recursive: true });
    const site = entry.listed ? shown : [...shown, entry];
    writeFileSync(join(dir, 'index.html'), renderAppPage(entry, site, catalog));
  }
  // Hosts serve it for unknown paths; without it, Cloudflare Pages would serve
  // the overview for every unknown path.
  writeFileSync(join(out, '404.html'), renderNotFound(shown, catalog));
  // Netlify and Cloudflare Pages read it at the site root; a placeholder
  // matches one segment, and a published file at the address wins.
  if (rewrites.length > 0)
    writeFileSync(
      join(out, '_redirects'),
      `${REDIRECTS_HEADER}${rewrites.join('\n')}\n`,
    );
  return { apps, site, profile, origin, warnings, rewrites };
}

export function siteOptions() {
  const { values } = parseArgs({
    args: scriptArgs(),
    options: {
      profile: { type: 'string' },
      'preview-origin': { type: 'string' },
    },
  });
  // An empty SEMPODS_PREVIEW_ORIGIN counts as unset, so a CI workflow can
  // set it only for pull requests. An empty profile stays an error: it must
  // not turn into a production build.
  const previewOrigin =
    values['preview-origin'] ?? (process.env.SEMPODS_PREVIEW_ORIGIN || undefined);
  return {
    previewOrigin,
    profile: values.profile ?? process.env.SEMPODS_SITE_PROFILE,
  };
}

function main() {
  const { apps, origin, profile, warnings, rewrites } = buildSite(repositoryRoot(), siteOptions());
  for (const warning of warnings) console.warn(`build-site: ${warning}`);
  console.log(`\nBuilt ${SITE_DIR}/ for ${origin} (${profile}):`);
  for (const app of apps)
    console.log(
      `  ${origin}${app.path}${
        app.listing === 'draft'
          ? ` (draft, off the overview; review it at ${origin}${detailPath(app)})`
          : app.listing === 'draft-listed'
            ? ' (draft, listed)'
            : ''
      }`,
    );
  if (apps.length === 0)
    console.log(`  ${origin}/ shows that apps will appear soon; there are no apps yet.`);
  if (rewrites.length > 0)
    console.log(
      `\n${SITE_DIR}/_redirects serves the resource addresses; the host must read it (Netlify, Cloudflare Pages).`,
    );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main();
  } catch (error) {
    console.error(`build-site: ${error.message}`);
    process.exitCode = 1;
  }
}
