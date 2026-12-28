# Configure and describe the app

Describe what someone can actually do with the app. A site build can
provide a page and metadata for a marketplace. Submitting the listing needs
the owner's decision. Check that the description, example records and
screenshots are safe to publish even for a draft.

## Keep the configuration in apps.json

`apps.json` has `schemaVersion: 2` and an `apps` array. Each entry records
`id`, `language`, `path`, `devPort` and `pwa`, plus optional `routes`,
`resources`, [listing status](publish.md#show-an-app-as-a-draft) and
[`wasm`](publish.md#script-policy-and-custom-headers). WebAssembly is off
by default. Opting in enables compilation across the entire site.
Only `pnpm run configure-site` writes the optional `site` and regenerates
every app's configuration from it. Do not add other deployment fields.

An optional `catalog` supplies `lang`, `name` and an optional `description`
for the overview. Translate the texts as in `app.json`. The optional
`publisher` is the person or team's HTTPS WebID. Choose a `theme` that
fits most apps from `sage` (default), `calm`, `fresh`, `playful` or `warm`.

## Describe the app in app.json

`apps/<id>/app.json` belongs to the owner and says what the app is, with the
field names of a web app manifest:

```json
{
  "lang": "de",
  "name": "Einkaufsliste",
  "description": "Was im Haushalt fehlt, für alle.",
  "categories": ["shopping"],
  "description_localized": { "en": "What the household needs, for everyone." }
}
```

- `lang` is the language the texts are written in, one the app is shown in.
- The optional [`webMcp` declaration](web-mcp.md) identifies public sources
  for visitors. It stays out of the web app manifest. Leave it absent
  unless the owner chose the sources.
- `name` is the app's only title, and `short_name` an optional shorter one for
  a home screen. A name needs no translation; add `name_localized` only when
  it differs, such as `{ "en": "Shopping list" }`.
- `description` is one short sentence, at most 120 characters, for the
  sign-in screen, the installed app and the overview. An app shown in both
  languages (`"language": "auto"` in `apps.json`) needs it in the other
  language as `description_localized`.
- `categories` takes the web app manifest's known categories, such as
  `shopping`, `productivity` or `lifestyle`.
- The installed app's manifest takes these texts, their translations and the
  categories; a browser shows the translation for its language where it
  supports them. `pnpm run build-site` also publishes them, with the detail
  text, as the app's description `app.jsonld`, which the overview, an app
  store and other sites read.
- An optional longer text for the app's page in the catalog
  (`/apps/<id>/`) goes into `details.md` next to `app.json`, in `lang`, and
  into `details.en.md` or `details.de.md` for the other language. Write
  plain Markdown: headings from `##`, links only to `https://` addresses,
  images only from below the app's path (for example `/konsum/screenshot.png`
  from its `public/` folder), no HTML. Use the agreed purpose and keep it short.
- An app shown in one language may still carry the other language's
  `name_localized`, `description_localized` and detail text. The app itself
  stays in its language; its page in the catalog, `app.jsonld` and a store
  can list it in both.
- `screenshots` shows the app in a browser's install dialog, on its page in
  the catalog and in a store; see [Add screenshots](#add-screenshots).

Describe a useful moment in the app. A data explorer's texts could read:

- `description`: "Find out who played at a concert.", in German
  "Finde heraus, wer bei einem Konzert gespielt hat."
- `details.md`, where an image's alt text labels the screenshot:

  ```markdown
  Pick a concert and see who was on stage. Open a connection to see where
  that information comes from.

  ![A concert, its line-up and the source of each entry](/concerts/screenshot.png)
  ```

Use the words the app's users use in each of its languages, and explain a
technical term only where the reader needs it to act. Do not promise more
than the app does: say where data is stored or who can see it only as the
app actually provides it. Match the
app's own tone: a shopping list can simply say "Your shopping list."

### Add screenshots

Offer screenshots once a screen has passed the [visual check](visual-check.md):
its 375px view becomes a `narrow` screenshot for phones, its desktop view a
`wide` one. Show a useful moment with synthetic records in the test context,
never real data or a person's name, and capture only the viewport, in light
mode unless the owner prefers dark. Two to four of each form factor are
enough. Propose useful moments and let the owner review them.

Save each as PNG, or JPEG for photos, below the app's `public/` folder and
list it in `app.json` in the order to show:

```json
"screenshots": [
  {
    "src": "screenshots/list-narrow.png",
    "sizes": "750x1334",
    "type": "image/png",
    "form_factor": "narrow",
    "label": "Die Einkaufsliste mit drei offenen Einträgen",
    "label_localized": { "en": "The shopping list with three open items" }
  },
  {
    "src": "screenshots/list-wide.png",
    "sizes": "1280x800",
    "type": "image/png",
    "form_factor": "wide",
    "label": "Die Einkaufsliste neben dem Vorrat"
  }
]
```

- `src` is the file's path below `public/`; the build publishes it below the
  app's path, `/<id>/screenshots/list-narrow.png`. `callback/` is the
  sign-in's path, and the build stops with a screenshot there.
- `sizes` is the image's width and height in pixels. A 375px view captured
  at twice the resolution is 750 pixels wide.
- `form_factor` is `narrow` (a phone) or `wide` (a desktop window).
- `label` says what the screenshot shows, in `lang`, as alt text does;
  `label_localized` holds the other language. The installed app's manifest
  takes `label` only; the app's page and `app.jsonld` take both.

`pnpm run check` compares each file with its entry and with what Chrome's
install dialog shows: every side from 320 to 3840 pixels, the longer side
at most 2.3 times the shorter, all screenshots of one form factor in the same
aspect ratio, and at most eight in all: Chrome reads only the first eight,
of either form factor. Capturing every view of a form factor at the same
window size keeps them in one shape. Screenshots are not cached
for offline use; keep each file small, a few hundred kilobytes at most. Run
`pnpm run regenerate` after changing them. The [publish guide](publish.md#where-screenshots-and-the-apps-page-appear)
says where they appear.

## Keep generated files in sync

`pnpm run check` reports a missing translation or a detail text outside these
rules. Do not hand-edit `apps/<id>/src/sempods.generated.ts` or
`apps/<id>/vite.sempods.generated.ts`. Their owning generator controls
identity, callback, base path, page title and PWA configuration from
`apps.json` and `app.json`; the Vite configuration holds the app's data and
calls `@sempods/apps/vite`, which each app declares in its `package.json` at
the tooling's version. `index.html` has no `<title>` of its own; the
generated plugin `pageTitle` in `vite.config.ts` adds the name and fills the
startup splash in `index.html` (the app's icon and name until the script
runs and the SDK's startup screen takes over). To rename an
app or change its texts or categories, change `app.json` and run
`pnpm run regenerate`; the page, the sign-in screen, the installed app and the
overview follow. The ID and path stay; `pnpm run icon <id>` draws the
monogram's new letter. `new-app` creates new apps only; rerunning it does not reconfigure
an existing app. `configure-site` changes the published identities of all
apps. If a requested configuration change needs a command not shipped yet,
explain that limitation to the owner; they can request it from the sempods
apps project. Do not delete/recreate the app or patch generated files as a
workaround. The tooling package `@sempods/apps` under `node_modules` is not
app customization space; after a tooling change to the generator,
`pnpm run regenerate` rewrites the generated files.
