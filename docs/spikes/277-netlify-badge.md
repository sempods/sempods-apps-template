# Netlify's badge and the scripts an app runs

On 2026-12-29 a new public project on a Free team created in May 2019
started with the badge on. **Production served the built scripts unchanged
only after we turned the badge off.** The public preview passed with
either setting. The temporary project and its deploys have been removed.
The [publishing guide](../../packages/apps/instructions/publish.md#netlify-tested)
keeps that requirement for both Netlify addresses and custom domains.

The mandatory case in [#277](https://github.com/sempods/sempods-apps-template/issues/277)
remains open. No Free team created on or after October 30, 2026 was
available. The recommendation to choose another host for those public
projects follows [Netlify's badge rules](https://docs.netlify.com/manage/projects/powered-by-netlify-badge/)
and the switchable case below.

## What arrived and what ran

Every row covers five pages on public production with the badge on.
The host added an async script tag for `/.netlify/scripts/hud` on all
five pages, including the callback. Both browsers received the same
enforced policy as in the build.

| Build | HUD script responses with HTTP 200 per browser | Chromium executed HUD | What both browsers showed |
| --- | --- | --- | --- |
| Released 0.13.0 | 5/5 | 5/5 | Visible badge |
| Same build with a temporary header | 5/5 | 5/5 | Invisible badge. The frame's inline script was blocked. |
| Packed 0.14.0-dev with generated CSP | 0/5 | 0/5 | The page blocked the added script. No badge frame. |

With the generated policy Chromium reported a request event followed by
a failure. WebKit emitted no request event. Both reported a CSP violation
for the added script. Chromium's JavaScript coverage measured execution
separately. In WebKit we checked responses, violations and frames.

With the badge off, fresh production responses differed from each build
only by a hosting comment. The public CLI preview matched its own build
byte for byte with either setting. Neither case loaded the HUD script.
On 0.14.0-dev, `pnpm run check-deployment` failed the production script
comparison with the badge on, passed it with the badge off and passed on
the preview both times. The policy comparison passed throughout.

## Cached apps

In a persistent Chromium profile, open the 0.13.0 app with the badge on,
wait for its service worker and close the browser. After switching the
badge off, the worker still served HTML containing the script. It ran
online, even after deploying just the temporary header and reopening.
The cached response retained the old policy. Offline the tag remained
but the script did not run.

Deploying 0.14.0-dev with the badge off installed a waiting worker.
The old page still ran the script while showing the update notice.
After closing all windows and reopening, the worker served the new policy
and clean HTML, also offline.

A second profile started on 0.14.0-dev with the badge on. Switching it
off left the blocked tag in the cache. Adding a description meta tag to
`apps/notes/index.html`, rebuilding and publishing changed the worker
without changing the policy. After the update notice and a full close
and reopen, the new HTML had no added script online or offline.

## Repeating the trial

1. Use Node 24.15.0, pnpm 11.28.2 and a separate repository from
   `@sempods/create-apps` and `@sempods/apps` 0.13.0. Generate the
   bilingual `notes` example with SDK 0.11.0. Repeat for the update with
   both 0.14.0-dev packages packed from
   [1354934](https://github.com/sempods/sempods-apps-template/commit/13549340f69cf4e27aab57602e7f962e27c14a87).
2. Configure production and a fixed preview. Build each profile for its
   exact origin. Upload each `site-dist` with Netlify CLI 24.0.1 using
   `netlify deploy --site <test-site-id> --dir site-dist --no-build`
   and either `--prod` or `--alias preview`.
3. For the temporary variant change only the 0.13.0 `_headers`. Keep
   `frame-ancestors 'none'` and add `base-uri 'none'`, `object-src 'none'`,
   `worker-src 'self'` and `script-src 'self'` with four SHA-256 hashes
   of the built inline scripts from the overview, app page and 404 page.
   The same-origin allowance lets the host's script run.
4. Compare the HTML, scripts and headers for `/`, `/apps/notes/`,
   `/notes/`, a direct `/notes/items/<id>` link with a synthetic context
   and `/notes/callback` with dummy parameters. All 60 anonymous GETs
   returned 200 without redirects, with the expected CSP and
   `X-Frame-Options: DENY`.
5. In Playwright 1.66.0 use fresh 375 × 812 touch contexts in Chromium
   160.0.8195.19 and WebKit 27.2 with workers blocked for the initial
   comparisons. Switching from English to German and back worked.
   Sharing passed the expected title and address to a stubbed Web Share API.
   The Pod field took focus, the sign-in button was visible and no
   page overflowed horizontally. Use separate persistent profiles with
   service workers enabled for the cache checks. Request a worker update
   on each online launch and inspect the cached `/notes/index.html`
   alongside the navigation response.

With the badge off on 0.14.0-dev, both browsers on both addresses also
opened a shared note through sign-in, reloaded the same record and
context, saved a new note and found it after reload. Only the Pod
responses were [simulated](../../packages/apps/maintainer/lib/shared-contexts-check.mjs).
The app and callback came from Netlify.

No dedicated real Pod, installed device, native share sheet, Git preview
or custom domain was tested. Both addresses were public. Private login
and the [pre-launch toolbar](https://docs.netlify.com/manage/security/secure-access-to-sites/project-visibility/)
remain unverified.
