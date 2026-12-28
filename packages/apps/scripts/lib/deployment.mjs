// Compare the first response with a single expectation from the build.
// Only a path from the repository can become a request or a diagnostic.
// Never follow a redirect, load a link from the site or echo a response.
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'parse5';
import { ENTRY_MARKER, sameScripts, scriptPolicyFromHeaders } from './script-policy.mjs';

const MAX_BYTES = 4 * 1024 * 1024;
const RETRY = 'Check the address and whether the rollout has finished, then retry.';

function json(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// The checkout and build host can use different line endings. In app.jsonld
// only the Markdown from details.md and its translations needs normalization.
const lf = (text) => text.replaceAll('\r\n', '\n');

function comparable(document) {
  if (!Array.isArray(document?.subjectOf)) return document;
  return {
    ...document,
    subjectOf: document.subjectOf.map((detail) =>
      typeof detail?.text === 'string' ? { ...detail, text: lf(detail.text) } : detail,
    ),
  };
}

// Directive and source order do not matter. Keep hashes case-sensitive.
// Reject duplicate directives rather than letting a later one hide the first.
function directives(policy) {
  const values = new Map();
  for (const directive of policy.split(';')) {
    if (!directive.trim()) continue;
    const [name, ...sources] = directive.trim().split(/\s+/);
    const key = name.toLowerCase();
    if (values.has(key)) return new Map();
    values.set(key, new Set(sources));
  }
  return values;
}

const NO_FRAMING = { options: 'deny', ancestors: new Set(["'none'"]) };

// Pages applies matching rules in file order. A detach clears earlier
// values of just that header. Only framing can vary by path, so compare
// all other CSP directives with the original generated policy.
export function pagePolicyFor(text) {
  const generated = scriptPolicyFromHeaders(text);
  if (!generated) return;
  const shared = directives(generated);
  shared.delete('frame-ancestors');
  const rules = [];
  for (const rule of lf(text).split(/(?=^[^\s#])/m)) {
    const [pathname, ...lines] = rule.split('\n').map((line) => line.trim());
    if (!pathname.startsWith('/')) continue;
    const changes = [];
    for (const line of lines) {
      const detach = line.match(/^!\s+(X-Frame-Options|Content-Security-Policy)$/i);
      const set = line.match(/^(X-Frame-Options|Content-Security-Policy):\s*(.*)$/i);
      if (detach) changes.push([detach[1]]);
      if (set) changes.push([set[1], set[2]]);
    }
    if (changes.length) rules.push({ pattern: new URLPattern({ pathname }), changes });
  }
  return (pathname) => {
    const headers = new Headers();
    for (const { pattern, changes } of rules) {
      if (!pattern.test({ pathname })) continue;
      for (const [name, value] of changes) {
        if (value === undefined) headers.delete(name);
        else headers.append(name, value);
      }
    }
    const options = headers.get('x-frame-options')?.toLowerCase();
    const ancestors = directives(headers.get('content-security-policy') ?? '').get('frame-ancestors');
    return { shared, framing: ancestors?.size ? { options, ancestors } : NO_FRAMING };
  };
}

function checkPage(problems, { page, expectedHtml, policy, wasm }, headers, body) {
  const actual = directives(headers.get('content-security-policy') ?? '');
  // Even a matching local wildcard must never authorize framing a callback.
  const framing = page.callback || !policy ? NO_FRAMING : policy.framing;
  const framingMatches = headers.get('x-frame-options')?.toLowerCase() === framing.options &&
    isDeepStrictEqual(actual.get('frame-ancestors'), framing.ancestors);
  if (!framingMatches)
    problems.push(page.callback
      ? "Framing must be blocked on the callback. Restore X-Frame-Options: DENY and frame-ancestors 'none' after any wildcard rule."
      : 'Framing headers missing or changed. Check the final _headers rules for this path.');
  actual.delete('frame-ancestors');
  // Revoking an opt-in can leave the catalog unchanged. Even a matching
  // local catalog cannot vouch for the previous build's permission.
  const keywords = Array.from(actual.get('script-src') ?? [], (source) => source.toLowerCase());
  const scriptPolicyMatches = keywords.length > 0 && !keywords.includes("'unsafe-eval'") &&
    keywords.includes("'wasm-unsafe-eval'") === wasm &&
    (policy && isDeepStrictEqual(actual, policy.shared));
  if (scriptPolicyMatches === false)
    problems.push('Response script policy missing or changed. Check apps.json, _headers and CDN rules.');

  // A soft 404, the overview or a different app can all answer 200.
  // Check generated markers independently of the executable scripts.
  if (page !== 'missing') {
    const html = parse(body).childNodes.find((node) => node.tagName === 'html');
    const head = html?.childNodes.find((node) => node.tagName === 'head');
    const has = (tag, attrs, parent = head) => parent?.childNodes.some((node) =>
      node.tagName === tag && Object.entries(attrs).every(([key, value]) =>
        node.attrs.some((attr) => attr.name === key && attr.value === value),
      ),
    );
    const bodyElement = html?.childNodes.find((node) => node.tagName === 'body');
    const loader = { [ENTRY_MARKER]: '' };
    if (
      !has('link', { rel: 'alternate', type: 'application/ld+json', href: page.document }) ||
      (page.url && !has('meta', { property: 'og:url', content: page.url })) ||
      (page.image && !has('meta', { property: 'og:image', content: page.image })) ||
      (page.app && !has('script', loader) && !has('script', loader, bodyElement))
    )
      problems.push('Wrong page. Check the build profile, host rewrites and fallback pages.');
  }
  const scriptsMatch = expectedHtml === undefined ? undefined : sameScripts(expectedHtml, body);
  if (scriptsMatch === false)
    problems.push('Returned markup has unexpected or missing scripts. Check the build and host injections.');
  return { policyMatches: framingMatches && scriptPolicyMatches, scriptsMatch };
}

function revalidates(value) {
  const tokens = value.toLowerCase().split(',').map((token) => token.trim());
  return tokens.includes('no-cache') || tokens.includes('no-store') ||
    (tokens.includes('max-age=0') && tokens.includes('must-revalidate'));
}

function inspect(check, headers, bytes, preview) {
  const problems = [];
  const type = headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const body = bytes.toString('utf8');
  if (type === 'text/html' && /<input\b[^>]*\btype\s*=\s*['"]?password\b/i.test(body))
    return failure('Looks like a host login page. Check access protection with the owner.');
  if (!check.types.includes(type))
    problems.push(`Wrong Content-Type. Serve ${check.types.join(' or ')}.`);
  if (preview && !headers.get('x-robots-tag')?.toLowerCase().split(/\s*,\s*/).includes('noindex'))
    problems.push('Missing preview noindex. Check the preview profile and _headers.');
  if (check.cors && headers.get('access-control-allow-origin') !== '*')
    problems.push('Missing public CORS. Apply Access-Control-Allow-Origin * from _headers.');
  if (check.fresh && !revalidates(headers.get('cache-control') ?? ''))
    problems.push('Cache-Control must revalidate. Apply _headers to the worker and manifest.');
  const page = check.page && checkPage(problems, check, headers, body);
  if (check.document && !isDeepStrictEqual(comparable(json(body)), comparable(check.document)))
    problems.push('Published metadata differs. Check the selected origin, profile and deployed revision.');
  if (check.manifest && !check.manifest(json(body)))
    problems.push('Wrong manifest identity, start or scope. Rebuild for the selected address.');
  if (!bytes.length || (check.content && lf(body) !== lf(check.content.toString('utf8'))))
    problems.push('Missing or changed file. Check the deployed revision and host processing.');
  return { problems, ...page };
}

const failure = (message) => ({ problems: [message] });

export async function firstResponse(url, check, { request, preview, deadline }) {
  try {
    const response = await request(url, {
      method: 'GET',
      redirect: 'manual',
      credentials: 'omit',
      signal: AbortSignal.any([deadline, AbortSignal.timeout(10_000)]),
    });
    const { status, headers } = response;
    const expected = check.page === 'missing' ? 404 : 200;
    // publicPage can answer a synthetic lookup with the app shell and a
    // 404. Run the same identity, header and script checks as for a 200.
    const missingResource = check.page?.resource && status === 404;
    if ((status !== expected && !missingResource) || headers.has('location')) {
      await response.body?.cancel();
      if ([401, 403].includes(status))
        return failure(`HTTP ${status}. Check host login protection with the owner.`);
      if ((status >= 300 && status < 400) || headers.has('location'))
        return failure(`Redirect or Location header. Serve this path directly with HTTP ${expected}.`);
      if (expected === 404)
        return failure(`HTTP ${status} instead of 404. Check 404.html and remove broad fallback rewrites.`);
      return failure(`HTTP ${status}. ${RETRY}`);
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of response.body ?? []) {
      length += chunk.byteLength;
      if (length > MAX_BYTES)
        return failure('Response exceeds 4 MiB. Check the published file size.');
      chunks.push(chunk);
    }
    return { status, ...inspect(check, headers, Buffer.concat(chunks), preview) };
  } catch {
    // Network exceptions can include a URL, query parameters and other data.
    return failure(`Could not read the response. ${RETRY}`);
  }
}
