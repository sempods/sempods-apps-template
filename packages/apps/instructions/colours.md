# Choose one palette for the app

Start with sage. The ordinary screen, SDK login, dialogs and controls share
its colour roles; a special login theme is unnecessary. Three starting
palettes have light and dark values:

| Theme | Character | Light primary | Dark primary |
| --- | --- | --- | --- |
| `sage` (default) | Quiet green, softly tinted surfaces | `#3e6b56` | `#a2cbb4` |
| `fresh` | Clear petrol, cool surfaces | `#0a6680` | `#5ec6e4` |
| `warm` | Terracotta, cream surfaces | `#9c4128` | `#f0a184` |

Use `pnpm run new-app <id> --theme sage` or change the one theme import in
`src/index.css`. Neutral `calm` and violet `playful` remain available. The
CSS file in `src/themes/` belongs to the app: change role values there,
without copying components or introducing a theme provider. Keep foreground
and background pairs together. Run `pnpm run check:theme <id>` after changes
and inspect the actual screens in both modes. An app on its own design
system has no kit stylesheet for the command to check; see
[own design system](screens.md#own-design-system).

Use roles such as `--background`, `--primary` and `--muted-foreground` in
components. The UI kit maps them to the SDK's `--sempods-*` tokens; do not
maintain a second palette for login. Palette and action treatment are
independent: the starter uses `data-actions="inverted"` and
`data-secondary="text"` on `<html>`. Apps can choose the other documented
button variants without replacing colours.

## Roles the tooling reads

The tooling reads four roles from the theme file's `:root` rule, also
inside `@layer`, not under `@media` or another selector. Declare each role
there once; between several declarations the browser decides by layer and
priority, so `check` asks to keep one. Write each of them as
`light-dark(#light, #dark)` with six-digit hex colours, or as one six-digit
hex colour for the same colour in light and dark mode:
`--primary: #1957ed`. Other notations (`oklch()`, `var()`, a short or
transparent hex colour) work in the browser, but the tooling cannot read them.

| Role | Read by | Without it |
| --- | --- | --- |
| `--background` | `pnpm run regenerate`: page and manifest colours | `regenerate` stops |
| `--foreground` | `pnpm run regenerate`: startup splash text | `regenerate` stops |
| `--primary` | `pnpm run regenerate`: manifest `theme_color`; `pnpm run icon`: monogram | `regenerate` stops |
| `--primary-foreground` | `pnpm run icon`: monogram letter | `check` reports it while the app has no `icon.svg` |

`pnpm run check` names the theme file and the role when one is missing or in
another form. `pnpm run check:theme <id>` checks the contrast of all roles
in a browser for an app on the UI kit's stylesheet.

A theme for light mode only, such as one from a design system without dark
tokens, writes single colours and also sets `color-scheme: light` in its
`:root`. Otherwise the browser's own controls and scrollbars, and the SDK's
surfaces in any token the theme leaves unset, still turn dark in dark mode.
For an app on the kit, `check:theme` then samples light mode only.

A repository whose apps share a design system ships its theme once, as
`themes/<name>.css` at the repository root; see
[own design system](screens.md#own-design-system).

## Page, installed app and catalog

| Surface | Source |
| --- | --- |
| Running page and marked `theme-color` meta elements | Resolved `--background`, including an explicit appearance choice |
| Manifest `background_color` | Light primary, as the installed app's launch screen in both modes |
| Manifest `theme_color` | Light primary, as a static installed-app brand colour |
| Generated monogram | Primary and primary foreground; see [icons](icons.md) |
| Personal overview | `catalog.theme`, default sage |
| Independent app store | Its own palette; app icons retain their identity |

Follow the [screen consistency instructions](screens.md#build-the-screen)
for browser-theme synchronization, explicit appearance changes and page
colour overrides.

The manifest's `theme_color` is one static colour. Do not rely on
`color_scheme_dark` for installed dark-mode bars. Some installed browsers
use `theme_color` for native system bars even while the page's meta colour
changes. The theme's light primary is the fallback in both modes, so it can
also differ from a light page. Android's three-button navigation and gesture
navigation differ. Web code cannot force native bar contrast, remove system
scrims or control every browser/OS version. An OS launch screen is separate
from an in-page splash.

Android draws the installed app's launch screen from the manifest's
`background_color` and icon before the page loads, in one colour for both
modes. A light colour flashes before a dark page, a dark one before a light
page. The light primary, also the square of the generated monogram, sits
between both and runs into the icon.

To override installed colours, replace the guarded `VitePWA` entry in the
`plugins` array of the app-owned `vite.config.ts`, preserving the generated
options and manifest fields. For example, to use sage's light page colour
for installed chrome:

```ts
...(pwa ? [VitePWA({
  ...pwa,
  manifest: {
    ...pwa.manifest,
    theme_color: '#f7f9f7',
  },
})] : []),
```

Set `background_color` in the same object to override the launch screen;
keep it a colour that works before a light and a dark page.
Do not edit generated configuration or change manifest identity to force an
update. Run `pnpm run regenerate` after changing the palette; run
`pnpm run icon <id>` too if its artwork should follow it.

Before claiming device support, test an existing installation and a new one
in both modes, including explicit app appearance opposite to the system.
Record browser/OS versions and navigation mode. Browser emulation verifies
page colours and metadata, not Android's system navigation or iOS chrome.
Installed metadata updates may arrive later than page updates.

References: [manifest theme colour](https://www.w3.org/TR/appmanifest/#theme_color-member),
[Chromium installed navigation colour implementation](https://chromium.googlesource.com/chromium/src/+/0a6ab4f0e2ce17e572b05400ae6eacd7fc5389f0%5E!/),
[Chrome edge-to-edge behavior](https://developer.chrome.com/docs/css-ui/edge-to-edge).
