// The share metadata of a public resource page: the same head in the first
// HTTP response and after navigation in the browser (public-pages.md in the
// installed @sempods/apps instructions). Copy it into apps/<id>/src/. It
// imports nothing, so the app and the host's function can both use it.
// The reference gives Deno, where the host's function runs, the browser types
// of applyHead.
/// <reference lib="dom" />

/** What a link preview or a search engine reads about one resource. */
export interface PageHead {
  /** Absolute canonical address: the site's origin and the resource's path. */
  readonly url: string;
  /** The page title, such as the resource's title and the app's name. */
  readonly title: string;
  /** One or two sentences of the resource's own text. */
  readonly description: string;
  /** The app's name, for og:site_name. */
  readonly siteName: string;
  /** og:type: 'article' for a story, otherwise 'website' (the default). */
  readonly type?: string;
  /** og:locale, such as 'de_DE'. */
  readonly locale?: string;
  /** Absolute address of a picture anyone may load without signing in. */
  readonly image?: string;
  readonly imageAlt?: string;
  /** Keeps the page out of search results, as on the preview address. */
  readonly noindex?: boolean;
  /** A schema.org description of the resource, never of the app. */
  readonly jsonLd?: object;
}

/**
 * What a request's address names: a resource with its head, a resource the
 * Pod does not have (`missing`), or `undefined` for any other address.
 */
export type Lookup =
  | { readonly kind: 'found'; readonly head: PageHead }
  | { readonly kind: 'missing' }
  | undefined;

export interface PublicPageOptions {
  /** `site.production` and `site.preview` of apps.json. */
  readonly origins: { readonly production: string; readonly preview?: string };
  /**
   * Reads the resource that `url` names on `origin`. Throws when the Pod gives
   * no answer to rely on: then the plain page goes out.
   */
  readonly lookup: (
    url: URL,
    origin: string,
    signal: AbortSignal,
  ) => Promise<Lookup>;
  /**
   * How long to wait for the lookup, in milliseconds. Then the plain page goes
   * out, even if the lookup ignores the signal; pass the signal on to the SDK
   * so it also stops reading.
   */
  readonly timeout?: number;
}

/**
 * The request's address inside the app, as the app's address model reads it:
 * without the app's path and one trailing slash, such as `stories/night-ferry`
 * for `/journal/stories/night-ferry/`. `undefined` outside the app, for its
 * start page and for its literal routes, which win over resource patterns in
 * the app, so the host never reads `stories/archive` as a story.
 */
export function resourcePath(
  url: URL,
  app: { readonly basePath: string; readonly routes: readonly string[] },
): string | undefined {
  if (!(url.pathname + '/').startsWith(app.basePath)) return undefined;
  const path = url.pathname.slice(app.basePath.length).replace(/\/$/, '');
  return path && !app.routes.includes(path) ? path : undefined;
}

// Marks the tags this module writes, so the next resource replaces them.
const MARK = 'data-page-head';

interface Tag {
  readonly name: 'meta' | 'link' | 'script';
  readonly attributes: Readonly<Record<string, string>>;
  readonly text?: string;
}

function tags(head: PageHead): Tag[] {
  const meta = (key: string, value: string, content?: string): Tag[] =>
    content ? [{ name: 'meta', attributes: { [key]: value, content } }] : [];
  return [
    ...meta('name', 'description', head.description),
    ...meta('name', 'robots', head.noindex ? 'noindex' : undefined),
    { name: 'link', attributes: { rel: 'canonical', href: head.url } },
    ...meta('property', 'og:type', head.type ?? 'website'),
    ...meta('property', 'og:site_name', head.siteName),
    ...meta('property', 'og:url', head.url),
    ...meta('property', 'og:title', head.title),
    ...meta('property', 'og:description', head.description),
    ...meta('property', 'og:locale', head.locale),
    ...meta('property', 'og:image', head.image),
    ...meta('property', 'og:image:alt', head.image && head.imageAlt),
    ...meta('name', 'twitter:card', head.image ? 'summary_large_image' : 'summary'),
    ...(head.jsonLd
      ? [
          {
            name: 'script' as const,
            attributes: { type: 'application/ld+json' },
            text: jsonLdText(head.jsonLd),
          },
        ]
      : []),
  ];
}

/** Text for an HTML attribute or element. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * JSON-LD for a script element. Every `<` becomes the six characters
 * `\u003c`, a JSON escape that parses back to `<`, so text from the Pod
 * cannot close the element.
 */
export function jsonLdText(data: object): string {
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}

/** The head's tags as HTML, each marked with data-page-head. */
export function headMarkup(head: PageHead): string {
  return tags(head)
    .map(({ name, attributes, text }) => {
      const open = `<${name} ${MARK}${Object.entries(attributes)
        .map(([key, value]) => ` ${key}="${escapeHtml(value)}"`)
        .join('')}>`;
      return name === 'script' ? `${open}${text}</script>` : open;
    })
    .join('\n');
}

/**
 * The generated page with the resource's head: its title replaced and the
 * tags added before `</head>`. The body, scripts and every other tag stay.
 */
export function renderHead(page: string, head: PageHead): string {
  return page
    .replace(/<title>[^<]*<\/title>/i, () => `<title>${escapeHtml(head.title)}</title>`)
    .replace('</head>', () => `${headMarkup(head)}\n</head>`);
}

/**
 * In the browser: the same head after navigating to a resource, or, without
 * one, the app's own title and none of the resource's tags.
 */
export function applyHead(head: PageHead | undefined, appTitle: string): void {
  document.head.querySelectorAll(`[${MARK}]`).forEach((node) => node.remove());
  document.title = head?.title ?? appTitle;
  if (!head) return;
  for (const { name, attributes, text } of tags(head)) {
    const element = document.createElement(name);
    element.setAttribute(MARK, '');
    for (const [key, value] of Object.entries(attributes))
      element.setAttribute(key, value);
    if (text !== undefined) element.textContent = text;
    document.head.append(element);
  }
}

/**
 * The first response for a public resource address on the host. `next()`
 * returns the page the host would serve, with its headers. A found resource
 * gets its head; a missing one keeps the page with status 404; when the Pod
 * fails or is slow, the plain page goes out and the app reads in the
 * browser. Nothing is cached: the Pod's data changes without a deploy.
 */
export async function publicPage(
  request: Request,
  next: () => Promise<Response>,
  options: PublicPageOptions,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return next();
  const page = await next();
  const url = new URL(request.url);
  const production = new URL(options.origins.production).origin;
  const preview = options.origins.preview && new URL(options.origins.preview).origin;
  // Other addresses of the same deploy: the app moves to its own origin.
  if (url.origin !== production && url.origin !== preview) return page;
  if (page.status !== 200 || !page.headers.get('content-type')?.includes('text/html'))
    return page;

  const headers = new Headers(page.headers);
  headers.set('Cache-Control', 'no-store');
  if (url.origin === preview) headers.set('X-Robots-Tag', 'noindex');
  const plain = (status: number) => new Response(page.body, { status, headers });

  let found: Lookup;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The deadline holds even for a lookup that does not stop on the signal.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const reason = new DOMException('The Pod did not answer in time.', 'TimeoutError');
      controller.abort(reason);
      reject(reason);
    }, options.timeout ?? 3000);
  });
  try {
    found = await Promise.race([
      options.lookup(url, url.origin, controller.signal),
      deadline,
    ]);
  } catch {
    // Not a 404 and not cached: the resource may well exist.
    return plain(200);
  } finally {
    clearTimeout(timer);
  }
  if (!found) return page;
  if (found.kind === 'missing') return plain(404);

  const head = { ...found.head, noindex: found.head.noindex || url.origin === preview };
  const html = renderHead(await page.text(), head);
  for (const name of ['Content-Length', 'Content-Encoding', 'ETag', 'Last-Modified'])
    headers.delete(name);
  return new Response(request.method === 'HEAD' ? null : html, {
    status: 200,
    headers,
  });
}
