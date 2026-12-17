// The themes an app can start from: the skeleton's, one CSS file per theme in
// src/themes/, and the repository's own in themes/ at its root. Each sets the
// palette roles of the UI kit's theme contract (--primary, --background, …)
// in light and dark mode. An app imports one of them in its src/index.css;
// its icon takes that theme's primary colour.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import postcss from 'postcss';
import { ifPresent, readJson } from './json.mjs';
import { SKELETON } from './paths.mjs';
import { UI_KIT } from './sdk.mjs';

export const DEFAULT_THEME = 'sage';
const THEMES_DIR = join('src', 'themes');
// The repository's own themes, below its root: a repository whose apps share
// a design system ships its theme there once.
export const REPOSITORY_THEMES = 'themes';
// A theme's name, as the import line below can name it.
const THEME_NAME = /^[a-z]+(?:-[a-z]+)*$/;
// The import line in src/index.css; apps from before the UI kit import their
// theme in src/main.tsx.
const IMPORTS = [
  ['index.css', /^@import '\.\/themes\/([a-z-]+)\.css';$/m],
  ['main.tsx', /^import '\.\/themes\/([a-z-]+)\.css';$/m],
];

const cssFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
    .map((entry) => entry.name.slice(0, -'.css'.length))
    .sort();

/** The theme names the skeleton ships, the default first. */
export function themeNames(skeleton = SKELETON) {
  const names = cssFiles(join(skeleton, THEMES_DIR));
  return [DEFAULT_THEME, ...names.filter((name) => name !== DEFAULT_THEME)];
}

/** The names of the CSS files in the repository's themes/, valid or not. */
function repositoryThemeFiles(root) {
  const dir = join(root, REPOSITORY_THEMES);
  return existsSync(dir) ? cssFiles(dir) : [];
}

/**
 * The themes a new app can start from: the skeleton's, then the
 * repository's own that check accepts. `file` is a repository theme's CSS.
 */
export function availableThemes(root) {
  const shipped = themeNames().map((name) => ({ name }));
  const own = repositoryThemeFiles(root)
    .filter((name) => repositoryThemeProblems(root, name).length === 0)
    .map((name) => ({ name, file: join(root, REPOSITORY_THEMES, `${name}.css`) }));
  return [...shipped, ...own];
}

/**
 * What keeps the repository's themes from being used, one sentence each: a
 * file name the import line cannot name, the name of a theme the tooling
 * ships, or a role of the theme contract the tooling cannot read. With
 * `name`, only that theme.
 */
export function repositoryThemeProblems(root, name) {
  const shipped = themeNames();
  const names = name === undefined ? repositoryThemeFiles(root) : [name];
  return names.flatMap((theme) => {
    const file = `${REPOSITORY_THEMES}/${theme}.css`;
    if (!THEME_NAME.test(theme))
      return [
        `${file}: name a theme with lowercase letters, words joined by hyphens, as src/index.css imports it by that name`,
      ];
    if (shipped.includes(theme))
      return [
        `${file} has the name of a theme the tooling ships; rename it, as the tooling's ${theme} stays the one that name chooses`,
      ];
    const css = ifPresent(() =>
      readFileSync(join(root, REPOSITORY_THEMES, `${theme}.css`), 'utf8'),
    );
    if (css === undefined) return [];
    return roleProblems(css, file, THEME_ROLES);
  });
}

const HEX = '#[0-9a-f]{6}';
const COLOUR = new RegExp(
  `^(?:light-dark\\(\\s*(${HEX})\\s*,\\s*(${HEX})\\s*\\)|(${HEX}))$`,
  'i',
);

// A root rule sets a role for the whole page, also in a cascade layer; a
// rule under a condition or on another selector does not.
const onRoot = (rule) => {
  if (rule.type !== 'rule' || !rule.selectors.includes(':root')) return false;
  for (let parent = rule.parent; parent.type !== 'root'; parent = parent.parent)
    if (parent.type !== 'atrule' || parent.name.toLowerCase() !== 'layer')
      return false;
  return true;
};

/**
 * The values a theme's CSS gives a custom property on :root, one per
 * declaration, without its priority. The tooling reads a role only when the
 * theme declares it once: between several, the cascade decides by layers
 * and priority, which the tooling does not follow. Unparsable CSS sets
 * nothing.
 */
function declaredValues(css, property) {
  let tree;
  try {
    tree = postcss.parse(css);
  } catch {
    return [];
  }
  const values = [];
  tree.walkDecls(`--${property}`, (declaration) => {
    if (onRoot(declaration.parent)) values.push(declaration.value.trim());
  });
  return values;
}

/**
 * A custom property's light and dark colour, from
 * `--name: light-dark(#light, #dark)`, or from a single `--name: #hex`, the
 * same colour in both schemes; undefined when the theme lacks it, declares
 * it more than once or writes it in another form.
 */
export function tokenColours(css, property) {
  const values = declaredValues(css, property);
  const match = values.length === 1 ? values[0].match(COLOUR) : undefined;
  if (!match) return undefined;
  const [light, dark] = match[3] ? [match[3], match[3]] : [match[1], match[2]];
  return { light: light.toLowerCase(), dark: dark.toLowerCase() };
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
      `the theme sets no --primary and --primary-foreground as ${CONTRACT_FORM}`,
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
// pnpm run icon draws takes the primary and the primary foreground. The
// packaged instructions/colours.md names them for the owner.
export const PAGE_ROLES = ['background', 'foreground', 'primary'];
export const MONOGRAM_ROLES = ['primary', 'primary-foreground'];
export const THEME_ROLES = [...new Set([...PAGE_ROLES, ...MONOGRAM_ROLES])];
const CONTRACT_FORM =
  'a six-digit hex colour (#1957ed, the same in light and dark mode) or light-dark(#light, #dark) with six-digit hex colours';

/** Whether an app follows the UI kit's theme contract: it declares the kit. */
function onThemeContract(appDir) {
  const pkg = ifPresent(() => readJson(join(appDir, 'package.json')));
  return pkg?.dependencies?.[UI_KIT] !== undefined;
}

/**
 * The roles the tooling cannot read from the theme an app imports, one
 * sentence each that names the theme file and the property: a role the theme
 * lacks or writes in another form than a hex colour or light-dark(#light,
 * #dark). Only an app
 * on the UI kit's theme contract is checked, and only when the theme file it
 * imports exists; without one the plain colours apply.
 */
export function themeProblems(appDir, roles = PAGE_ROLES) {
  if (!onThemeContract(appDir)) return [];
  const theme = appTheme(appDir);
  const css = theme && ifPresent(() => themeCss(appDir, theme));
  if (css === undefined) return [];
  return roleProblems(
    css,
    `apps/${basename(appDir)}/src/themes/${theme}.css`,
    roles,
  );
}

/** The roles a theme's CSS lacks or writes in another form, named by file. */
function roleProblems(css, file, roles) {
  return roles.flatMap((role) => {
    if (tokenColours(css, role)) return [];
    const values = declaredValues(css, role);
    if (values.length > 1)
      return [
        `${file} sets --${role} ${values.length} times on :root; keep one declaration, as ${CONTRACT_FORM}`,
      ];
    return [
      values.length === 0
        ? `${file} sets no --${role}; add it as ${CONTRACT_FORM}`
        : `${file} sets --${role} to ${values[0]}; write it as ${CONTRACT_FORM}`,
    ];
  });
}

/**
 * The colours of the theme the app imports, before its stylesheet loads: the
 * light primary as the web app manifest's launch screen and as a stable brand
 * colour for installed chrome (widely supported manifest colours are static,
 * and the launch screen has one colour for both modes, so a mid-tone brand
 * colour beside the icon avoids a light flash before a dark page), and the
 * light and dark background and text for the page's theme-color meta
 * elements and its startup splash.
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
