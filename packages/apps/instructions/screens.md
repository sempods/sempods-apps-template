# Build the app interface

Use the [screen layout](#build-the-screen), [UI kit](#ui-kit-components),
[interaction patterns](#appearance-and-interaction) and
[addresses](#give-screens-their-own-addresses) as the task needs.
Apply repository-wide design rules and recorded per-app exceptions.
For a reader, prioritize the content or visualization. An editorial page
may lead with the story and a graph with the selected resource. Keep
technical configuration out of the main interaction.

## Own design system

Some repositories require another design system than the UI kit for every
app, such as a company's Tailwind design system. Create those apps with
`--ui none` and the repository's theme, and record both in the owner section
of `AGENTS.md` so every new app gets them:

```sh
pnpm run new-app <id> --title "<title>" --text-language en \
  --theme <name> --ui none
```

- **`--ui none`** creates the same frame (header, `AppAccess`, `Notices`, the
  overview, the editor and the creation form) from native elements and a
  small `src/Dialog.tsx` on the browser's `<dialog>`, without `src/examples/`,
  `lucide-react` and the kit's stylesheet. Replace these elements with the
  design system's components and keep their behaviour. Where this workflow
  names a kit component (`ScreenDialog`, `ActionButton`, `ContextSwitch`, …),
  use the design system's counterpart for the behaviour it describes. The
  app still imports the router (`useNav`, `replaceUrl`, `AddressModel`,
  `Nav`) and `I18nProvider` from `@sempods/app-ui`, which has no entry point
  without components yet; a lint rule that bans the kit has to allow these
  names. `pnpm run check:theme` checks only apps on the kit's stylesheet:
  check the contrast with the design system's own means and on the screens.
- **A repository theme**, `themes/<name>.css` at the repository root, sets
  the [roles the tooling reads](colours.md#roles-the-tooling-reads) once for
  all apps; `--theme <name>` offers it beside the skeleton's themes. Name it
  in lowercase words joined by hyphens and not after a skeleton theme (sage,
  calm, fresh, playful, warm): such a name keeps choosing the skeleton's
  theme, and `pnpm run check` reports the clash. `check` holds every
  repository theme to all four roles, as `new-app` draws the icon from it.
  `new-app` copies it to the app's `src/themes/`, and the app owns that copy:
  to bring a later change of the repository theme to an app, copy the file
  there again, then run `pnpm run regenerate` and `pnpm run icon <id>`.
- **The SDK's tokens.** The SDK's sign-in, dialogs, editor and notices read
  `--sempods-*` tokens. Without the kit's stylesheet, the app's
  `src/index.css` sets them from the theme's roles; point each at the
  design system's token instead. A token left unset keeps the SDK's sage
  default, the font `system-ui`.

  | Token | For |
  | --- | --- |
  | `--sempods-bg`, `--sempods-text`, `--sempods-muted` | Surface, text and secondary text |
  | `--sempods-line`, `--sempods-field-line` | Separators; field borders, 3:1 against the surface |
  | `--sempods-accent`, `--sempods-on-accent` | Accent and the text on it |
  | `--sempods-primary-bg`, `--sempods-primary-text`, `--sempods-primary-border` | Primary actions |
  | `--sempods-secondary-bg`, `--sempods-secondary-text`, `--sempods-secondary-border` | Secondary actions |
  | `--sempods-focus` | Focus outline |
  | `--sempods-danger`, `--sempods-warning` | Errors and warnings in notices |
  | `--sempods-font`, `--sempods-radius` | Font family and corner radius |

  The installed packages define them: the kit's mapping in part 3 of
  `node_modules/@sempods/app-ui/styles.css`, the notice colours and the
  frame an app dialog gives the editor (`data-sempods-frame`,
  `--sempods-frame-*`) in the SDK's `react-authoring.md`.
- **Light mode only.** For a design system without dark tokens, write the
  theme's roles as single hex colours and pin `color-scheme: light`, as the
  [colour workflow](colours.md#roles-the-tooling-reads) describes.
- **The icon.** Without an `icon.svg` of the app's own, `pnpm run icon <id>`
  draws the monogram from `--primary` and `--primary-foreground`, and
  `pnpm run check` reports a missing `--primary-foreground` until the theme
  sets it.

A lint rule for all apps of the repository, such as a ban on raw controls in
favour of a design system, goes in one root file, for example
`oxlint.<name>.json`, that each app's `.oxlintrc.json` names under `extends`:
`"extends": ["../../oxlint.<name>.json"]`. `pnpm run check` then applies it
in the workspace and in the standalone check, which copies the files an
app's lint config extends; keep them inside the repository. Add the entry to
a new app's `.oxlintrc.json` too.

## Build the screen

Start from the skeleton's working access and navigation. Choose the visible
layout for the task. The skeleton has `AppAccess` beside the overview, the SDK components,
and a header with the app's icon and name, the app's icon actions and a menu
button (`HeaderMenu`) whose "Pods & sharing" opens `AppAccess` as a dialog
(`open` with `onClose`, and the menu's `ref` as `focusTarget`, so the focus
returns to the menu button). That dialog lists each Pod in a row whose
**⋯** button holds its actions, and connects another Pod as a step.
**Remove from this device** signs a Pod out and forgets it in one step. An
app with `firstSignIn: 'silent'` passes `signOut` to `AppAccess`, so a
person can sign out and stay signed out: a removed Pod signs in again on
the next visit. `AppAccess` shows sign-in as a gate above the
content, and the SDK's `<Notices />` host, rendered once beside it, shows its
outcomes and the app's own app-wide notices (`useNotice`, as
`NewVersionNotice.tsx` does) in one stack outside the page's flow. The app
adds no sign-in screen or loading panel of its own and no paragraph for an
app-wide message; a row's outcome stays at the row (below). The
SDK owns connection, editing and recovery behavior; use the reference rather
than rebuilding those facilities. The layout and the UI kit are the shared
identity the SDK's `ai-app-builder.md` asks to keep; the visual direction,
name and icon it asks to choose per app come from the design conversation.

For an editor, adapt the mounted `src/OverviewScreen.tsx` to the moment from
the design conversation. For a different vocabulary, adapt the fields in `src/note.ts`,
the overview, the editor in `src/NoteEditor.tsx`, the creation form in
`src/NewNote.tsx`, the shared row in `src/NoteRow.tsx`, the local interaction
in `src/demo/Notes.tsx` and the [data contract](data.md#describe-the-data-contract) in
`data/`. If you keep the optional collection example, update its
cards and form to use the same fields. Keep the source badge when
several contexts are shared, the read-only mark, the retry notice for each
failed context and the grouping by subject. The `items/:id` address includes the
source when one is known. A link without a source lets the person choose the
description to open. Rename the resource pattern in `apps.json` and
`src/places.ts` together if the app needs a different address.

Use the layouts in `src/examples/` where they fit. In an overview keep its
read, creation and editing paths when adapting a layout. For **separate
lists** these examples are ready to mount inside `TargetScreen` with the
[header switch](data.md#choose-where-new-entries-go-and-whether-areas-are-separate-lists) and `<AccessNotice only="write" />` beside
the screen. Pass `nav={nav}` to the example in place of `OverviewScreen`.

- `ListScreen.tsx` shows checkable rows, a Done group, Delete and a bottom
  input bar. Its SDK notices keep pending writes and recovery on the row.
- `CollectionScreen.tsx` shows notes as cards with a title and preview.
- `LogScreen.tsx` groups entries by day and offers today in the date field.

Keep the generated runtime, provider and frame when adapting a screen. Choose
the layout for what the person wants to do first. For example, a watering
log might open with the plants due today.

### Markdown notes

An item with a title and longer notes, such as a task, a recipe or a
journal entry, can keep its notes as Markdown with the UI kit's opt-in
entry `@sempods/app-ui/markdown`: read the kit's README, "Markdown text",
and add its optional peers only to an app that uses it, the Tiptap packages
at one version:
`pnpm add --dir apps/<id> react-markdown @tiptap/core @tiptap/pm @tiptap/react @tiptap/starter-kit @tiptap/extensions`.
Build on the collection example and the kit's recipe:

- A new item starts with its title: the form asks for the title and
  creates the item, and its notes stay empty until the person adds them. A
  creation dialog may hold the same `MarkdownField`, which shows only
  **Add text** while there is none. Name where the item goes beside the
  add action, for example `useContexts().selected?.label` in an app that
  switches contexts, so nobody creates into a list they did not mean.
- The item's dialog is one `ResourceEditor` in a `ScreenDialog`: the title,
  the app's own draft actions (done, a day with `DateChooser`, a priority)
  and the `MarkdownField` change one draft, which one **Save** writes.
  Keep these actions in the draft, not in field updates that write on
  their own. For notes that fill the dialog's remaining height and scroll
  inside, give `MarkdownField` `fill` (the kit's “Filling the height”).
- `MarkdownField` opens existing notes formatted for reading; **Edit
  text** switches to writing and **Preview** shows the same draft as it
  will read. A place that only shows the notes uses `MarkdownView`, the
  renderer of that preview. An overview links each item by its title, as
  the collection example does; for a glance at the text, replace that
  card's plain start of the text, which would show Markdown's characters,
  with `MarkdownView` and `maxBlocks` (the kit's “An excerpt”).
- Declare the notes `optional` and without `trim`, as the kit's recipe
  does, so an empty text leaves the field absent and Markdown keeps its
  line breaks.
- Check at 375px, light and dark, with notes longer than the screen: Tab
  moves from the title through the draft actions and the notes to
  **Save**, while reading and while writing; Escape asks before an unsaved
  edit is lost; the long notes scroll inside the dialog and **Save** stays
  reachable.

### UI kit components

Build further parts from the UI kit, `@sempods/app-ui`, as its reference
describes, and style them with Tailwind classes on the theme's roles
(`bg-background`, `text-muted-foreground`, `border-input`):

- `ScreenDialog` for an item or action screen that follows the address: full
  screen on phones, roomy on desktop. Close it through the SDK's guarded
  close (`editor.close()`, then `nav.close(…)`), as the list example does.
  On phones it keeps clear of the notch and the home indicator by itself, so
  add no `env(safe-area-inset-*)` inside it; a bar fixed outside it, as in
  the list example, keeps its own. An editor in it is a `ResourceEditor`
  with `presentation="plain"`, as in the skeleton: its actions become the
  dialog's footer, which stays while the fields scroll. An own form there,
  such as a creation form, ends with `ScreenDialogFooter` for the same
  footer. Add no footer, divider or gutter rules of the app's own.
- `HeaderMenu` for the header's menu and an item's menu, with groups of
  checked choices: two or three as a section of the menu
  (`display: 'section'`), for example a View with Zen and List, more as a
  submenu. `disabled` keeps an action or choice visible that is not available
  now; `variant="ghost"` quiets the menu repeated on each row. The kit's
  README has recipes for secondary actions on rows and a list menu with
  unavailable choices.
- `ActionButton` and `ActionLink` for the app's own actions in the theme's
  variants: one primary action per screen, other actions `secondary` or
  `ghost`, icons from `lucide-react` with a `label`; `ActionGroup` for a row
  of them. Actions side by side that should look alike share one variant:
  `HeaderMenu` is `secondary` by default, and a `ghost` action beside it
  differs, most visibly in dark mode. `ActionLink` is an action with an address (`{...nav.link(place)}`).
  `nav.link` marks a link to the shown place with `aria-current="page"`; views
  with addresses of their own, such as two lists as tabs, are such links
  drawn with `buttonVariants({ variant: 'ghost' })`, which shows the current
  one as chosen. Compare no places by hand for it.
- A flat list toolbar, when the owner wants views as tabs with the list's
  actions on one line, follows the kit README's recipe "Views on one
  baseline": the views stay `nav.link` links inside a `nav`, and the current
  one is underlined on the strip's shared edge by `aria-current`, not by the
  pointer. A list-wide action, such as deleting the done items, goes at the
  end of the strip, outside the `nav`. The list header's icon actions (add,
  reload, the menu) are `ActionButton variant="ghost" shape="round-sm"` with
  a `label` and `HeaderMenu variant="ghost"`: transparent at rest, with their
  hover, press and focus feedback. Keep the recipe's `select-none` and
  transparent tap highlight on the links, and remove no focus outline
  (`outline-none`), so Tab and Shift+Tab show the kit's outline, also in
  forced colours. `ghost` on these controls leaves `data-secondary` and the
  app's other secondary actions as they are; the palette, root font size and
  44px targets stay the app's.
- Deleting one row and deleting the listed items show the same trash glyph:
  the row's `RemoveButton` without children, and `<DeleteIcon />` from the UI
  kit in the list-wide action, both 1rem, with no icon import or size of the
  app's own ("Delete actions" in the kit's README). The button's name and its
  confirmation say what is deleted ("Delete: Buy milk", "Delete 3 done
  items").
- `WorkspacePanel` for filters or details over a canvas or a map that stays
  usable beside them, and `SuggestField` for a search or address bar with
  suggestions the app finds as the person types; `suggest={false}` keeps
  them closed for text the app does not search, such as an exact address.
- `DateChooser` for the SDK's `date` field, `ChipGroup` and `Chip` for
  filters, and the shadcn components (`Input`, `Textarea`, `Select`,
  `DropdownMenu`, …) for the rest.
- `ContextSwitch` from `@sempods/app-ui` (also re-exported by
  `src/examples/ContextSwitch.tsx`) in place of the `<h1>` for an app that
  works in one of several contexts at a time, labelled in the person's words:
  `label` ("List") and `texts` for each of its messages that would say
  "context" ("Share lists …", "Loading lists …", "No readable lists
  shared."), in both languages from `src/texts.ts`. It only selects; see
  [sharing more](data.md#let-the-person-share-more-or-change-access).
- `SourceBadge` for a view that combines contexts or Pods, as the
  overview and the new-note dialog use it: it names where an entry comes
  from with `useContextSources().of(row)`, called once per screen. Show the
  same badge under an entry's title, in its details, beside each area of a
  grouped confirmation and as the selected value of a labelled destination
  control ("Save in", the kit's “A destination control with sources”). In
  one Pod it shows the context's label ("Tasks · work"); once a second Pod
  is connected, every badge adds the Pod's label. The text is the identity;
  a quiet tint (`--source-tint-0` to `-7`, checked by `check:theme`) only
  decorates it. The badge never acts: actions stay on the row or the
  control. Build no label from IRIs or `name`. `useContextSources` chooses
  nothing, so `AppAccess` keeps its own context chooser where a flow needs
  one; mount `ContextSwitch` beside the badge only where the app works in a
  selected context. See “Naming a row's source” in `react-authoring.md`.
- `PhotoViewer` for photos an item shows: zoom, pan and swiping between
  them. Keep the shown photo on the history entry with `nav.state`, as the
  kit's recipe “A photo viewer” does, so Back closes the viewer and the
  address stays the item's.
- `src/examples/Preferences.tsx` when the owner wants to choose light or dark
  and the language in the app instead of following the device: two sections
  in the header's menu, stored on the device; the app's other open tabs
  follow a choice at once. Its first lines say how to wire it in, including
  a script in `index.html` that shows a stored appearance on the startup
  splash; the installed app's launch screen before it is the browser's,
  from the manifest. [Check the startup colours](visual-check.md#check-the-startup-colours)
  with `pnpm run check:splash <id>`. Test a reload with the system in the
  opposite mode, a language change with an unsaved edit open and a second
  tab of the app open.
  `src/examples/PreferencesDialog.tsx` puts the same choices and one of the
  app's own (larger text) in a Settings dialog instead, for an owner who
  wants room for more settings or the choices before sign-in: the menu opens
  the kit's `Dialog`, and `AppAccess` shows the same content above the
  sign-in screen. The choices live in `App`, above both; each applies at
  once and Close saves nothing. Offer only this device's presentation there
  (the sign-in screen grants no session) and controls that render in place
  ("App settings before sign-in" in `react-authoring.md`). Its first lines
  extend the splash script so it also shows the larger text. Test both
  entry points with the keyboard and at 375px, light and dark.

A component the UI kit lacks can come from `shadcn add` (the CLI as a
development dependency of the app); it is then the app's own code. Copying a
component out of the package to change it is a deliberate choice, recorded
under Decisions in `NOTES.md`: package updates no longer reach the copy.
Never edit anything under `node_modules`.

### Appearance and interaction

- New apps start with sage, outlined primary actions (`data-actions="inverted"`)
  and text secondary actions (`data-secondary="text"`). These are defaults, not
  requirements. The app's colours come from its theme,
  `src/themes/<name>.css`, imported in `src/index.css`: palette roles of the
  UI kit's theme contract (`--primary`, `--background`,
  `--muted-foreground`, …), which colour the app's components and, through
  the kit's bridge, the SDK's. A request about the look changes roles or
  variants, never single components: "a warmer palette" changes the palette
  roles, "filled action buttons" sets
  `data-actions="solid"` on `<html>` in `index.html`, "outlined secondary
  actions" `data-secondary="outline"`. Do not set the `--sempods-*` tokens
  (only an app on its [own design system](#own-design-system) maps them) or
  give components colour values of their own. After any change to the theme
  or the variants, run `pnpm run check:theme <id>`; fix the roles it names
  and run it again until it passes. It skips an app on its own design
  system, which checks the contrast as that section says.
- Keep the skeleton's `build.cssTarget: 'esnext'` in `vite.config.ts`: native
  `light-dark()` lets an app appearance choice override the device preference.
- The generated HTML and PWA manifest take their initial colours from the
  theme; run `pnpm run regenerate` after changing it. `src/main.tsx` keeps
  the browser's theme colour in step with the resolved `--background` when
  the system changes appearance, through `followBrowserTheme()` from
  `@sempods/apps/browser-theme`. After applying an explicit appearance
  choice, call `syncBrowserTheme()` from there (the Preferences example
  does this).
  To own a browser colour independently, remove `data-sempods-theme` from its
  `<meta name="theme-color">` and give it a colour instead of the placeholder.
  The manifest keeps the light background for startup and the light primary
  as a stable installed-app brand colour; browser/installed chrome support
  depends on the platform. Existing app files remain the owner's.
- Keep `src/index.css` as the skeleton has it: the layer order first, then
  Tailwind, the UI kit and the theme; an app on its own design system has
  its token mapping in place of the kit. Put the app's own global rules in
  `@layer base`; an unlayered element rule (`button { … }`) overrides every
  SDK rule, the sign-in screen's included.
- Tick a row with the kit's `Checkbox`, named with `aria-label` ("Done:
  Buy milk"), as the list example does. Its 44px target reaches 12px beyond
  the 20px box, so keep that room beside it (`mx-3`), off the row's link.
  Wrap any other native checkbox or radio in its `<label>`: the label is its
  44px touch target. Controls keep 44px targets.
- A tick shows at once, as in the list example's `useTicks`: the box shows
  the requested state, read-only so it keeps its focus and takes no second
  press, a spinner and a spoken "Saving: …" stand in Delete's place, and
  other rows stay usable. Only `saved` lets the row leave its group or view,
  after a short collapse (180 ms, none with reduced motion) that a list
  read does not end early; group or filter by the tick while it is shown,
  so an empty state appears once the row is gone. Focus in a leaving row
  moves on to the next box that is not saving (read-only), or back to the
  row in its new group when there is none. Any other outcome drops
  the tick and leaves the row's `UpdateNotice`. Keep ticks presentation
  only, per target and screen: the SDK's data stays the confirmed state,
  and nothing is retried or kept as data.
- When the owner finds text or controls too small, make the whole app larger
  as the [sizing recipe](sizing.md) describes: one relative root size, the
  components' public props and a check of the real targets, not restyled SDK
  controls.
- Apps are international: by default (`"language": "auto"`) the UI follows
  the browser, German or English, otherwise English, and the skeleton passes
  that language and locale to the SDK and to `<html lang>`; the UI kit's own
  texts follow the SDK's language. Keep every text of the app in
  `src/texts.ts`, in English and German, and read it with the SDK's
  `useMessages(texts)`; TypeScript reports a text missing in one language.
  Reuse the SDK's own texts where they fit
  (`useSdkLocale().messages.controls`). Write the texts in the owner's words
  for their language and translate the other. Paths and route names stay
  English.
- Format dates and numbers with the SDK locale, `useSdkLocale().format`
  (`dateTime`, `dateOnly`, `number`), so they follow the app's language and
  region instead of the browser default. A stored date the formatter cannot
  show gives `undefined`: show it as stored,
  `format.dateOnly(value) ?? value`, as the log example does.
- A row's open outcome (`UpdateNotice`) takes the row's full width below
  its controls, as in the examples: the row wraps (`flex-wrap`), the notice
  sits in `<div className="basis-full empty:hidden">`, and the name may
  break anywhere (`min-w-0 wrap-anywhere`), so a long name keeps the
  checkbox and Delete on its line. Beside the controls, a long name leaves
  the notice and its recovery actions a few pixels wide on a phone.
- Delete a row with the SDK's `RemoveButton`, which asks in its own dialog;
  `ResourceEditor`'s Delete asks by itself. Ask for other confirmations inside
  the page. Do not use `confirm()`, `alert()` or `prompt()`: embedded browsers
  and webviews may block them and silently answer "cancel".
- An input that adds several items in a row keeps its focus and the phone's
  keyboard, as in the list example: while a creation is pending it ignores
  typing in `onChange`, neither disabled nor `readOnly` (a phone closes its
  keyboard when a focused field becomes read-only); the add button has
  `preventFocusOnPress`; and the submit handler focuses the input before it
  calls `create()`. Only a confirmed creation empties it; a failure keeps the
  draft.
- A `useList` view refreshes by itself after its own confirmed writes and
  when the page becomes visible again, and keeps its rows while it reloads.
  Reload it after an edit in another hook (a `ScreenDialog`'s editor) without
  waiting for the read before the dialog closes. Add an explicit reload only
  for changes it cannot see while the page stays open (another client at the
  same time, `useLoad`/`usePodLoad` reads, raw client calls), with a label
  that differs from the SDK's, for example "Liste neu laden".

An app created before 0.9.0 has the copied kit in `src/ui/` and the router in
`src/routes.ts`. It keeps working; move it to the package only when the owner
agrees, as the tooling's `CHANGELOG.md` describes under 0.9.0.

## Give screens their own addresses

Every app routes through its address model, `src/places.ts`, and
`useNav(places)`, called once in `App.tsx`'s frame. Bookmarks, shared links
and Back work, and every switch, Back and Forward runs through the SDK's leave
policy, so an unsaved edit asks first. The start page is the app's path.
Paths stay English in every UI language (`/<id>/bought`, never a translated
word). Declare every address in the app's `apps.json` entry and run
`pnpm run regenerate`:

- `routes`: literal addresses, one to four lowercase segments, for a view
  (`"bought"`, `"list"`) or a creation screen (`"tasks/add"`). The published
  site answers each from a copy of the page, on every host.
- `resources`: patterns with placeholders for one segment each, for an item
  and its action screens (`"tasks/:id"`, `"tasks/:id/postpone"`). The
  published site answers them through `_redirects` rewrites, which only hosts
  that read it provide ([publish guide](publish.md)). A placeholder's value is
  one segment of letters, digits, `_` and `-`: encode a subject IRI with
  `encodeSubject` from `places.ts`.

The installed app then opens those addresses offline, and sign-in returns to
the address it started from, query included. Sign-in drops the parameters
of its callback (`code`, `state`, `error`, `iss`, `response`), so the app's
own query uses other names. A callback without a matching sign-in, for
example an expired one, returns to the start page: `App.tsx` passes the
runtime's return through `inApp`; keep it there. A literal route wins over a
pattern sharing its prefix (`tasks/add` before `tasks/:id`), so identifiers
must never equal a literal.

In `places.ts`, add a place for each address to `Place`, `format` and
`parse`; `parse` names a known address in another form (a legacy link) by its
canonical one and keeps an unknown or invalid address as it is, so the frame
shows an explicit page for it once the person is connected. An address the
app does not declare in `apps.json` stays not found. Move with
`nav.go(place)` (`{ replace: true }` for a switch in place), render links as
`<a {...nav.link(place)}>` or `ActionLink`, so a modified click opens a new
tab, and leave a screen with `nav.close(fallback)`, which returns to the
in-app place that opened it, or after a direct entry to the fallback.
A view state that Back should undo but a shared link should not carry, such
as an open photo, is a value on the history entry: `nav.state`, written with
`nav.go(place, { state })`. To stay where the person is, call nothing: a
`go` to the shown place with another value adds an entry. The router works
fully in Chromium, from Safari 26.2 and from Firefox 147; older browsers use
a fallback with the limits in the kit's README (“Limits”).

A screen leaves after a write only once the SDK confirms it, and never waits
for the list to read again. A creation screen at its own address
(`"items/add"`) returns to where it was opened from by default. Replace it
with the new item's screen only when the owner asks for that flow, in place,
so Back does not return to an empty form:

```tsx
const submit = async () => {
  const result = await creation.create();
  // Any other result stays on the screen with its notice and the draft.
  if (result.kind !== 'created') return;
  nav.close({ kind: 'start' });
  // Or, when asked for: nav.go({ kind: 'item', subject: result.iri }, { replace: true });
  void list.reload();
};
```

A confirmed creation resets the draft, so the next visit to the screen starts
empty. An item screen leaves the same way: after a confirmed save or delete,
or once the editor's guarded `close()` allows it, call `nav.close(…)` and
reload the list without awaiting it, as the list example does. A slow read
then never keeps an empty dialog open.

A resource address names its source Context (`?context=…`, as `places.ts`
does for items): the screen edits that Context, or shows the editor's
`unavailable` problem, never the currently selected one. A link from a list
names the Context the list reads; a link derived from an item screen, such as
"next item" or an action of the same item, names the source the current
address names. Show the not-found page only while a Pod is signed in
(`useAppState().pod`), as `App.tsx` does: a modal before that would cover
the sign-in. Leaving the document (Back past its first entry, a reload,
closing the tab) is not a router move: the SDK's leave prompt covers it.
