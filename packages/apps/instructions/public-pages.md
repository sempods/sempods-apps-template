# Public resource pages

For an app that shows a Pod's public resources without sign-in
(`signIn: 'none'`), such as a story at `/<id>/stories/<slug>`. Opt in when
the owner wants a shared link to a resource to show that resource in a link
preview or a search result. Apps that sign in before they show anything, and
private apps, keep the generated page as it is: their data must not reach a
server, and a preview could show nothing but the app's name anyway.

## Why a shared link shows only the app's name

Every address of an app answers with the same generated page: its title is
the app's name, and the body holds the startup splash until the script runs
and reads the Pod in the browser. Messengers, social sites and search engines
read that first HTML without running the script, so their preview of
`/<id>/stories/<slug>` shows only the app's name.

## How it works

A small function at the host answers the resource addresses. It takes the
generated page as the host would serve it, with its headers, reads the
resource from the Pod without a token and adds the resource's head: title,
description, canonical address, Open Graph tags and, if the owner wants, the
resource as JSON-LD. The body, the scripts and the generated headers stay, so
the app starts as before. In the browser, the app sets the same head whenever
it shows a resource.

Copy [public-page.ts](examples/public-page.ts) into `apps/<id>/src/`. It
imports nothing, so the app and the host's function can both import it:
`publicPage` answers on the host, `applyHead` updates the head in the
browser, and both write the tags of one `PageHead`.

## 1. Describe a resource once

Keep the Pod query and the mapping from rows to the resource in a module
without React, such as `src/story.ts`, so the host's function can import it.
Write imports there with their file names (`./public-page.ts`): the host runs
the function in Deno, which needs them, and the app's TypeScript settings
allow them. Add the head of one resource beside it:

```ts
import type { PageHead } from './public-page.ts';

export function storyHead(story: Story, origin: string, noindex: boolean): PageHead {
  const url = `${origin}/journal/stories/${story.slug}`;
  return {
    url,
    title: `${story.title} · Journal`,
    description: story.summary,
    siteName: 'Journal',
    type: 'article',
    locale: 'en_GB',
    image: story.photo?.src,
    imageAlt: story.photo?.caption,
    noindex,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Article',
      '@id': url,
      url,
      headline: story.title,
      datePublished: story.published,
      image: story.photo?.src,
    },
  };
}
```

- **`url`** is the canonical address: the origin and the resource's own
  address, built from its identifier, the same one the app's `places.ts`
  formats. Never copy the request's path or query into it, so every way to
  reach a resource (a query, an old link) names one address.
- **`description`** is one or two sentences of the resource's own text, as
  plain text. The module escapes every value.
- **`image`** is an absolute HTTPS address that anyone may load without
  signing in. A picture in the Pod that needs a token shows in no preview;
  leave `image` out when the resource has no public one.
- **`jsonLd`** is optional and describes the resource in its domain's terms,
  such as `Article`, `Recipe` or `Event`, with the canonical address as its
  `@id` and `url`. Pass an object: the module writes every `<` as the JSON
  escape `\u003c` (a backslash and `u003c`), which parses back to `<`, so
  text from the Pod cannot end the script element. Never build JSON-LD as a
  string.

## 2. Keep the app and the resource apart

The app's identity has its own place: `app.json` becomes `/<id>/app.jsonld`,
the overview's card and the app's page `/apps/<id>/` with its own Open Graph
tags, which stays the address to share the app
([publish guide](publish.md#where-screenshots-and-the-apps-page-appear)).
A resource page describes only its resource:

- `og:site_name` names the app; title, description, image and JSON-LD are
  the resource's. Never describe the app in the resource's JSON-LD (no
  `SoftwareApplication`) and never put a resource's text into `app.json`.
- The generated `<link rel="alternate" … href="/<id>/app.jsonld">` stays: it
  points to the app that shows the resource.
- Leave the app's `index.html` without a description and Open Graph tags: its
  start page is no resource, and the tags would repeat on every resource page.

## 3. Set the same head in the browser

When the app shows a resource after navigating in the browser, or when an
installed app's service worker answers from its cache, no host function runs.
Set the head in the screen that shows the resource, and reset it when the
screen goes away:

```tsx
import { applyHead } from './public-page.ts';
import { storyHead } from './story.ts';
import { app, profile } from './sempods.generated.ts';

useEffect(() => {
  if (story) applyHead(storyHead(story, location.origin, profile === 'preview'), app.title);
  // Also while the read runs: a direct visit arrives with the host's head.
  return () => applyHead(undefined, app.title);
}, [story]);
```

`storyHead` is the function the host uses, so both write the same tags. The
cleanup runs while the story is still loading too: leaving the screen before
the read ends removes the head the host sent. Let `story` change when the read
settles, for example to `null` for a missing story, so that head goes then as
well and a missing resource keeps no resource head.

## 4. Add the host's function on Netlify

This step is specific to Netlify. Netlify runs an edge function from
`netlify/edge-functions/` before it applies `_redirects`; `context.next()`
returns the generated page that the rewrite of the resource address serves,
with the headers of the generated `_headers`. Write one function per app with
public resources, for example `netlify/edge-functions/journal.ts`:

```ts
import { anonymous, createPod } from '@sempods/client-sdk';
import { publicPage, resourcePath } from '../../apps/journal/src/public-page.ts';
import { app } from '../../apps/journal/src/sempods.generated.ts';
import { readStory, storyHead } from '../../apps/journal/src/story.ts';

// site.production and site.preview of apps.json.
const origins = {
  production: 'https://apps.example.org',
  preview: 'https://preview--apps.netlify.app',
};
// The Pod and context of the app's preset.
const stories = createPod('https://pods.example/alice', { auth: anonymous() })
  .context('https://pods.example/alice/_system/contexts/journal');

export default (request: Request, context: { next(): Promise<Response> }) =>
  publicPage(request, () => context.next(), {
    origins,
    async lookup(url, origin, signal) {
      const slug = /^stories\/([\w-]+)$/.exec(resourcePath(url, app) ?? '')?.[1];
      if (!slug) return undefined;
      const story = await readStory(stories, slug, signal);
      if (!story) return { kind: 'missing' };
      return { kind: 'found', head: storyHead(story, origin, false) };
    },
  });

export const config = { path: '/journal/stories/*' };
```

- `config.path` names exactly the app's resource patterns from `apps.json`,
  never `/<id>/*`: scripts, `sw.js` and `did.json` stay static files.
- `resourcePath` reads the address as `places.ts` does: one trailing slash
  names the same story, and a literal route such as `stories/archive` in
  `routes` stays the app's view, served unchanged, never a story to look up.
- `readStory` reads with the context view's `sparql.select` (the installed
  client SDK's README, “Querying one Context”) and returns `undefined` only
  when the Pod answered and has no such resource. It throws for a `refused`,
  `cancelled` or `stopped` result. It passes `{ signal }` to every SDK call:
  `publicPage` sends the plain page after 3 seconds either way, and the
  signal also stops the read. If the preview build reads another Pod or
  context, choose it by `origin`.
- The root `package.json` already lists `@sempods/client-sdk`, which Netlify
  bundles from `node_modules`. Nothing in `netlify.toml` changes.

### Other hosts (not tested by sempods apps)

Cloudflare Pages Functions and Workers also hand a function the request and
a way to fetch the static answer: pass them to `publicPage` in the same way.
Check that this answer is the app's page for a resource address and keeps the
generated headers. A host that runs no code, such as GitHub Pages, cannot
serve public resource pages.

## What the function answers

`publicPage` decides the response; keep its rules if you change it:

- **Found**: the page with the resource's head, status `200`.
- **Missing**: the Pod answered and has no such resource, for example after
  it was withdrawn. The unchanged page with status `404`; the app starts and
  shows its own not-found state, and previews and search engines drop the
  address.
- **The Pod fails or takes longer than 3 seconds**: the unchanged page with
  status `200`. The app reads again in the browser and offers its retry.
  Never answer `404` here: a short outage would remove the resource from
  previews and search results.
- **Nothing is cached**: every answer carries `Cache-Control: no-store`,
  since the Pod's data changes without a deploy. Do not turn on the host's
  caching for the function (Netlify's `cache: 'manual'`).
- **The preview address** adds `X-Robots-Tag: noindex` and
  `<meta name="robots" content="noindex">`, so search engines keep only the
  published origin.
- **Any other address** of the same deploy, such as the project's default
  address beside the owner's own domain, gets the page unchanged: the app
  moves to its callback's origin there.

## 5. Check without JavaScript

After the deploy, on the published origin and on the preview address, with
the address of a published resource:

```sh
curl -s 'https://<host>/<id>/stories/<slug>' | grep -E '<title>|canonical|og:|robots|ld\+json'
curl -s -o /dev/null -D - 'https://<host>/<id>/stories/<slug>'
curl -s -o /dev/null -w '%{http_code}\n' 'https://<host>/<id>/stories/no-such-story'
```

- The title, `og:title` and `og:description` are the resource's, and
  `canonical` and `og:url` are its address without a query, also when you
  request it with one.
- `og:image`, requested with `curl -s -o /dev/null -D -`, answers `200` with
  an image type.
- The JSON-LD, if any, parses as JSON and describes the resource.
- Check the function's final response for `200`, `cache-control: no-store`,
  `x-frame-options: DENY` and the complete generated `content-security-policy`
  from this build's `_headers`. The executable scripts must be unchanged.
  On the preview address also check `x-robots-tag: noindex`.
- The address with a trailing slash shows the same head and canonical
  address. A literal route under the same prefix, if the app has one,
  answers as before, without the resource's tags.
- The address of a missing resource answers `404`. `netlify dev` answers
  `200` there, because it tries the address again as a `.html` file; check
  this on the deploy.

Then open the address in a browser: the app starts as before, and navigating
to another resource changes the tab's title. Ask the owner to paste the
address into the messenger they share links in. Record the function, the
addresses checked and what was not checked in the app's `NOTES.md`.
