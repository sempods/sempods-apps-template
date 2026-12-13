# Check a screen visually

The owner judges an app by what they see. Before reporting a screen as done,
look at it the way they will and fix what fails; the [app workflow](app-workflow.md)
says when.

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
its own design system (`--ui none`) does not import the kit's stylesheet, so
the command skips it: check its contrast with the design system's own means
and on the screenshots.

## Look at the real states

Open the app as its audience would, in a fresh anonymous session for a
public reader or signed in to the test context. Capture each of these states.

- at 375px wide and at desktop width;
- in light and in dark mode;
- with real states: the empty list, a few items, as many items as the real
  data will hold (the size the [app workflow](app-workflow.md) has you
  choose) with long names, an open item or dialog, and a notice (for example
  after a refused change or with read-only access).

Without a Pod, a sign-in app shows only its sign-in screen. You can build a
[local preview](app-workflow.md#try-it-and-recover-deliberately) to check
layout, search and Back with many synthetic records. Record which states
you saw and which still need a browser or a real Pod.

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
- The empty state says in one friendly line what to do next.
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
ask for a short verdict before moving on. Record the states checked, the
widths and modes, and the owner's verdict under Tested in the app's
`NOTES.md`; design choices made on the way go under Design.
