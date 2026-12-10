// The theme roles the tooling reads: regenerate stops on a theme it cannot
// read instead of using the plain colours, and check names a missing role.
import assert from 'node:assert/strict';
import {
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
  manifestColours,
  MONOGRAM_ROLES,
  PLAIN_COLOURS,
  themeProblems,
} from '../scripts/lib/themes.mjs';
import { tempRepository } from './fixture.mjs';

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

  it('names the theme file and a missing role', () => {
    app(COMPLETE.replace(/--foreground:[^;]*;/, ''));
    assert.deepEqual(themeProblems(dir), [
      'apps/spark/src/themes/spark.css sets no --foreground; add it as light-dark(#light, #dark) with six-digit hex colours',
    ]);
    assert.throws(() => manifestColours(dir), /spark\.css sets no --foreground/);
  });

  for (const [label, value] of [
    ['a single colour', '#1957ed'],
    ['a missing dark colour', 'light-dark(#1957ed)'],
    ['another colour notation', 'oklch(0.5 0.2 260)'],
  ])
    it(`names a role written as ${label}`, () => {
      app(COMPLETE.replace('light-dark(#1957ed, #1957ed)', value));
      assert.deepEqual(themeProblems(dir), [
        `apps/spark/src/themes/spark.css sets --primary to ${value}; write it as light-dark(#light, #dark) with six-digit hex colours, for a light-only theme the light colour twice`,
      ]);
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
      css.replace(/--primary: light-dark\((#[0-9a-f]{6}), #[0-9a-f]{6}\)/, '--primary: $1'),
    );
    // The other app is still brought up to date.
    writeFileSync(join(root, 'apps', 'other', 'vite.sempods.generated.ts'), '// old\n');
    const { changed, problems } = regenerateApps(root);
    assert.deepEqual(changed, ['apps/other/vite.sempods.generated.ts']);
    assert.deepEqual(problems, [
      'apps/demo/src/themes/sage.css sets --primary to #3e6b56; write it as light-dark(#light, #dark) with six-digit hex colours, for a light-only theme the light colour twice',
    ]);
    assert.equal(generated('demo'), before);
    assert.throws(
      () => regenerate(root),
      /sage\.css sets --primary to #3e6b56;[^]*run pnpm run regenerate again/,
    );
    assert.deepEqual(staticProblems(root), [
      'apps/demo/src/themes/sage.css sets --primary to #3e6b56; write it as light-dark(#light, #dark) with six-digit hex colours, for a light-only theme the light colour twice; then run pnpm run regenerate',
    ]);
  });

  it('reports a missing primary foreground while the app has no icon.svg', () => {
    edit('demo', (css) => css.replace(/--primary-foreground:[^;]*;/, ''));
    assert.deepEqual(regenerate(root), []);
    assert.deepEqual(staticProblems(root), [
      "apps/demo/src/themes/sage.css sets no --primary-foreground; add it as light-dark(#light, #dark) with six-digit hex colours; pnpm run icon demo draws the app's monogram from it, as the app has no icon.svg of its own",
    ]);
    writeFileSync(
      join(root, 'apps', 'demo', 'icon.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>',
    );
    assert.doesNotMatch(staticProblems(root).join(), /primary-foreground/);
  });
});
