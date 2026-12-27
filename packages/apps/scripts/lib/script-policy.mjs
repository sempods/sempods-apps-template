// The only executable inputs are the catalog's own scripts, the app entry
// from Vite's build manifest and startup code explicitly named by the owner.
// Never collect hashes by scraping everything a finished page contains.
import { createHash } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'parse5';
import { ifPresent, readJson } from './json.mjs';

export const MODULES = '.sempods-modules.json';
const integrity = (bytes) =>
  `sha256-${createHash('sha256').update(bytes).digest('base64')}`;

export function sitePolicy(scripts) {
  const hashes = [...new Set(scripts.map(integrity))].sort();
  const sources = hashes.length
    ? ["'strict-dynamic'", ...hashes.map((hash) => `'${hash}'`)].join(' ')
    : "'none'";
  // No default-src or connect-src: a person chooses their own Pod.
  return `frame-ancestors 'none'; base-uri 'none'; object-src 'none'; worker-src 'self'; script-src ${sources}`;
}

/** The enforced policy in the global rule of the local build's _headers. */
export function scriptPolicyFromHeaders(text) {
  const global = text.match(/^\/\*\r?\n((?:[ \t]+[^\n]*\n?)*)/m)?.[1];
  return global?.match(/^[ \t]+Content-Security-Policy:[ \t]*([^\r\n]+)/im)?.[1].trim();
}

// Parse as a browser does, ignoring examples in comments and templates, and
// normalizing newlines in inline code before hashing. Preserve the original
// page bytes except at the specific tags replaced below.
function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

function* scriptsIn(html, sourceCodeLocationInfo = false) {
  for (const node of elements(parse(html, { sourceCodeLocationInfo }))) {
    if (node.tagName !== 'script' && node.tagName !== 'link') continue;
    const attrs = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
    const type = attrs.type?.trim().toLowerCase();
    const preload = node.tagName === 'link';
    if (preload && !attrs.rel?.toLowerCase().split(/\s+/).includes('modulepreload')) continue;
    if (!preload && ['application/json', 'application/ld+json'].includes(type)) continue;
    const code = node.childNodes.map((child) => child.value).join('');
    yield { attrs, type, preload, code, location: node.sourceCodeLocation };
  }
}

/** Compare delivered script references separately from browser enforcement. */
export function sameScripts(expectedHtml, actualHtml) {
  const signature = (html) =>
    JSON.stringify([...scriptsIn(html)].map(({ attrs, preload, code }) =>
      [preload, Object.entries(attrs).sort(), code],
    ));
  return signature(expectedHtml) === signature(actualHtml);
}

// A parser-inserted module with integrity can still have its imports blocked
// under strict-dynamic. Create the module from a hashed, deferred bootstrap.
// Neither the URL nor the digest comes from attributes in the delivered DOM.
export function moduleLoader(url, bytes) {
  return [
    "const entry = document.createElement('script');",
    "entry.type = 'module';",
    'entry.src = ' + JSON.stringify(url).replaceAll('<', '\\u003c') + ';',
    `entry.integrity = '${integrity(bytes)}';`,
    'document.head.append(entry);',
  ].join('\n');
}

/** Return the protected shell and the exact code to allow in the site policy. */
export function appShell(app, appDir, out, html) {
  const manifest = join(out, MODULES);
  const entry = ifPresent(() => readJson(manifest))?.['index.html'];
  const problem = (reason) => new Error(`apps/${app.id}/index.html: ${reason}`);
  if (!entry?.isEntry || !/^[\w./-]+\.m?js$/.test(entry.file) ||
      entry.file.split('/').some((part) => !part || part === '..' || part === '.'))
    throw problem('expected the Vite index.html entry in its build manifest. End the build with vite build.');
  rmSync(manifest);
  const source = readFileSync(join(appDir, 'index.html'), 'utf8');
  const startup = (tag) => Object.hasOwn(tag.attrs, 'data-sempods-startup') &&
    !Object.hasOwn(tag.attrs, 'src') && !tag.type && !tag.preload;
  const approved = [...scriptsIn(source)].filter(startup).map(({ code }) => code);
  const scripts = [];
  let found = false;
  for (const tag of [...scriptsIn(html, true)].reverse()) {
    const { attrs, code, location } = tag;
    const index = startup(tag) ? approved.indexOf(code) : -1;
    if (index >= 0) {
      approved.splice(index, 1);
      scripts.push(code);
      continue;
    }
    let replacement = '';
    if (!tag.preload) {
      if (found || tag.type !== 'module' || attrs.src !== app.path + entry.file || code.trim())
        throw problem('unexpected script. Import code through the app module or mark reviewed inline startup code in the source with <script data-sempods-startup>.');
      found = true;
      const loader = moduleLoader(attrs.src, readFileSync(join(out, entry.file)));
      scripts.push(loader);
      replacement = `<script type="module">${loader}</script>`;
    }
    // Parser-inserted modulepreloads are subject to the same restriction.
    // The trusted module graph loads these dependencies itself.
    html = html.slice(0, location.startOffset) + replacement + html.slice(location.endOffset);
  }
  if (!found) throw problem('missing Vite entry module. Restore the app module script.');
  if (approved.length) throw problem('a startup script is missing. Keep its source intact in the Vite build.');
  return { html, scripts };
}

// Workbox writes this revision before the other apps' hashes are known.
export const SHELL_REVISION = '__SEMPODS_SHELL_REVISION__';

export function reviseShell(out, app, policy) {
  const file = join(out, 'sw.js');
  const worker = ifPresent(() => readFileSync(file, 'utf8'));
  if (worker?.split(SHELL_REVISION).length !== 2)
    throw new Error(
      `apps/${app.id}: cannot update the cached index.html. Restore VitePWA(pwa) and its Workbox manifest transforms in vite.config.ts.`,
    );
  const revision = createHash('sha256')
    .update(readFileSync(join(out, 'index.html')))
    .update('\0')
    .update(policy)
    .digest('hex');
  writeFileSync(file, worker.replace(SHELL_REVISION, revision));
}
