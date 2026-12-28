# Check a screen visually

The owner judges an app by what they see. Before reporting a screen as done,
look at it the way they will and fix what fails; the [app workflow](app-workflow.md)
says when.

## Give the owner a preview they can use

Use an existing app's own synthetic preview. For a new app run
`pnpm run dev <id> --demo` and open the printed address exactly as shown,
for example `/notes?demo`. Open it once before using a saved detail link.
An older local preview's service worker can still serve the ordinary app
under `/notes/`. The printed link bypasses that worker and unregisters it
without clearing the sign-in. New local builds use a separate preview port.
The flag only selects the link. Check that an older app has its own demo
entry before trying it.

Adapt `src/demo/Notes.tsx` with the screen. In the starter, open “Buy stamps”,
change the title and save. The list shows the new title. **Reset** or a
reload restores the examples. The demo shares the row, fields, address model,
language and mapping with the real app. Edits live only on this page.
For a [reader](assistant-maintained.md#build-the-reader), reuse its query
and display. Give the owner just the working link and one action from
their domain, the expected result and the reset behavior.

`src/demo/pod.ts` loads the public synthetic `data/examples.ttl` into one
named graph in Oxigraph. Relative IRIs resolve against the examples file,
even on a detail page. Try `?demo=sparse` (a note without text),
`?demo=many` (longer rows), `?demo=slow` (two seconds) and `?demo=fail`
(first read fails, then retry). Adapt the sparse and volume cases with the
domain. Keep generated variations and private test fixtures under
`src/demo/`, outside `public/` and the published contract.

Reopen a detail link and try a fresh tab. Keep the development-only import
in `src/main.tsx` separate from the live runtime even on failure. Check
that the demo never requests a Pod or restores a session. Check the ordinary
address (for example `/notes/`) for the expected SDK access. In production and
hosted previews the ordinary entry applies even with `?demo`. Keep the
demo, its WASM and fixtures out of those builds and their service workers.

- Use the contract examples and realistic variations. For Pod-wide reads,
  see “Demo modes and tests without a Pod” in the installed SDK's
  `local-testing.md`. `createMemoryPod` from `@sempods/app-sdk/testing`
  can exercise actual read queries against synthetic answers. It does
  not emulate context access, writes, Find or sign-in. For editing, exercise the same
  form with local state or simulated replies and label the limits.
- Match expected volume. If unknown, exercise both one sparse record and
  a demanding case such as 30 long subjects or a directory of 2,000 people.
  Include missing images, unexpected text lengths, mixed languages, delay
  and a failed read. A missing count needs a different explanation from
  a real zero. Avoid shaming people for little activity.
- Return from detail to the same scroll position, filters and page. With
  pending edits test slow confirmation, another person's change and
  recovery. Keep the draft and keyboard focus usable. Check that screenshots
  contain only made-up data.

## Check the theme's contrast

For an app on the UI kit's stylesheet, run `pnpm run check:theme <id>`
first. It builds the app, loads its
stylesheet in a browser and checks every role pair of the UI kit's theme
contract in light and dark mode, in every action variant, the ones the page
does not use too. Each failure names the variant, state, roles, colours and
ratio, and the roles to adjust: change those in the app's theme, keeping the
pairs listed alongside readable, and run it again until it passes. A scheme
the theme excludes is reported as not sampled, not as passing. The first run
on a machine may ask for `pnpm run check:theme --install-browser`.

The command checks the palette roles only. Classes on single controls,
images, opacity and interaction states need the screenshots below. An app on
its own design system (`--ui none`) builds without the kit's stylesheet, so
the command skips it: check its contrast with the design system's own means
and on the screenshots.

## Check the startup colours

After changing the splash, theme or appearance settings, run
`pnpm run check:splash <id>`. Omit the ID to check every app. It uses
the same Chromium as `check:theme`. If needed, install it once with
`pnpm run check:splash --install-browser`. Both checks run on demand.

The check builds the app and opens it locally in fresh browser profiles at
375px and 1280px in light and dark mode. It ignores external stylesheets
such as web fonts. A missing local stylesheet fails the check. Once the
styles load, it measures the background of `#splash`, lets the app start
and measures the first SDK startup screen. Use `--json` to see each pair
of colours.

The default follows the device unless the theme fixes `color-scheme` on
the root. Both screens should use that default when the choice is System,
missing or invalid, storage is blocked or only another app has a saved
choice. Startup should leave both apps' preferences untouched.

If either screen changes to a light or dark choice saved in
`<id>:preferences`, the check expects both screens to honour it. If the
splash still shows the default, check the script in the head of
`index.html` against the [preferences example](screens.md#ui-kit-components).
If neither screen responds, the check assumes the app uses the default,
as it would for language-only settings. For an app with an appearance
switch, also confirm that the choice survives a reload.

Check the native launch screen of an installed app [on the device](colours.md#page-installed-app-and-catalog).
It appears before the browser shows the page.

## Look at the real states

Check the relevant states in the preview. With agreed test access, also
open the app as its audience would, in a fresh anonymous session for a
public reader or signed in to the test context.

- At 375px and desktop width, in each supported colour scheme.
- At 320px with long labels and a short viewport for editors. Check wrapped
  actions, sticky footers and the line being typed. A resized window does
  not establish how a real phone keyboard behaves.
- With no records, a few and many, an open item or dialog and a notice such
  as a refused change. Try keyboard navigation and reduced motion.

## Checklist

- Spacing and alignment are consistent; nothing touches the screen edge.
- The hierarchy is clear: one primary action per screen or dialog, other
  actions secondary or quieter.
- Every control has a 44px touch target; a row's checkbox is the kit's
  `Checkbox`, other checkboxes are wrapped in their label. An app made
  larger follows the [sizing recipe](sizing.md)'s checks too.
- Nothing scrolls sideways at 375px.
- At 375px, a row with a long name and an open outcome, such as an
  unconfirmed deletion, shows the notice across the row's width with its
  recovery actions reachable.
- At 375px, with as many items as the real data holds, the first screen
  still shows what the app is for, and Back from an item returns to the
  list as it was, with its search and position.
- The empty state says in one friendly line what to do next. A reader
  never invites someone to create data it cannot save.
- The app does not repeat a message an SDK component already shows.
- The app's icon and name are present in the header and on the sign-in
  gate, also after signing out, when the gate lists the remembered Pod.
- Text and controls keep their contrast in both modes; colours come from the
  app's theme roles, and `check:theme` passes for an app on the kit.
- A bar fixed at the bottom is not covered and leaves room for the content
  above it; a `ScreenDialog` adds no safe-area inset of the app's own.
- An item or action screen (`ScreenDialog`) fills the phone's screen and
  closes with Back, Escape and Close; with an unsaved edit, each asks first.
- A flat list toolbar looks the same at 375px and at desktop width: the
  current view's underline sits on the strip's shared edge, the strip and its
  ghost actions show no surface at rest, a count wraps below its label instead
  of scrolling sideways, and the actions keep their 44px targets at the
  strip's end. On a phone a tap paints no highlight and selects no label; on
  desktop a hover changes only the text or the action's feedback. Tab and
  Shift+Tab show the focus outline on every view and action, also with
  forced colours emulated where the browser tool can. A row's delete and the
  list-wide delete show the same trash glyph at the same size.
- Menus, dialogs and the date chooser work by keyboard: arrows move, Escape
  closes one level, and focus returns to what opened them, also from Pods &
  sharing to the menu button.

## Ask the owner

Fix what fails, then show the owner the 375px screenshot of the main state and
ask about the task, for example “Can you spot what needs watering?” Record
the states checked, widths, modes and the owner's verdict under Tested
in the app's `NOTES.md`. Place design choices under Design.
