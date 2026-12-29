#!/usr/bin/env node
// Check one published address. Same options and environment as build-site.
// No Pod access, host account or real record is needed.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { publishedDocuments, SITE_DIR, siteOptions, siteTarget } from './build-site.mjs';
import { sdkAcceptsOrigin } from './configure-site.mjs';
import { fillPlaceholders, listed, siteIdentity } from './lib/apps.mjs';
import { CONTRACT_RESOURCES } from './lib/data-contract.mjs';
import { READING_FILE } from '../api/web-mcp.mjs';
import { firstResponse, pagePolicyFor } from './lib/deployment.mjs';
import { ifPresent } from './lib/json.mjs';
import { detailPath } from './lib/overview.mjs';
import { repositoryRoot } from './lib/paths.mjs';
import {
  APP_DESCRIPTION, CLIENT_DOCUMENT, identifierProblems, SITE_CATALOG, siteCatalog,
} from './lib/published.mjs';

const JSON_TYPES = ['application/json'];
const LINKED = { types: ['application/ld+json', ...JSON_TYPES], cors: true };
const RECORD = Buffer.from('https://example.invalid/record').toString('base64url');

// A build for a different origin must never vouch for the scripts of this
// deployment. Even without site-dist we can verify routes and the public
// documents against the repository and check for the required headers.
function localBuild(root, catalog) {
  const read = (file) => ifPresent(() => readFileSync(join(root, SITE_DIR, file), 'utf8'));
  try {
    if (isDeepStrictEqual(JSON.parse(read(SITE_CATALOG)), catalog)) {
      const policyFor = pagePolicyFor(read('_headers') ?? '');
      if (policyFor) return { read, policyFor };
    }
  } catch {
    // An interrupted build can leave partial documents.
  }
}

function expectations(root, { apps, origin, catalog, wasm, profile }) {
  const entries = apps.map((app) => {
    const dir = join(root, 'apps', app.id);
    const documents = publishedDocuments(root, app, origin, catalog, join(dir, 'public'), profile);
    return { app, documents };
  });
  const descriptions = entries.filter(({ app }) => listed(app))
    .map(({ documents }) => documents.description);
  const site = siteCatalog(origin, descriptions, catalog);
  const build = localBuild(root, site);
  const checks = [];
  const page = (path, markers, file) => checks.push({
    path, types: ['text/html'], page: markers, expectedHtml: build?.read(file),
    policy: build?.policyFor(path.split('?')[0]), wasm,
  });
  const missing = (path) => page(`${path}__sempods-missing__`, 'missing', '404.html');
  page('/', { document: `/${SITE_CATALOG}`, url: `${origin}/` }, 'index.html');
  checks.push({ path: `/${SITE_CATALOG}`, ...LINKED, document: site });
  missing('/');

  for (const { app, documents } of entries) {
    const { path } = app;
    const { did, description, client, files, reading, sources } = documents;
    const document = `${path}${APP_DESCRIPTION}`;
    const detail = detailPath(app);
    const wide = app.about.screenshots?.findIndex((shot) => shot.form_factor === 'wide');
    const image = description.screenshot?.[wide]?.contentUrl ?? description.image;
    page(detail, { document, url: `${origin}${detail}`, image }, `${detail}index.html`);
    if (image)
      checks.push({ path: new URL(image).pathname, types: ['image/png', 'image/jpeg', 'image/webp'] });

    const entry = (address, markers) =>
      page(address, { app: true, document, ...markers }, `${app.id}/index.html`);
    entry(path);
    entry(`${new URL(siteIdentity(origin, app).redirectUri).pathname}?code=x&state=y`, { callback: true });
    for (const route of app.routes ?? []) entry(`${path}${route}`);
    for (const pattern of app.resources ?? [])
      entry(`${path}${fillPlaceholders(pattern, RECORD)}?context=x`, { resource: true });
    missing(path);

    checks.push(
      { path: `${path}did.json`, types: JSON_TYPES, document: did },
      { path: `${path}${CLIENT_DOCUMENT}`, types: JSON_TYPES, document: client },
      { path: document, types: sources ? ['application/ld+json'] : LINKED.types, cors: true, document: description },
    );
    if (reading)
      checks.push({ path: path + READING_FILE, types: JSON_TYPES, cors: true, document: reading });
    for (const { file, type } of CONTRACT_RESOURCES)
      checks.push({ path: `${path}${file}`, types: [type], cors: true, content: files[file] });
    if (app.pwa) {
      checks.push({
        path: `${path}sw.js`, types: ['text/javascript', 'application/javascript'], fresh: true,
      }, {
        path: `${path}manifest.webmanifest`, types: ['application/manifest+json', ...JSON_TYPES],
        fresh: true,
        manifest: (manifest) => identifierProblems(app, origin, { ...documents, manifest }).length === 0,
      });
    }
  }
  return checks;
}

export async function checkDeployment(root, { request = fetch, ...options } = {}) {
  const target = siteTarget(root, options);
  const { origin, profile } = target;
  if (!sdkAcceptsOrigin(origin)) throw new Error('Invalid published origin.');
  const checks = expectations(root, target);
  const deadline = AbortSignal.timeout(90_000);
  const lines = [`Checking ${origin} (${profile})`];
  let failures = 0;
  const pages = [];
  // Limit parallel requests and total elapsed time, even on a large site.
  const parallel = 4;
  for (let i = 0; i < checks.length; i += parallel) {
    const batch = checks.slice(i, i + parallel);
    if (deadline.aborted) {
      failures++;
      lines.push(`FAIL Time limit reached. Retry to check the ${checks.length - i} remaining paths.`);
      break;
    }
    const results = await Promise.all(batch.map((check) =>
      firstResponse(new URL(origin + check.path), check, {
        request, preview: profile === 'preview', deadline,
      }),
    ));
    for (const [index, result] of results.entries()) {
      const { path, page } = batch[index];
      const { problems } = result;
      const label = path.split('?')[0];
      if (problems.length) {
        failures++;
        lines.push(`FAIL ${label}  ${problems.join(' ')}`);
      } else if (page?.resource && result.status === 404) {
        lines.push(`UNVERIFIED ${label}  HTTP 404 with the app page. Check a known public resource separately.`);
      } else {
        lines.push(`PASS ${label}  HTTP ${result.status}`);
      }
      if (page) pages.push(result);
    }
  }
  const pageCount = checks.filter((check) => check.page).length;
  const status = (key) => {
    if (pages.some((page) => page[key] === false)) return 'FAIL';
    if (pages.length < pageCount || pages.some((page) => page[key] === undefined))
      return 'UNVERIFIED';
    return 'PASS';
  };
  lines.push(`${status('scriptsMatch')} Returned markup compared with built scripts.`);
  lines.push(`${status('policyMatches')} Response policy compared with _headers.`);
  if (checks.some((check) => check.page && check.expectedHtml === undefined))
    lines.push('Run pnpm run build-site for the deployed revision and the same profile or preview origin, then repeat.');
  lines.push('UNVERIFIED Browser execution, Pod access, saving and reloading, and installed devices. Follow the publishing guide with the owner.');
  return { ok: failures === 0, report: lines.join('\n') };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { ok, report } = await checkDeployment(repositoryRoot(), siteOptions());
    console.log(report);
    if (!ok) process.exitCode = 1;
  } catch {
    // Even a malformed argument or apps.json may contain a private URL.
    console.error('FAIL Check apps.json and the site options (--profile production|preview or --preview-origin <https-origin>). Run pnpm run check and build-site for that address.');
    process.exitCode = 1;
  }
}
