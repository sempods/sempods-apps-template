// The skeleton's themes: one CSS file per theme in src/themes/, which sets the
// palette roles of the UI kit's theme contract (--primary, --background, …)
// in light and dark mode. An app imports one of them in its src/index.css;
// its icon takes that theme's primary colour.
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ifPresent, readJson } from './json.mjs';
import { SKELETON } from './paths.mjs';
import { UI_KIT } from './sdk.mjs';

export const DEFAULT_THEME = 'sage';
const THEMES_DIR = join('src', 'themes');
// The import line in src/index.css; apps from before the UI kit import their
// theme in src/main.tsx.
const IMPORTS = [
  ['index.css', /^@import '\.\/themes\/([a-z-]+)\.css';$/m],
  ['main.tsx', /^import '\.\/themes\/([a-z-]+)\.css';$/m],
];

/** The theme names the skeleton ships, the default first. */
export function themeNames(skeleton = SKELETON) {
  const names = readdirSync(join(skeleton, THEMES_DIR))
    .filter((file) => file.endsWith('.css'))
    .map((file) => file.slice(0, -'.css'.length))
    .sort();
  return [DEFAULT_THEME, ...names.filter((name) => name !== DEFAULT_THEME)];
}

/**
 * A custom property's light and dark colour, from
 * `--name: light-dark(#light, #dark)`; undefined when the theme lacks it.
 */
export function tokenColours(css, property) {
  const match = css.match(
    new RegExp(
      `(?:^|[\\s;{])--${property}:\\s*light-dark\\((#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})\\)`,
      'i',
    ),
  );
  return match
    ? { light: match[1].toLowerCase(), dark: match[2].toLowerCase() }
    : undefined;
}

/**
 * The icon's colours for a theme file: the primary role as the square and the
 * text on it as the letter, in light and dark mode. A theme from before the UI
 * kit gives its --sempods-accent tokens instead.
 */
export function iconColours(css) {
  const pair = (background, letter) => {
    const square = tokenColours(css, background);
    const text = tokenColours(css, letter);
    return square && text ? { square, text } : undefined;
  };
  const found =
    pair('primary', 'primary-foreground') ??
    pair('sempods-accent', 'sempods-on-accent');
  if (!found)
    throw new Error(
      'the theme sets no --primary and --primary-foreground in light-dark(#light, #dark)',
    );
  const { square, text } = found;
  return {
    light: { background: square.light, letter: text.light },
    dark: { background: square.dark, letter: text.dark },
  };
}

/** The theme an app imports, if it imports one of these. */
export function appTheme(appDir) {
  for (const [file, pattern] of IMPORTS) {
    const source = ifPresent(() =>
      readFileSync(join(appDir, 'src', file), 'utf8'),
    );
    const name = source?.match(pattern)?.[1];
    if (name) return name;
  }
  return undefined;
}

/** The CSS of a theme file in an app or in the skeleton. */
export function themeCss(dir, name) {
  return readFileSync(join(dir, THEMES_DIR, `${name}.css`), 'utf8');
}

// The colours when an app imports no theme the tooling can read: the
// defaults of the SDK's surfaces and the UI kit's palette, so the page, the
// startup splash and the SDK's startup screen agree.
export const PLAIN_COLOURS = {
  background: '#f7f9f7',
  darkBackground: '#131b18',
  text: '#26382f',
  darkText: '#e5ede8',
};

// The roles of the theme contract the tooling reads: the generated page and
// manifest take the background, the foreground and the primary; the monogram
// pnpm run icon draws takes the primary and the primary foreground.
export const PAGE_ROLES = ['background', 'foreground', 'primary'];
export const MONOGRAM_ROLES = ['primary', 'primary-foreground'];
const CONTRACT_FORM = 'light-dark(#light, #dark) with six-digit hex colours';

/** The value a theme gives a custom property, or undefined. */
function declaredValue(css, property) {
  return css
    .match(new RegExp(`(?:^|[\\s;{])--${property}:\\s*([^;}]*)`, 'i'))?.[1]
    .trim();
}

/** Whether an app follows the UI kit's theme contract: it declares the kit. */
function onThemeContract(appDir) {
  const pkg = ifPresent(() => readJson(join(appDir, 'package.json')));
  return pkg?.dependencies?.[UI_KIT] !== undefined;
}

/**
 * The roles the tooling cannot read from the theme an app imports, one
 * sentence each that names the theme file and the property: a role the theme
 * lacks or writes in another form than light-dark(#light, #dark). Only an app
 * on the UI kit's theme contract is checked, and only when the theme file it
 * imports exists; without one the plain colours apply.
 */
export function themeProblems(appDir, roles = PAGE_ROLES) {
  if (!onThemeContract(appDir)) return [];
  const theme = appTheme(appDir);
  const css = theme && ifPresent(() => themeCss(appDir, theme));
  if (css === undefined) return [];
  const file = `apps/${basename(appDir)}/src/themes/${theme}.css`;
  return roles.flatMap((role) => {
    if (tokenColours(css, role)) return [];
    const value = declaredValue(css, role);
    return [
      value === undefined
        ? `${file} sets no --${role}; add it as ${CONTRACT_FORM}`
        : `${file} sets --${role} to ${value}; write it as ${CONTRACT_FORM}, for a light-only theme the light colour twice`,
    ];
  });
}

/**
 * The colours of the theme the app imports, before its stylesheet loads: the
 * light background of the theme for the web app manifest's launch screen and
 * the light primary as a stable brand colour for installed chrome (widely
 * supported manifest colours are static), and the light and dark background
 * and text for the page's theme-color meta elements and its startup splash.
 * Throws when an app on the theme contract imports a theme without them.
 */
export function manifestColours(appDir) {
  const problems = themeProblems(appDir);
  if (problems.length > 0) throw new Error(problems.join('\n'));
  const theme = appTheme(appDir);
  const css = theme && ifPresent(() => themeCss(appDir, theme));
  const background = css && tokenColours(css, 'background');
  if (!background) return PLAIN_COLOURS;
  const primary = tokenColours(css, 'primary');
  const text = tokenColours(css, 'foreground');
  return {
    background: background.light,
    darkBackground: background.dark,
    theme: primary?.light ?? background.light,
    text: text?.light ?? PLAIN_COLOURS.text,
    darkText: text?.dark ?? PLAIN_COLOURS.darkText,
  };
}
