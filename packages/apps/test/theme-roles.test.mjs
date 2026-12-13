// The theme roles the tooling reads: regenerate stops on a theme it cannot
// read instead of using the plain colours, and check names a missing role.
// A repository's own themes/ offers more themes to new apps.
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { staticProblems } from '../scripts/check.mjs';
import { createApp } from '../scripts/new-app.mjs';
import { regenerate, regenerateApps } from '../scripts/regenerate.mjs';
import { writeJson } from '../scripts/lib/json.mjs';
import { UI_KIT } from '../scripts/lib/sdk.mjs';
import {
  availableThemes,
  iconColours,
  manifestColours,
  MONOGRAM_ROLES,
  PLAIN_COLOURS,
  repositoryThemeProblems,
  themeProblems,
  tokenColours,
} from '../scripts/lib/themes.mjs';
import { tempRepository } from './fixture.mjs';

const FORM =
  'a six-digit hex colour (#1957ed, the same in light and dark mode) or light-dark(#light, #dark) with six-digit hex colours';

const COMPLETE = [
  '--background: light-dark(#ffffff, #ffffff);',
  '--foreground: light-dark(#1d1d1f, #1d1d1f);',
  '--primary: light-dark(#1957ed, #1957ed);',
  '--primary-foreground: light-dark(#ffffff, #ffffff);',
].join('\n  ');

describe('theme roles of one app', () => {
  let dir;
  // An app folder named spark that imports src/themes/spark.css.
  const app = (css, { kit = true } = {}) => {
    dir = join(mkdtempSync(join(tmpdir(), 'sempods-theme-roles-')), 'spark');
    mkdirSync(join(dir, 'src', 'themes'), { recursive: true });
    writeJson(join(dir, 'package.json'), {
      dependencies: kit ? { [UI_KIT]: '1.0.0' } : {},
    });
    writeFileSync(join(dir, 'src', 'index.css'), "@import './themes/spark.css';\n");
    if (css !== undefined)
      writeFileSync(join(dir, 'src', 'themes', 'spark.css'), `:root {\n  ${css}\n}\n`);
    return dir;
  };
  afterEach(() => rmSync(join(dir, '..'), { recursive: true, force: true }));

  it('accepts a light-only theme that repeats the light colour', () => {
    assert.deepEqual(themeProblems(app(COMPLETE), MONOGRAM_ROLES), []);
    assert.deepEqual(manifestColours(dir), {
      background: '#ffffff',
      darkBackground: '#ffffff',
      theme: '#1957ed',
      text: '#1d1d1f',
      darkText: '#1d1d1f',
    });
  });

  it('reads a single hex colour as the same colour in both schemes', () => {
    const single = COMPLETE.replace(/light-dark\((#[0-9a-f]{6}), \1\)/g, '$1');
    assert.doesNotMatch(single, /light-dark/);
    assert.deepEqual(themeProblems(app(`color-scheme: light;\n  ${single}`), MONOGRAM_ROLES), []);
    assert.deepEqual(manifestColours(dir), {
      background: '#ffffff',
      darkBackground: '#ffffff',
      theme: '#1957ed',
      text: '#1d1d1f',
      darkText: '#1d1d1f',
    });
    assert.deepEqual(iconColours(`:root {\n  ${single}\n}`), {
      light: { background: '#1957ed', letter: '#ffffff' },
      dark: { background: '#1957ed', letter: '#ffffff' },
    });
    // Upper case, no space and the end of the rule are read the same.
    for (const css of ['--primary:#1957ED}', '--primary: #1957ed\n}', '--primary: #1957ed ;}'])
      assert.deepEqual(tokenColours(`:root{${css}`, 'primary'), {
        light: '#1957ed',
        dark: '#1957ed',
      });
  });

  it('reads no role from a comment', () => {
    // A commented-out earlier value before the active one, in either form.
    for (const old of ['--primary: #ff0000;', '--primary: light-dark(#ff0000, #00ff00);']) {
      app(`/* ${old} */\n  ${COMPLETE}`);
      assert.deepEqual(themeProblems(dir, MONOGRAM_ROLES), []);
      assert.equal(manifestColours(dir).theme, '#1957ed');
      assert.equal(iconColours(readFileSync(join(dir, 'src', 'themes', 'spark.css'), 'utf8')).light.background, '#1957ed');
    }
    // A role that only a comment names is missing.
    app(`${COMPLETE.replace(/--primary: [^;]*;/, '/* --primary: #1957ed; */')}`);
    assert.deepEqual(themeProblems(dir), [
      `apps/spark/src/themes/spark.css sets no --primary; add it as ${FORM}`,
    ]);
    // A value with a comment inside it is named without the comment.
    app(COMPLETE.replace('--primary: light-dark(#1957ed, #1957ed)', '--primary: /* blue */ oklch(0.5 0.2 260)'));
    assert.match(themeProblems(dir).join(), /sets --primary to oklch\(0\.5 0\.2 260\);/);
  });

  it('reads a role the theme declares once on :root', () => {
    const sage = '--primary: light-dark(#3e6b56, #a2cbb4)';
    const colours = () => iconColours(readFileSync(join(dir, 'src', 'themes', 'spark.css'), 'utf8'));
    const twice = `apps/spark/src/themes/spark.css sets --primary 2 times on :root; keep one declaration, as ${FORM}`;
    // A priority is not part of the colour, in either form.
    app(COMPLETE.replace(/--primary: [^;]*;/, `${sage} !important;`));
    assert.deepEqual(themeProblems(dir, MONOGRAM_ROLES), []);
    assert.equal(colours().dark.background, '#a2cbb4');
    app(COMPLETE.replace(/--primary: [^;]*;/, '--primary: #3e6b56!IMPORTANT;'));
    assert.equal(colours().dark.background, '#3e6b56');
    // The theme file as written, around the other roles on :root.
    const theme = (around) => {
      app('');
      const others = COMPLETE.replace(/--primary: [^;]*;/, '');
      writeFileSync(join(dir, 'src', 'themes', 'spark.css'), around(others));
    };
    // A whole theme in a cascade layer, as before.
    theme((others) => `@layer base {\n  :root {\n    ${others}\n    ${sage};\n  }\n}\n`);
    assert.deepEqual(themeProblems(dir, MONOGRAM_ROLES), []);
    assert.equal(colours().dark.background, '#a2cbb4');
    // Between two declarations the cascade decides by layer and priority;
    // the theme is told to keep one instead of the tooling guessing.
    for (const [first, second] of [
      ['--primary: #3e6b56', sage],
      [`${sage} !important`, '--primary: #ff0000'],
      ['--primary: #123456', '--primary: oklch(0.5 0.1 160)'],
    ])
      for (const layer of [false, true]) {
        theme((others) =>
          layer
            ? `:root { ${others} ${first}; }\n@layer theme { :root { ${second}; } }\n`
            : `:root { ${others} ${first}; ${second}; }\n`,
        );
        assert.deepEqual(themeProblems(dir, MONOGRAM_ROLES), [twice]);
        assert.throws(() => colours(), /sets no --primary and --primary-foreground/);
      }
    theme((others) => `:root { ${others} --primary: #123456 !important; }\n@layer theme { :root { --primary: #9c4128 !important; } }\n`);
    assert.deepEqual(themeProblems(dir, MONOGRAM_ROLES), [twice]);
    // A rule under a condition or on another selector does not count.
    app(`${COMPLETE} }\n.dark { --primary: #ff0000; }\n@media (prefers-color-scheme: dark) { :root { --primary: #ff0000; }`);
    assert.deepEqual(themeProblems(dir, MONOGRAM_ROLES), []);
    assert.equal(colours().dark.background, '#1957ed');
    app(COMPLETE.replace(/--primary: [^;]*;/, '') + ' }\n.dark { --primary: #ff0000; }\n:root {');
    assert.match(themeProblems(dir, MONOGRAM_ROLES).join(), /sets no --primary;/);
  });

  it('reads a role by its exact name', () => {
    // Custom property names are case-sensitive: --Primary is not --primary.
    app(COMPLETE.replace(/--primary: [^;]*;/, '--Primary: #FF0000;'));
    assert.deepEqual(themeProblems(dir), [
      `apps/spark/src/themes/spark.css sets no --primary; add it as ${FORM}`,
    ]);
    app(`--Primary: #FF0000;\n  ${COMPLETE}`);
    assert.deepEqual(themeProblems(dir, MONOGRAM_ROLES), []);
    assert.equal(manifestColours(dir).theme, '#1957ed');
    // Hex digits keep any case.
    app(COMPLETE.replace(/--primary: [^;]*;/, '--primary: LIGHT-DARK(#1957ED, #1957ED);'));
    assert.equal(manifestColours(dir).theme, '#1957ed');
  });

  it('names the theme file and a missing role', () => {
    app(COMPLETE.replace(/--foreground:[^;]*;/, ''));
    assert.deepEqual(themeProblems(dir), [
      `apps/spark/src/themes/spark.css sets no --foreground; add it as ${FORM}`,
    ]);
    assert.throws(() => manifestColours(dir), /spark\.css sets no --foreground/);
  });

  for (const [label, value] of [
    ['a missing dark colour', 'light-dark(#1957ed)'],
    ['another colour notation', 'oklch(0.5 0.2 260)'],
    ['a hex colour with transparency', '#1957ed80'],
    ['a short hex colour', '#15e'],
    ['a token of the design system', 'var(--spark-blue)'],
  ])
    it(`names a role written as ${label}`, () => {
      app(COMPLETE.replace('light-dark(#1957ed, #1957ed)', value));
      assert.deepEqual(themeProblems(dir), [
        `apps/spark/src/themes/spark.css sets --primary to ${value}; write it as ${FORM}`,
      ]);
      assert.throws(() => manifestColours(dir), /spark\.css sets --primary to/);
      assert.throws(
        () => iconColours(readFileSync(join(dir, 'src', 'themes', 'spark.css'), 'utf8')),
        /the theme sets no --primary and --primary-foreground as a six-digit hex colour/,
      );
    });

  it('reads the primary foreground only for the monogram', () => {
    app(COMPLETE.replace(/--primary-foreground:[^;]*;/, ''));
    assert.deepEqual(themeProblems(dir), []);
    assert.match(
      themeProblems(dir, MONOGRAM_ROLES).join(),
      /sets no --primary-foreground/,
    );
  });

  it('keeps the plain colours without a theme file', () => {
    app(undefined);
    assert.deepEqual(themeProblems(dir), []);
    assert.deepEqual(manifestColours(dir), PLAIN_COLOURS);
  });

  it('keeps the plain colours for an app from before the UI kit', () => {
    app('--sempods-accent: light-dark(#176354, #7fd1bd);', { kit: false });
    assert.deepEqual(themeProblems(dir), []);
    assert.deepEqual(manifestColours(dir), PLAIN_COLOURS);
  });
});

describe('theme roles in regenerate and check', () => {
  let root;
  const theme = (id) => join(root, 'apps', id, 'src', 'themes', 'sage.css');
  const edit = (id, change) =>
    writeFileSync(theme(id), change(readFileSync(theme(id), 'utf8')));
  const generated = (id) =>
    readFileSync(join(root, 'apps', id, 'vite.sempods.generated.ts'), 'utf8');
  beforeEach(() => {
    root = tempRepository('sempods-theme-roles-');
    createApp(root, { id: 'demo', title: 'Demo' });
    createApp(root, { id: 'other', title: 'Other' });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('stops at a role it cannot read instead of using the plain colours', () => {
    const before = generated('demo');
    edit('demo', (css) =>
      css.replace(/--primary: light-dark\([^)]*\)/, '--primary: oklch(0.5 0.1 160)'),
    );
    // The other app is still brought up to date.
    writeFileSync(join(root, 'apps', 'other', 'vite.sempods.generated.ts'), '// old\n');
    const { changed, problems } = regenerateApps(root);
    assert.deepEqual(changed, ['apps/other/vite.sempods.generated.ts']);
    assert.deepEqual(problems, [
      `apps/demo/src/themes/sage.css sets --primary to oklch(0.5 0.1 160); write it as ${FORM}`,
    ]);
    assert.equal(generated('demo'), before);
    assert.throws(
      () => regenerate(root),
      /sage\.css sets --primary to oklch\(0\.5 0\.1 160\);[^]*run pnpm run regenerate again/,
    );
    assert.deepEqual(staticProblems(root), [
      `apps/demo/src/themes/sage.css sets --primary to oklch(0.5 0.1 160); write it as ${FORM}; then run pnpm run regenerate`,
    ]);
  });

  it('reports a missing primary foreground while the app has no icon.svg', () => {
    edit('demo', (css) => css.replace(/--primary-foreground:[^;]*;/, ''));
    assert.deepEqual(regenerate(root), []);
    assert.deepEqual(staticProblems(root), [
      `apps/demo/src/themes/sage.css sets no --primary-foreground; add it as ${FORM}; pnpm run icon demo draws the app's monogram from it, as the app has no icon.svg of its own`,
    ]);
    writeFileSync(
      join(root, 'apps', 'demo', 'icon.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>',
    );
    assert.doesNotMatch(staticProblems(root).join(), /primary-foreground/);
  });
});

describe('repository themes', () => {
  let root;
  const SPARK = `:root {\n  color-scheme: light;\n  --background: #ffffff;\n  --foreground: #1d1d1f;\n  --primary: #1957ed;\n  --primary-foreground: #ffffff;\n}\n`;
  const write = (file, css) => {
    mkdirSync(join(root, 'themes'), { recursive: true });
    writeFileSync(join(root, 'themes', file), css);
  };
  beforeEach(() => {
    root = tempRepository('sempods-repository-themes-');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('offers the repository theme after the skeleton themes', () => {
    write('spark.css', SPARK);
    // Not a theme: another file type.
    write('README.md', '# Themes\n');
    assert.deepEqual(
      availableThemes(root).map(({ name }) => name),
      ['sage', 'calm', 'fresh', 'playful', 'warm', 'spark'],
    );
    assert.deepEqual(repositoryThemeProblems(root), []);
    assert.deepEqual(staticProblems(root), []);
  });

  it('copies the repository theme into a new app and draws the icon from it', () => {
    write('spark.css', SPARK);
    createApp(root, { id: 'demo', theme: 'spark' });
    const dir = join(root, 'apps', 'demo');
    assert.equal(readFileSync(join(dir, 'src', 'themes', 'spark.css'), 'utf8'), SPARK);
    assert.match(
      readFileSync(join(dir, 'src', 'index.css'), 'utf8'),
      /^@import '\.\/themes\/spark\.css';$/m,
    );
    assert.equal(manifestColours(dir).theme, '#1957ed');
    assert.match(readFileSync(join(dir, 'public', 'favicon.svg'), 'utf8'), /#1957ed/);
    assert.deepEqual(staticProblems(root), []);
  });

  it("keeps the skeleton's theme for its name and reports the clash", () => {
    write('sage.css', SPARK);
    createApp(root, { id: 'demo', theme: 'sage' });
    assert.doesNotMatch(
      readFileSync(join(root, 'apps', 'demo', 'src', 'themes', 'sage.css'), 'utf8'),
      /#1957ed/,
    );
    assert.deepEqual(staticProblems(root), [
      "themes/sage.css has the name of a theme the tooling ships; rename it, as the tooling's sage stays the one that name chooses",
    ]);
  });

  it('holds a repository theme to the whole contract before an app starts from it', () => {
    write('spark.css', SPARK.replace(/ {2}--primary-foreground:[^\n]*\n/, ''));
    write('Spark-2.css', SPARK);
    assert.deepEqual(staticProblems(root), [
      'themes/Spark-2.css: name a theme with lowercase letters, words joined by hyphens, as src/index.css imports it by that name',
      `themes/spark.css sets no --primary-foreground; add it as ${FORM}`,
    ]);
    assert.deepEqual(availableThemes(root).map(({ name }) => name).slice(5), []);
    assert.throws(
      () => createApp(root, { id: 'demo', theme: 'spark' }),
      /^Error: themes\/spark\.css sets no --primary-foreground/,
    );
    assert.throws(
      () => createApp(root, { id: 'demo', theme: 'Spark-2' }),
      /themes\/Spark-2\.css: name a theme with lowercase letters/,
    );
    assert.throws(
      () => createApp(root, { id: 'demo', theme: 'nope' }),
      /theme must be one of sage, calm, fresh, playful, warm$/,
    );
    assert.equal(existsSync(join(root, 'apps', 'demo')), false);
  });
});
