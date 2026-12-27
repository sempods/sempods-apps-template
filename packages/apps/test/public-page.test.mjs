// The shipped example for public resource pages (instructions/public-pages.md):
// the host's first response and the head after navigation in the browser.
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { moduleLoader, sameScripts, sitePolicy } from '../scripts/lib/script-policy.mjs';
import {
  applyHead,
  headMarkup,
  publicPage,
  resourcePath,
} from '../instructions/examples/public-page.ts';

const production = 'https://apps.example.org';
const preview = 'https://preview--apps.netlify.app';
const origins = { production, preview: preview + '/' };
const loader = moduleLoader([['/journal/assets/index-1a2b.js', 'sha256-example']]);
const policy = sitePolicy([loader]);
const shell = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <script data-sempods-entry>${loader}</script>
    <title>Journal</title>
    <link rel="alternate" type="application/ld+json" href="/journal/app.jsonld">
  </head>
  <body>
    <div id="root"><div id="splash"><p>Journal</p></div></div>
  </body>
</html>
`;
// The generated page as the host serves it, with the generated _headers.
const next = () =>
  Promise.resolve(
    new Response(shell, {
      headers: {
        'Content-Type': 'text/html; charset=UTF-8',
        'Content-Length': String(new TextEncoder().encode(shell).length),
        ETag: '"shell"',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': policy,
      },
    }),
  );
const title = 'Ferry & sea </script><script>alert(1)</script>';
const head = (origin) => ({
  url: `${origin}/journal/stories/night-ferry`,
  title: `${title} · Journal`,
  description: 'A crossing "at night".',
  siteName: 'Journal',
  type: 'article',
  image: 'https://pods.example/alice/photos/ferry.jpg',
  imageAlt: 'The ferry <at> dusk',
  jsonLd: {
    '@context': 'https://schema.org',
    '@type': 'Article',
    url: `${origin}/journal/stories/night-ferry`,
    headline: title,
  },
});
// The app's generated `app`: a literal route beside the story pattern.
const app = { basePath: '/journal/', routes: ['stories/archive'] };
// The slugs the Pod was asked for.
const reads = [];
const stories = {
  origins,
  async lookup(url, origin) {
    const slug = /^stories\/([\w-]+)$/.exec(resourcePath(url, app) ?? '')?.[1];
    if (!slug) return undefined;
    reads.push(slug);
    return slug === 'night-ferry'
      ? { kind: 'found', head: head(origin) }
      : { kind: 'missing' };
  },
};
const get = (url, init) => new Request(url, init);

function headOf(html) {
  return html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
}

describe('public resource pages', () => {
  it('serves the resource head in the generated page with its headers', async () => {
    const response = await publicPage(
      get(`${production}/journal/stories/night-ferry?ref=feed`),
      next,
      stories,
    );
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.equal(response.headers.get('content-security-policy'), policy);
    assert.ok(sameScripts(shell, html));
    assert.equal(response.headers.get('x-robots-tag'), null);
    for (const name of ['content-length', 'etag'])
      assert.equal(response.headers.get(name), null, name);

    // Everything but the title and the added tags stays as generated: the
    // page up to its title, from its title to the tags, and from </head> on.
    const titleStart = shell.indexOf('<title>');
    const titleEnd = shell.indexOf('</title>') + '</title>'.length;
    const headEnd = shell.indexOf('</head>');
    assert.ok(html.startsWith(shell.slice(0, titleStart)));
    assert.ok(html.includes(shell.slice(titleEnd, headEnd) + headMarkup(head(production)) + '\n</head>'));
    assert.ok(html.endsWith(shell.slice(headEnd)));
    const inHead = headOf(html);
    assert.match(inHead, /<title>Ferry &amp; sea &lt;\/script&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt; · Journal<\/title>/);
    assert.match(inHead, /<link data-page-head rel="canonical" href="https:\/\/apps\.example\.org\/journal\/stories\/night-ferry">/);
    assert.match(inHead, /<meta data-page-head property="og:description" content="A crossing &quot;at night&quot;\.">/);
    assert.match(inHead, /<meta data-page-head property="og:image:alt" content="The ferry &lt;at&gt; dusk">/);
    assert.match(inHead, /<meta data-page-head name="twitter:card" content="summary_large_image">/);
    assert.doesNotMatch(inHead, /robots/);
    assert.match(inHead, /<link rel="alternate" type="application\/ld\+json" href="\/journal\/app\.jsonld">/);

    // Only the page's own script and the JSON-LD; the title cannot add one.
    assert.equal(html.match(/<script\b/g).length, 2);
    assert.equal(html.match(/<\/script>/g).length, 2);
    const json = /<script data-page-head type="application\/ld\+json">([^<]*)<\/script>/.exec(html);
    assert.deepEqual(JSON.parse(json[1]), head(production).jsonLd);
  });

  it('reads the address with a trailing slash as the app does', async () => {
    const response = await publicPage(
      get(`${production}/journal/stories/night-ferry/`),
      next,
      stories,
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const inHead = headOf(await response.text());
    assert.match(inHead, /rel="canonical" href="https:\/\/apps\.example\.org\/journal\/stories\/night-ferry">/);
    assert.match(inHead, /property="og:url" content="https:\/\/apps\.example\.org\/journal\/stories\/night-ferry">/);

    const missing = await publicPage(get(`${preview}/journal/stories/gone/`), next, stories);
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get('x-robots-tag'), 'noindex');
  });

  it('serves a literal route under the same prefix unchanged, without a read', async () => {
    reads.length = 0;
    for (const path of ['/journal/stories/archive', '/journal/stories/archive/']) {
      const original = await next();
      const response = await publicPage(get(production + path), async () => original, stories);
      assert.equal(response, original, path);
      assert.equal(response.status, 200);
    }
    assert.deepEqual(reads, []);
  });

  it('finds the address inside the app', () => {
    const at = (path) => resourcePath(new URL(production + path), app);
    assert.equal(at('/journal/stories/night-ferry'), 'stories/night-ferry');
    assert.equal(at('/journal/stories/night-ferry/'), 'stories/night-ferry');
    assert.equal(at('/journal/stories/archive'), undefined);
    assert.equal(at('/journal/'), undefined);
    assert.equal(at('/journal'), undefined);
    assert.equal(at('/journalism/stories/night-ferry'), undefined);
  });

  it('keeps the preview address out of search results', async () => {
    const response = await publicPage(
      get(`${preview}/journal/stories/night-ferry`),
      next,
      stories,
    );
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    const inHead = headOf(await response.text());
    assert.match(inHead, /<meta data-page-head name="robots" content="noindex">/);
    assert.match(inHead, /rel="canonical" href="https:\/\/preview--apps\.netlify\.app\/journal\/stories\/night-ferry"/);

    const missing = await publicPage(get(`${preview}/journal/stories/gone`), next, stories);
    assert.equal(missing.headers.get('x-robots-tag'), 'noindex');
  });

  it('answers 404 with the generated page for a resource the Pod does not have', async () => {
    const response = await publicPage(
      get(`${production}/journal/stories/gone`),
      next,
      stories,
    );
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(await response.text(), shell);
  });

  it('serves the plain page uncached when the Pod fails or is slow', async () => {
    for (const lookup of [
      async () => {
        throw new Error('Pod answered 503');
      },
      (url, origin, signal) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason)),
        ),
      // Ignores the signal and answers late: the deadline still holds.
      () =>
        new Promise((resolve) => setTimeout(() => resolve({ kind: 'missing' }), 200)),
    ]) {
      const started = Date.now();
      const response = await publicPage(
        get(`${production}/journal/stories/night-ferry`),
        next,
        { origins, lookup, timeout: 20 },
      );
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('x-frame-options'), 'DENY');
      assert.equal(await response.text(), shell);
      assert.ok(Date.now() - started < 150, 'answers at the deadline');
    }
  });

  it('answers HEAD with the status and headers of GET', async () => {
    const found = await publicPage(
      get(`${production}/journal/stories/night-ferry`, { method: 'HEAD' }),
      next,
      stories,
    );
    assert.equal(found.status, 200);
    assert.equal(found.body, null);
    const missing = await publicPage(
      get(`${production}/journal/stories/gone`, { method: 'HEAD' }),
      next,
      stories,
    );
    assert.equal(missing.status, 404);
  });

  it('leaves other addresses, methods and answers as the host serves them', async () => {
    const untouched = async (request, answer = next) => {
      const original = await answer();
      const response = await publicPage(request, async () => original, stories);
      assert.equal(response, original, request.url);
    };
    // Another address of the same deploy, such as the project's default one.
    await untouched(get('https://apps.netlify.app/journal/stories/night-ferry'));
    // An address the lookup does not describe.
    await untouched(get(`${production}/journal/`));
    await untouched(get(`${production}/journal/stories/night-ferry`, { method: 'POST' }));
    await untouched(
      get(`${production}/journal/stories/night-ferry`),
      async () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/html' } }),
    );
    await untouched(
      get(`${production}/journal/stories/night-ferry`),
      async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } }),
    );
  });
});

describe('the head after navigation in the browser', () => {
  const saved = globalThis.document;
  afterEach(() => {
    globalThis.document = saved;
  });

  // Enough of a document for applyHead: tags in the head, by attribute.
  function page() {
    const nodes = [];
    const element = (name) => ({
      name,
      attributes: {},
      textContent: undefined,
      setAttribute(key, value) {
        this.attributes[key] = value;
      },
    });
    const own = element('link');
    own.setAttribute('rel', 'alternate');
    nodes.push(own);
    return {
      nodes,
      title: 'Journal',
      createElement: element,
      head: {
        append: (node) => nodes.push(node),
        querySelectorAll(selector) {
          assert.equal(selector, '[data-page-head]');
          return nodes
            .filter((node) => 'data-page-head' in node.attributes)
            .map((node) => ({ remove: () => nodes.splice(nodes.indexOf(node), 1) }));
        },
      },
    };
  }
  // The same tags as HTML, to compare with the first response.
  const markup = (nodes) =>
    nodes
      .filter((node) => 'data-page-head' in node.attributes)
      .map(({ name, attributes, textContent }) => {
        const attrs = Object.entries(attributes)
          .map(([key, value]) => (key === 'data-page-head' ? ` ${key}` : ` ${key}="${value
            .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;').replaceAll("'", '&#39;')}"`))
          .join('');
        return name === 'script' ? `<${name}${attrs}>${textContent}</script>` : `<${name}${attrs}>`;
      })
      .join('\n');

  it('sets the same tags as the first response and replaces them on the next resource', () => {
    const document = page();
    globalThis.document = document;
    applyHead(head(production), 'Journal');
    assert.equal(document.title, `${title} · Journal`);
    assert.equal(markup(document.nodes), headMarkup(head(production)));

    const other = { ...head(production), url: `${production}/journal/stories/harbour`, image: undefined };
    applyHead(other, 'Journal');
    assert.equal(markup(document.nodes), headMarkup(other));
    assert.equal(document.nodes.filter((node) => node.attributes.property === 'og:image').length, 0);

    applyHead(undefined, 'Journal');
    assert.equal(document.title, 'Journal');
    assert.deepEqual(document.nodes.map((node) => node.attributes.rel), ['alternate']);
  });

  it('removes the head the host sent when the screen goes before the read ends', () => {
    // A direct visit: the page arrives with the story's tags and title.
    const document = page();
    globalThis.document = document;
    applyHead(head(production), 'Journal');
    // The effect's cleanup while the story is still loading, or when it
    // settles as missing.
    applyHead(undefined, 'Journal');
    assert.equal(document.title, 'Journal');
    assert.deepEqual(document.nodes.map((node) => node.attributes.rel), ['alternate']);
  });
});
