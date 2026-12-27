// The only executable inputs are the catalog's own scripts, the app entry
// from Vite's build manifest and startup code explicitly named by the owner.
// Never collect hashes by scraping everything a finished page contains.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'parse5';
import { ifPresent, readJson } from './json.mjs';

export const MODULES = '.sempods-modules.json';
export const ENTRY_MARKER = 'data-sempods-entry';
const integrity = (bytes) =>
  `sha256-${createHash('sha256').update(bytes).digest('base64')}`;

export function sitePolicy(scripts, { wasm = false } = {}) {
  const hashes = [...new Set(scripts.map(integrity))].sort();
  const sources = hashes.length
    ? [
        "'strict-dynamic'",
        ...(wasm ? ["'wasm-unsafe-eval'"] : []),
        ...hashes.map((hash) => `'${hash}'`),
      ].join(' ')
    : "'none'";
  // No default-src or connect-src: a person chooses their own Pod.
  return `frame-ancestors 'none'; base-uri 'none'; object-src 'none'; worker-src 'self'; script-src ${sources}`;
}

/**
 * Why a build may need a WebAssembly decision, otherwise undefined. The app
 * works locally without one and would fail only in the published page. An
 * explicit false says that the app does not use the file.
 */
export function wasmWarning(app, out) {
  if (app.wasm !== undefined) return undefined;
  const file = readdirSync(out, { recursive: true }).find((name) => name.endsWith('.wasm'));
  return file &&
    `apps/${app.id}: the build contains ${file.replaceAll('\\', '/')}, but apps.json has no "wasm" field for this app. Published pages block WebAssembly by default. Set "wasm" to true if the app uses it, otherwise to false, and run pnpm run regenerate.`;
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

function* scriptsIn(page) {
  for (const node of elements(page)) {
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
    JSON.stringify([...scriptsIn(parse(html))].map(({ attrs, preload, code }) =>
      [preload, Object.entries(attrs).sort(), code],
    ));
  return signature(expectedHtml) === signature(actualHtml);
}

// Preload only static imports. Traverse Vite's manifest once, even with
// shared chunks and cycles. Never promote a link from the HTML into a
// trusted request under strict-dynamic.
function startupModules(app, out, manifest, problem) {
  const modules = new Map();
  function visit(key) {
    const chunk = manifest?.[key];
    const file = chunk?.file;
    if (typeof file !== 'string' || !/^[\w./-]+\.m?js$/.test(file) ||
        file.split('/').some((part) => !part || part === '..' || part === '.'))
      throw problem('invalid static module in the Vite build manifest.');
    if (modules.has(file)) return;
    modules.set(file, [app.path + file, integrity(readFileSync(join(out, file)))]);
    for (const dependency of chunk.imports ?? []) visit(dependency);
  }
  if (!manifest?.['index.html']?.isEntry)
    throw problem('expected the Vite index.html entry in its build manifest. End the build with vite build.');
  visit('index.html');
  return [...modules.values()];
}

// A parser-inserted module with integrity can still have imports blocked
// under strict-dynamic. One hashed classic script starts the preloads before
// stylesheets finish. Wait for the DOM before starting the actual module.
export function moduleLoader(modules) {
  return `(() => {
  const modules = ${JSON.stringify(modules).replaceAll('<', '\\u003c')};
  for (const [url, digest] of modules) {
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.crossOrigin = 'anonymous';
    link.integrity = digest;
    link.href = url;
    document.head.append(link);
  }
  document.addEventListener('DOMContentLoaded', () => {
    const entry = document.createElement('script');
    entry.type = 'module';
    entry.integrity = modules[0][1];
    entry.src = modules[0][0];
    document.head.append(entry);
  }, { once: true });
})();`;
}

/** Return the protected shell and the exact code to allow in the site policy. */
export function appShell(app, appDir, out, html) {
  const file = join(out, MODULES);
  const manifest = ifPresent(() => readJson(file));
  const problem = (reason) => new Error(`apps/${app.id}/index.html: ${reason}`);
  const modules = startupModules(app, out, manifest, problem);
  rmSync(file);
  const source = readFileSync(join(appDir, 'index.html'), 'utf8');
  const startup = (tag) => Object.hasOwn(tag.attrs, 'data-sempods-startup') &&
    !Object.hasOwn(tag.attrs, 'src') && !tag.type && !tag.preload;
  const approved = [...scriptsIn(parse(source))].filter(startup).map(({ code }) => code);
  const scripts = [];
  const page = parse(html, { sourceCodeLocationInfo: true });
  const head = page.childNodes.find((node) => node.tagName === 'html')
    .childNodes.find((node) => node.tagName === 'head');
  const stylesheet = head.childNodes.find((node) =>
    node.tagName === 'link' && node.attrs.some(({ name, value }) =>
      name === 'rel' && value.toLowerCase().split(/\s+/).includes('stylesheet'),
    ),
  );
  // Insert no later than the first stylesheet, even for an entry in the body.
  let offset = stylesheet?.sourceCodeLocation.startOffset ??
    head.sourceCodeLocation?.endTag?.startOffset ?? html.length;
  let found = false;
  for (const tag of [...scriptsIn(page)].reverse()) {
    const { attrs, code, location } = tag;
    const index = startup(tag) ? approved.indexOf(code) : -1;
    if (index >= 0) {
      approved.splice(index, 1);
      scripts.push(code);
      continue;
    }
    if (!tag.preload) {
      if (found || tag.type !== 'module' || attrs.src !== modules[0][0] || code.trim())
        throw problem('unexpected script. Import code through the app module or mark reviewed inline startup code in the source with <script data-sempods-startup>.');
      found = true;
    }
    offset = Math.min(offset, location.startOffset);
    html = html.slice(0, location.startOffset) + html.slice(location.endOffset);
  }
  if (!found) throw problem('missing Vite entry module. Restore the app module script.');
  if (approved.length) throw problem('a startup script is missing. Keep its source intact in the Vite build.');
  const loader = moduleLoader(modules);
  const tag = `<script ${ENTRY_MARKER}>${loader}</script>`;
  return { html: html.slice(0, offset) + tag + html.slice(offset), scripts: [...scripts, loader] };
}

// Workbox writes this placeholder before the published HTML is finalized.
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
