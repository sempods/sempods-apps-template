#!/usr/bin/env node
// Acceptance test of the packed packages, as an owner gets them: pack
// @sempods/apps and @sempods/create-apps, check what the tarball contains,
// create a repository with the creator, install the tooling from its tarball,
// then create an app, refuse a rerun, check it including a standalone
// install/build with a dependency patch and a repository lint rule, check its theme in a browser (and a broken one), create
// an app without the UI kit's components from a repository theme and check it, render its
// example screens with synthetic rows in a browser, regenerate,
// configure a site, build it and assert the profile each build mode selects. Finally an update: the owner customizes the
// repository, a later version changes the starter, and migrate applies it
// from the recorded baseline. Source-workspace tests alone can miss a
// file the package forgets to ship or a dependency only this repository
// provides. Needs the npm registry and Playwright's Chromium
// (pnpm --filter @sempods/apps exec playwright install chromium).
// Usage: pnpm run self-test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import semver from 'semver';
import { readJson, writeJson } from '../scripts/lib/json.mjs';
import { TOOLING } from '../scripts/lib/paths.mjs';
import { INSTALL, pnpm, pnpmJson } from '../scripts/lib/pnpm.mjs';
import {
  baselineSnapshot,
  readBaseline,
  readSnapshot,
} from '../scripts/lib/shared.mjs';
import { checkLinks } from './lib/links.mjs';
import { articleReaderCheck } from './lib/article-reader-check.mjs';
import { readingCheck } from './lib/reading-check.mjs';
import { installedDeploymentCheck } from './lib/deployment-fixture.mjs';
import { installedSplashCheck, settingsCheck } from './lib/settings-check.mjs';
import { sharedContextsCheck } from './lib/shared-contexts-check.mjs';
import { cachedPolicyCheck, checkStartup, policyHeaders, scriptPolicyCheck } from './lib/script-policy-check.mjs';
import { checkDemoOutput, demoCheck, withNodeEnv } from './lib/demo-check.mjs';

// A source-pair check before the SDK is released. Overrides stay in the
// temporary owner repository (also copied by its standalone check).
const sdkTarballs = process.argv
  .find((arg) => arg.startsWith('--sdk-tarballs='))
  ?.slice('--sdk-tarballs='.length);
const FIXTURE = 'self-test';
// The published origin the self-test configures; the built site runs there.
const PRODUCTION = 'https://apps.example.org';
const CREATOR = join(TOOLING, '..', 'create-apps');
// Files the CLI needs at run time, and sources that must stay out.
const REQUIRED = [
  'package.json',
  'bin/sempods-apps.mjs',
  'scripts/check.mjs',
  'scripts/check-deployment.mjs',
  'scripts/check-splash.mjs',
  'scripts/check-theme.mjs',
  'scripts/lib/kit.mjs',
  'scripts/create.mjs',
  'scripts/lib/paths.mjs',
  'scripts/lib/update-check.mjs',
  'skeleton/app/package.json',
  'skeleton/app/.oxlintrc.json',
  'instructions/app-workflow.md',
  'instructions/data.md',
  'instructions/web-mcp.md',
  'api/web-mcp.mjs',
  'api/web-mcp.d.ts',
  'instructions/screens.md',
  'instructions/listing.md',
  'instructions/visual-check.md',
  'instructions/assistant-maintained.md',
  'instructions/publish.md',
  'instructions/setup.md',
  'skills/app-workflow/SKILL.md',
  'skills/update/SKILL.md',
  'shared/snapshot.json',
  'update-policy.json',
  'LICENSE',
];
const EXCLUDED = ['test/', 'maintainer/', 'starter/'];

function run(command, args, cwd, capture = false) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: capture ? 'pipe' : 'inherit',
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(' ')} failed in ${cwd}`);
  return result.stdout;
}
const pnpmRun = (repo, ...args) => run('pnpm', ['run', ...args], repo);

// Check the packed benefits against the last stable release. Rerunning the
// test for an already released version should still work.
function sessionCheck(repo) {
  const metadata = readJson(join(repo, 'node_modules/@sempods/apps/package.json'));
  const published = pnpmJson(repo, [
    'view', '@sempods/apps@latest', 'version', 'sempods', '--json',
  ]);
  if (semver.gt(metadata.version, published.version))
    assert.notDeepEqual(
      metadata.sempods.highlights,
      published.sempods?.highlights,
      `Refresh sempods.highlights in packages/apps/package.json. They still describe ${published.version}.`,
    );

  // Exercise the exact command in INIT.md against a predictable release pair.
  const version = semver.inc(metadata.version, 'minor');
  const sdk = semver.inc(metadata.sempods.sdk, 'minor');
  const cache = '.sempods-update-check.json';
  writeJson(join(repo, cache), {
    checked: Date.now(),
    apps: {
      version,
      peerDependencies: {
        '@sempods/app-sdk': sdk,
        '@sempods/client-sdk': sdk,
        '@sempods/app-ui': sdk,
      },
      sempods: { ...metadata.sempods, sdk },
    },
    sdk: { version: sdk },
  });
  run('git', ['check-ignore', cache], repo, true);
  const result = JSON.parse(run('pnpm',
    ['--silent', 'run', 'update', '--check', '--json'], repo, true));
  assert.equal(result.status, 'available');
  assert.deepEqual(result.target, { apps: version, sdk });
  assert.deepEqual(result.highlights, metadata.sempods.highlights);
  rmSync(join(repo, cache));
  console.log('✓ installed session check offers a compatible builder and SDK together');
}

// Resolve the browser driver through the installed tarball, just as an owner
// does. Playwright 1.65 and later refuse a click on an element with an inert
// ancestor, also in a native modal dialog. Since SDK 0.9.0-dev.2 the SDK's
// questions sit in a `data-react-aria-top-layer` element beside the content
// that React Aria makes inert (SDK #264); a plain click must reach them there.
async function nativeModalCheck(repo) {
  const require = createRequire(
    realpathSync(join(repo, 'node_modules/@sempods/apps/package.json')),
  );
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <main inert><p>Editor</p></main>
      <div data-react-aria-top-layer style="display: contents">
        <dialog aria-label="Unsaved changes">
          <form method="dialog"><button>Keep editing</button></form>
        </dialog>
      </div>
    `);
    await page.locator('dialog').evaluate((dialog) => dialog.showModal());
    await page
      .getByRole('button', { name: 'Keep editing', exact: true })
      .click({ timeout: 5000 });
    if (await page.locator('dialog').evaluate((dialog) => dialog.open))
      throw new Error('the native confirmation did not close');
    console.log(
      '✓ installed Playwright clicks a native modal beside inert content',
    );
  } finally {
    await browser.close();
  }
}

const OVERRIDES = '  # Self-test: packages that are not on the registry.\n';

/**
 * Replaces the self-test's overrides in the repository's workspace file. They
 * join the starter's `overrides` map, which must be the file's last key; a
 * second `overrides` key would make the file invalid.
 */
function writeOverrides(repo, overrides) {
  const workspace = join(repo, 'pnpm-workspace.yaml');
  let settings = readFileSync(workspace, 'utf8').split(OVERRIDES)[0];
  const start = settings.search(/^overrides:\s*$/m);
  // A line after `overrides:` that starts in column one is the next key.
  const after = settings.slice(settings.indexOf('\n', start) + 1);
  if (start < 0) settings = `${settings.trimEnd()}\n\noverrides:\n`;
  else if (/^[^\s#]/m.test(after))
    throw new Error(
      'pnpm-workspace.yaml: overrides must be the last key for the self-test',
    );
  else settings = `${settings.trimEnd()}\n`;
  writeFileSync(
    workspace,
    settings +
      OVERRIDES +
      Object.entries(overrides)
        .map(([name, path]) => `  '${name}': ${JSON.stringify(path)}\n`)
        .join(''),
  );
}

// A dependency patch the workspace names reaches the standalone copy, which
// pnpm would refuse to install without the patch file. The patch lies outside
// pnpm's default patches/ directory. So does a repository-wide lint rule in a
// root file that the app's lint config extends, which extends another file.
function standaloneCheck(repo) {
  const workspace = join(repo, 'pnpm-workspace.yaml');
  const settings = readFileSync(workspace, 'utf8');
  const patches = join(repo, 'owner-patches');
  const app = join(repo, 'apps', FIXTURE);
  const lintConfig = join(app, '.oxlintrc.json');
  const ownLint = readFileSync(lintConfig, 'utf8');
  const violation = join(app, 'src', 'self-test-debugger.ts');
  mkdirSync(patches);
  writeFileSync(
    join(patches, 'lucide-react.patch'),
    [
      'diff --git a/self-test-patch.txt b/self-test-patch.txt',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/self-test-patch.txt',
      '@@ -0,0 +1 @@',
      '+Applied by the self-test.',
      '',
    ].join('\n'),
  );
  // Before the self-test's overrides, which writeOverrides keeps last.
  writeFileSync(
    workspace,
    `patchedDependencies:\n  lucide-react: owner-patches/lucide-react.patch\n\n${settings}`,
  );
  // oxlint warns about debugger by default; the repository's rule fails it.
  writeJson(join(repo, 'oxlint.repo.json'), { extends: ['./lint/rules.json'] });
  mkdirSync(join(repo, 'lint'));
  writeJson(join(repo, 'lint', 'rules.json'), {
    rules: { 'no-debugger': 'error' },
  });
  writeJson(lintConfig, {
    ...JSON.parse(ownLint),
    extends: ['../../oxlint.repo.json'],
  });
  try {
    run('pnpm', [...INSTALL], repo);
    if (
      !existsSync(
        join(app, 'node_modules', 'lucide-react', 'self-test-patch.txt'),
      )
    )
      throw new Error('the workspace install did not apply the patch');
    writeFileSync(violation, 'export function stop() {\n  debugger;\n}\n');
    if (pnpm(['run', 'lint'], { cwd: app, stdio: 'ignore' }).status === 0)
      throw new Error('the repository lint rule the app extends did not apply');
    rmSync(violation);
    pnpmRun(repo, 'check', '--standalone', FIXTURE);
  } finally {
    writeFileSync(workspace, settings);
    writeFileSync(lintConfig, ownLint);
    rmSync(violation, { force: true });
    for (const path of [patches, join(repo, 'lint'), join(repo, 'oxlint.repo.json')])
      rmSync(path, { recursive: true, force: true });
    run('pnpm', [...INSTALL], repo);
  }
  console.log(
    '✓ standalone check carries the workspace patch files and the lint configs an app extends',
  );
}

function pack(dir, out) {
  const before = new Set(readdirSync(out));
  run('pnpm', ['pack', '--pack-destination', out], dir);
  return join(
    out,
    readdirSync(out).find((name) => !before.has(name) && name.endsWith('.tgz')),
  );
}

function unpack(tarball, dir) {
  mkdirSync(dir, { recursive: true });
  run('tar', ['-xzf', tarball, '-C', dir], dir);
  return join(dir, 'package');
}

/** The snapshot an unpacked package ships, resolved as a baseline would be. */
function checkSnapshot(dir, label) {
  const { version } = readJson(join(dir, 'package.json'));
  const { revision, files } = readSnapshot(join(dir, 'shared'));
  baselineSnapshot(
    { version, revision },
    {
      installed: dir,
      download: () => {
        throw new Error('the installed version needs no download');
      },
    },
  );
  console.log(`✓ ${label}: ${Object.keys(files).length} starter files`);
  return revision;
}

// The runtime options a mode selects, asserted inside the fixture's own test
// runner: the bundle holds every profile, so only the selection proves one.
const PROFILE_TEST = `import { expect, it } from 'vitest';
import { profile, runtimeOptions } from './sempods.generated.ts';

it('selects the profile of the build mode', () => {
  const expected = JSON.parse(process.env.SEMPODS_EXPECTED ?? 'null');
  expect(profile).toBe(expected.profile);
  expect(runtimeOptions.identity.kind).toBe(expected.kind);
  expect(runtimeOptions.development).toBe(expected.development);
  if (expected.clientId) {
    expect(runtimeOptions.identity).toEqual({
      kind: 'did-web',
      clientId: expected.clientId,
      redirectUri: expected.redirectUri,
    });
  }
});
`;

/**
 * Checks the app's theme in a browser, then a theme whose muted text is
 * unreadable: the command must fail and name the role, also when the kit's
 * stylesheet comes through another file and the page links it with a
 * version query.
 */
// A web font stylesheet from another origin, which Vite keeps as an import.
const FONT_IMPORT = '@import url("https://fonts.example.invalid/family.css");';

function themeCheck(repo) {
  pnpmRun(repo, 'check:theme', FIXTURE);
  const theme = join(repo, 'apps', FIXTURE, 'src', 'themes', 'sage.css');
  const original = readFileSync(theme, 'utf8');
  // Exercise the recommended alternatives through the same installed checker.
  try {
    for (const name of ['fresh', 'warm']) {
      writeFileSync(theme, readFileSync(join(repo, 'apps', FIXTURE, 'src', 'themes', name + '.css')));
      pnpmRun(repo, 'check:theme', FIXTURE);
    }
  } finally { writeFileSync(theme, original); }
  const broken = original.replace(
    /--muted-foreground: light-dark\([^)]*\)/,
    '--muted-foreground: light-dark(#f4f4f5, #a1a7b0)',
  );
  if (broken === original) throw new Error('the sage theme sets no muted text');
  writeFileSync(theme, broken);
  const app = join(repo, 'apps', FIXTURE);
  const index = join(app, 'src', 'index.css');
  const config = join(app, 'vite.config.ts');
  const [indexCss, viteConfig] = [readFileSync(index, 'utf8'), readFileSync(config, 'utf8')];
  const fails = (where) => {
    const result = pnpm(['run', 'check:theme', FIXTURE], {
      cwd: repo,
      stdio: 'pipe',
      encoding: 'utf8',
    });
    if (
      result.status !== 1 ||
      !/✗ apps\/self-test light:[\s\S]*Adjust muted-foreground/.test(
        result.stdout,
      ) ||
      !/✓ apps\/self-test dark/.test(result.stdout)
    )
      throw new Error(
        `check:theme did not fail on unreadable muted text${where}:\n${result.stdout}${result.stderr}`,
      );
  };
  try {
    fails('');
    const kit = "@import '@sempods/app-ui/styles.css';";
    if (!indexCss.includes(kit)) throw new Error('the app does not import the kit');
    // A web font imported from another origin stays unloaded in the check.
    writeFileSync(
      index,
      `${FONT_IMPORT}\n${indexCss.replace(kit, "@import './kit.css';")}`,
    );
    writeFileSync(join(app, 'src', 'kit.css'), `${kit}\n`);
    writeFileSync(
      config,
      viteConfig.replace(
        'plugins: [',
        "plugins: [{ name: 'version', transformIndexHtml: (html) => html.replace(/\\.css\"/g, '.css?v=42\"') }, ",
      ),
    );
    fails(' with the kit imported through src/kit.css, a versioned stylesheet and a web font from another origin');
    // Unreadable muted text should not affect the startup backgrounds.
    pnpmRun(repo, 'check:splash', FIXTURE);
  } finally {
    writeFileSync(theme, original);
    writeFileSync(index, indexCss);
    writeFileSync(config, viteConfig);
    rmSync(join(app, 'src', 'kit.css'), { force: true });
  }
  console.log(
    '✓ theme check in light and dark, and a failing control, also with the kit imported indirectly, a versioned stylesheet and a web font from another origin',
  );
}

// The native frame of a --ui none app with a synthetic creation: the
// new-note form with two destinations, one with a long name, and a bare
// dialog. Its build reuses the example page's HTML and Vite configuration.
const FRAME_PAGE = {
  'main.tsx': `import '../src/index.css';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRuntime } from '@sempods/app-sdk';
import { SempodsProvider } from '@sempods/app-sdk/react';
import { Dialog } from '../src/Dialog.tsx';
import { NewNote } from '../src/NewNote.tsx';
import { runtimeOptions } from '../src/sempods.generated.ts';

const runtime = createBrowserRuntime(runtimeOptions);
const pod = 'https://pod.example/';
const source = (name: string) => ({ iri: pod + name + '/', text: name, label: name, writable: true, tint: 0, connectionId: 'c', podUrl: pod });
const sources = [source('home'), source('organisation-wide-product-planning-and-documentation')];
const requests: string[] = [];
Object.assign(window, { frameCheck: { requests } });
function Bare() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open bare</button>
      <Dialog title="Bare" open={open} onRequestClose={() => { requests.push('close'); setOpen(false); }}>
        <p>Content</p>
      </Dialog>
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <SempodsProvider runtime={runtime} language="en">
    <main className="grid gap-4 p-4"><NewNote podUrl={pod} sources={sources as never} /><Bare /></main>
  </SempodsProvider>,
);
`,
  'sdk.ts': `export * from 'sempods-sdk-react';
const idle = { outcome: null, checked: false, current: undefined, unreadable: false, onCheck: async () => false, onAcknowledge: () => {} };
export const useCreation = () => ({ draft: { name: '', text: null }, canCreate: true, canEdit: true, busy: false, change: () => {}, create: async () => ({ kind: 'created' }), notice: idle });
export const useDraftGuard = () => {};
export const UpdateNotice = () => null;
`,
};

/**
 * Drives the native frame in Chromium at 375px: a long destination stays
 * inside the dialog with its full name shown, and the focus returns to the
 * control that opened a dialog when Escape empties it, after a creation and
 * after a press on the backdrop, which asks to close; a press on the
 * dialog's own padding does not.
 */
async function frameCheck(repo, app) {
  const dir = join(app, 'frame-check');
  mkdirSync(dir);
  writeFileSync(join(dir, 'index.html'), EXAMPLES_PAGE['index.html']);
  writeFileSync(join(dir, 'vite.config.ts'), EXAMPLES_PAGE['vite.config.ts']);
  for (const [file, source] of Object.entries(FRAME_PAGE))
    writeFileSync(join(dir, file), source);
  run('pnpm', ['exec', 'vite', 'build', '--config', 'frame-check/vite.config.ts'], app);
  const { chromium } = createRequire(
    realpathSync(join(repo, 'node_modules/@sempods/apps/package.json')),
  )('playwright');
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const dist = join(dir, 'dist');
    const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
    await context.route('**/*', async (route) => {
      const file = join(dist, new URL(route.request().url()).pathname);
      if (!existsSync(file)) return route.abort();
      await route.fulfill({ body: readFileSync(file), contentType: mime[extname(file)] });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('http://localhost/frame-check/index.html');
    const opener = page.getByRole('button', { name: 'New note' });
    const focused = () => page.evaluate(() => document.activeElement?.textContent?.trim());
    const dialog = page.getByRole('dialog', { name: 'New note' });
    const fits = () =>
      dialog.evaluate((element) => {
        const heading = element.querySelector('h2').getBoundingClientRect();
        const box = element.getBoundingClientRect();
        return element.scrollWidth <= element.clientWidth && heading.left >= box.left;
      });
    await opener.focus();
    await page.keyboard.press('Enter');
    await dialog.waitFor();
    const long = 'organisation-wide-product-planning-and-documentation';
    await dialog.getByRole('combobox', { name: 'Save in' }).selectOption({ label: long });
    if (!(await fits()))
      throw new Error('a long destination widens the new-note dialog at 375px');
    if (!(await dialog.locator('span', { hasText: long }).isVisible()))
      throw new Error('the new-note dialog does not show the full destination');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    if ((await focused()) !== 'New note')
      throw new Error(`Escape on an empty new note leaves the focus on ${await focused()}`);
    await page.keyboard.press('Enter');
    await dialog.getByRole('textbox', { name: 'Title' }).fill('Milk');
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'detached' });
    if ((await focused()) !== 'New note')
      throw new Error(`a created note leaves the focus on ${await focused()}`);
    const bare = page.getByRole('dialog', { name: 'Bare' });
    await page.getByRole('button', { name: 'Open bare' }).click();
    const box = await bare.boundingBox();
    await page.mouse.click(box.x + 3, box.y + 3);
    if (!(await bare.isVisible()))
      throw new Error("a press on the dialog's padding closed it");
    await page.mouse.click(box.x + box.width / 2, Math.max(1, box.y - 10));
    await bare.waitFor({ state: 'hidden' });
    if ((await focused()) !== 'Open bare')
      throw new Error(`a press on the backdrop leaves the focus on ${await focused()}`);
    const requests = await page.evaluate(() => window.frameCheck.requests);
    if (requests.length !== 1)
      throw new Error(`the bare dialog was asked to close ${requests.length} times`);
    if (errors.length) throw new Error(errors.join('; '));
  } finally {
    await browser.close();
  }
}

/**
 * An app on its own design system: a light-only theme in single hex values
 * in the repository's themes/, and new-app --ui none. It passes check and
 * installs, lints, builds and tests on its own, and its native frame keeps
 * long names inside and the focus in place; then it goes again, so the
 * later steps see one app.
 */
async function ownDesignSystemCheck(repo, engines) {
  const [chromium] = engines;
  const id = 'own-design';
  const app = join(repo, 'apps', id);
  const themes = join(repo, 'themes');
  const manifest = readFileSync(join(repo, 'apps.json'), 'utf8');
  mkdirSync(themes);
  writeFileSync(
    join(themes, 'spark.css'),
    ':root {\n  color-scheme: light;\n  --background: #ffffff;\n  --foreground: #1d1d1f;\n  --primary: #1957ed;\n  --primary-foreground: #ffffff;\n}\n',
  );
  try {
    pnpmRun(repo, 'new-app', id, '--title', 'Own design', '--theme', 'spark', '--ui', 'none');
    const pkg = readJson(join(app, 'package.json'));
    if (pkg.dependencies['lucide-react'] || existsSync(join(app, 'src', 'examples')))
      throw new Error('new-app --ui none kept the kit-only dependency or the examples');
    // Enforce the documented boundary on both the live and demo screens.
    const config = join(app, '.oxlintrc.json');
    const lint = readJson(config);
    lint.rules['no-restricted-imports'] = ['error', {
      paths: [{
        name: '@sempods/app-ui',
        allowImportNames: ['useNav', 'replaceUrl', 'AddressModel', 'Nav', 'I18nProvider'],
      }],
    }];
    writeJson(config, lint);
    checkStartup(repo, app);
    pnpmRun(repo, 'check', '--standalone', id);
    const page = readFileSync(join(app, 'dist', 'index.html'), 'utf8');
    if (!page.includes('content="#ffffff"') || !/light-dark\(#ffffff, ?#ffffff\)/.test(page))
      throw new Error('the built page does not take its colours from the single-value theme');
    const styles = readdirSync(join(app, 'dist', 'assets'))
      .filter((name) => name.endsWith('.css'))
      .map((name) => readFileSync(join(app, 'dist', 'assets', name), 'utf8'))
      .join('');
    if (!styles.includes('--sempods-accent') || styles.includes('--action-secondary'))
      throw new Error('the app maps the SDK tokens itself, without the kit\'s styles');
    // An action colour of the app's own, mapped to the SDK's tokens or on a
    // component, does not make it a kit app.
    const index = join(app, 'src', 'index.css');
    const own = readFileSync(index, 'utf8').replace(
      '--sempods-primary-bg: var(--primary);',
      '--action: #1957ed;\n    --sempods-primary-bg: var(--action);',
    );
    if (!own.includes('var(--action)')) throw new Error('the app maps no primary background');
    writeFileSync(
      index,
      `${FONT_IMPORT}\n${own}\n.toolbar {\n  --action-secondary: #123456;\n  color: var(--action-secondary);\n}\n`,
    );
    const skipped = pnpm(['run', 'check:theme', id], { cwd: repo, stdio: 'pipe', encoding: 'utf8' });
    if (skipped.status !== 0 || !/apps\/own-design builds without the stylesheet of @sempods\/app-ui/.test(skipped.stdout))
      throw new Error(`check:theme did not skip the app on its own design system:\n${skipped.stdout}${skipped.stderr}`);
    await frameCheck(repo, app);
    const origin = 'https://preview--apps.example.org';
    const site = join(repo, 'site-dist');
    const listing = readJson(join(repo, 'apps.json'));
    listing.catalog = { lang: 'en', name: 'Apps', name_localized: { de: 'Anwendungen' } };
    const draft = listing.apps.find((item) => item.id === id);
    draft.routes = ['open'];
    draft.listing = 'draft';
    draft.wasm = true;
    writeJson(join(repo, 'apps.json'), listing);
    pnpmRun(repo, 'configure-site', '--production', PRODUCTION, '--preview', origin);
    pnpmRun(repo, 'build-site', '--profile', 'preview');
    const preview = { site, origin, fixture: FIXTURE, draft: id };
    for (const engine of engines)
      await scriptPolicyCheck({ engine, ...preview, wasm: true, colorScheme: 'dark' });
    // Withdraw the draft's opt-in. The other app has identical code but
    // must pick up the stricter shared policy after close and reopen.
    await cachedPolicyCheck({
      chromium, ...preview,
      rebuild: () => {
        const file = join(repo, 'apps.json');
        const configured = readJson(file);
        delete configured.apps.find((item) => item.id === id).wasm;
        writeJson(file, configured);
        pnpmRun(repo, 'regenerate');
        pnpmRun(repo, 'build-site', '--profile', 'preview');
      },
    });
    for (const engine of engines)
      await scriptPolicyCheck({ engine, ...preview });
  } finally {
    rmSync(app, { recursive: true, force: true });
    rmSync(themes, { recursive: true, force: true });
    writeFileSync(join(repo, 'apps.json'), manifest);
    pnpmRun(repo, 'regenerate');
    run('pnpm', [...INSTALL], repo);
  }
  console.log(
    "✓ new-app --ui none from a light-only repository theme checks and builds, also on its own; its native dialogs keep long names inside and return the focus",
  );
}

const OWNER_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="30" fill="#c2410c"/></svg>\n';

/** A small real PNG: a bar of `top` above `rest`, as a screen with a header. */
function screenshotPng(width, height, top, rest) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'latin1');
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, sum]);
  };
  const rows = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      rows.set(y < height / 8 ? top : rest, y * (width * 3 + 1) + 1 + x * 3);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB, no interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// The generated app's screenshots: a phone and a desktop view.
const SCREENSHOTS = [
  {
    src: 'screenshots/start-narrow.png',
    sizes: '400x800',
    type: 'image/png',
    form_factor: 'narrow',
    label: 'The start screen',
    label_localized: { de: 'Der Startbildschirm' },
  },
  {
    src: 'screenshots/start-wide.png',
    sizes: '1280x800',
    type: 'image/png',
    form_factor: 'wide',
    label: 'The start screen on a desktop',
    label_localized: { de: 'Der Startbildschirm am Desktop' },
  },
];

/**
 * Draws an owner's icon.svg in the tooling's browser and gives the app texts
 * the manifest carries: a translated name and a category.
 */
function ownerIcon(repo) {
  const dir = join(repo, 'apps', FIXTURE);
  writeFileSync(join(dir, 'icon.svg'), OWNER_SVG);
  const maskable = OWNER_SVG.replace('#c2410c', '#176354');
  writeFileSync(join(dir, 'icon-maskable.svg'), maskable);
  pnpmRun(repo, 'icon', FIXTURE);
  const pub = (file) => join(dir, 'public', file);
  if (readFileSync(pub('favicon.svg'), 'utf8') !== OWNER_SVG)
    throw new Error('icon did not take icon.svg as favicon.svg');
  for (const [file, size] of [
    ['icon-192.png', 192],
    ['icon-512.png', 512],
    ['icon-maskable-512.png', 512],
    ['apple-touch-icon.png', 180],
  ]) {
    const png = readFileSync(pub(file));
    if (png.readUInt32BE(16) !== size || png.readUInt32BE(20) !== size)
      throw new Error(`icon drew ${file} in another size than ${size}`);
  }
  if (readFileSync(pub('icon-512.png')).equals(readFileSync(pub('icon-maskable-512.png'))))
    throw new Error('the maskable icon has no background of its own');
  const pictures = ['favicon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];
  const before = pictures.map(file => readFileSync(pub(file)));
  // Regeneration is always from the immutable SVGs, not a previous PNG.
  for (let i = 0; i < 2; i++) {
    pnpmRun(repo, 'icon', FIXTURE);
    pictures.forEach((file, n) => assert.deepEqual(readFileSync(pub(file)), before[n]));
    assert.equal(readFileSync(join(dir, 'icon.svg'), 'utf8'), OWNER_SVG);
    assert.equal(readFileSync(join(dir, 'icon-maskable.svg'), 'utf8'), maskable);
  }
  const about = join(dir, 'app.json');
  mkdirSync(pub('screenshots'), { recursive: true });
  writeFileSync(pub(SCREENSHOTS[0].src), screenshotPng(400, 800, [62, 107, 86], [247, 249, 247]));
  writeFileSync(pub(SCREENSHOTS[1].src), screenshotPng(1280, 800, [62, 107, 86], [247, 249, 247]));
  writeJson(about, {
    ...readJson(about),
    name_localized: { de: 'Selbsttest' },
    categories: ['utilities'],
    description: 'A small test app.',
    description_localized: { de: 'Eine kleine Test-App.' },
    screenshots: [{ ...SCREENSHOTS[0], sizes: '800x400' }, SCREENSHOTS[1]],
  });
  // check compares each screenshot with its file.
  const wrong = spawnSync('pnpm', ['run', '--silent', 'check'], {
    cwd: repo,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (
    wrong.status === 0 ||
    !`${wrong.stdout}${wrong.stderr}`.includes(
      `apps/${FIXTURE}/public/screenshots/start-narrow.png is 400x800 pixels, but app.json says 800x400`,
    )
  )
    throw new Error(`check did not compare a screenshot with its file:\n${wrong.stdout}${wrong.stderr}`);
  writeJson(about, { ...readJson(about), screenshots: SCREENSHOTS });
  pnpmRun(repo, 'regenerate');
  pnpmRun(repo, 'check', '--standalone', FIXTURE);
  console.log("✓ owner's icon drawn in the browser; texts, category and screenshots in app.json");
}

// Exercise the shipped app, including CSS and JavaScript, without a real Pod.
async function appThemeCheck(repo) {
  const require = createRequire(
    realpathSync(join(repo, 'node_modules/@sempods/apps/package.json')),
  );
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const site = join(repo, 'site-dist');
  const headers = policyHeaders(site);
  const mime = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.png': 'image/png',
  };
  try {
    for (const javascript of [false, true]) {
      const context = await browser.newContext({
        locale: 'de-DE',
        colorScheme: 'light',
        javaScriptEnabled: javascript,
        serviceWorkers: 'block',
      });
      await context.route('**/*', async (route) => {
        const path = new URL(route.request().url()).pathname;
        const file = join(
          site,
          path.endsWith('/') ? path + 'index.html' : path,
        );
        if (!existsSync(file)) return route.abort();
        await route.fulfill({
          headers,
          body: readFileSync(file),
          contentType: mime[extname(file)] ?? 'application/octet-stream',
        });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      if (javascript) {
        // Another origin serving the same files moves to the callback's,
        // with path, query and fragment.
        await page.goto(`http://localhost/${FIXTURE}/?from=elsewhere#top`);
        await page.waitForURL(`${PRODUCTION}/${FIXTURE}/?from=elsewhere#top`);
      }
      await page.goto(`${PRODUCTION}/${FIXTURE}/`);
      const meta = page.locator('meta[name="theme-color"][data-sempods-theme]');
      assert.equal(await meta.count(), 2);
      const splash = page.locator('#root > #splash');
      if (!javascript) {
        assert.equal(await meta.nth(0).getAttribute('content'), '#f7f9f7');
        assert.equal(await meta.nth(1).getAttribute('content'), '#131b18');
        // Before the bundle runs: the app's icon and name on its theme's
        // background, light or dark, without sign-in controls.
        assert.equal(await splash.locator('p').first().innerText(), 'Self test');
        assert.equal(await splash.getByRole('button').count(), 0);
        assert.equal(await splash.getByRole('status').count(), 1);
        const shown = () =>
          splash.evaluate((node) => ({
            background: getComputedStyle(node).backgroundColor,
            colour: getComputedStyle(node).color,
            icon: node.querySelector('img').naturalWidth > 0
              ? node.querySelector('img').getBoundingClientRect().width
              : 0,
          }));
        await splash.locator('img').evaluate((img) => img.decode());
        assert.deepEqual(await shown(), {
          background: 'rgb(247, 249, 247)',
          colour: 'rgb(38, 56, 47)',
          icon: 56,
        });
        await page.emulateMedia({ colorScheme: 'dark' });
        assert.deepEqual(await shown(), {
          background: 'rgb(19, 27, 24)',
          colour: 'rgb(229, 237, 232)',
          icon: 56,
        });
      } else {
        await page
          .getByRole('heading', { name: 'Selbsttest', exact: true })
          .waitFor();
        // React's first render replaced the splash.
        assert.equal(await page.locator('#splash').count(), 0);
        await page
          .getByText('Eine kleine Test-App.', { exact: true })
          .waitFor();
        assert.equal(await page.locator('html').getAttribute('lang'), 'de');
        const manifest = readJson(join(site, FIXTURE, 'manifest.webmanifest'));
        const touch = page.locator('link[rel="apple-touch-icon"]');
        assert.equal(await touch.count(), 1);
        const icons = [...manifest.icons, { src: await touch.getAttribute('href'), purpose: 'touch' }];
        for (const icon of icons) {
          assert.match(icon.src, /\/sempods-icons\/[^/]+-[a-f0-9]{16}\.png$/);
          const pixels = await page.evaluate(async (url) => {
            const image = new Image(); image.src = url; await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
            const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
            const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            const size = canvas.width;
            const at = (x, y) => Array.from(data.slice(4 * (y * size + x), 4 * (y * size + x) + 4));
            let opaque = true, safe = true, left = size, right = 0;
            for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
              const i = 4 * (y * size + x);
              if (data[i + 3] !== 255) opaque = false;
              // The two fixture marks are orange and green; background is sage.
              const mark = data[i + 3] > 128 && data[i] < 220;
              if (mark) {
                left = Math.min(left, x); right = Math.max(right, x);
                if (Math.hypot(x + .5 - size / 2, y + .5 - size / 2) > size * .4) safe = false;
              }
            }
            return { size, corner: at(0, 0), centre: at(Math.floor(size / 2), Math.floor(size / 2)), opaque, safe, coverage: (right - left + 1) / size };
          }, icon.src);
          assert.equal(pixels.size, icon.purpose === 'touch' ? 180 : Number(icon.sizes.split('x')[0]));
          assert.ok(Math.abs(pixels.coverage - .6) < .02, JSON.stringify(pixels));
          assert.equal(pixels.safe, true);
          if (icon.purpose === 'any') {
            assert.equal(pixels.corner[3], 0);
            assert.deepEqual(pixels.centre, [194, 65, 12, 255]);
          } else {
            assert.equal(pixels.opaque, true);
            assert.deepEqual(pixels.corner, [247, 249, 247, 255]);
            assert.deepEqual(pixels.centre, [23, 99, 84, 255]);
          }
          // The worker precaches the hashed URL used by the installed app.
          assert.ok(readFileSync(join(site, FIXTURE, 'sw.js'), 'utf8').includes(icon.src.split('/').at(-1)));
        }

        const expectChrome = async (colour) => {
          await page
            .waitForFunction(
              (expected) =>
                [
                  ...document.querySelectorAll(
                    'meta[name="theme-color"][data-sempods-theme]',
                  ),
                ].every((meta) => meta.content === expected),
              colour,
            )
            .catch(async (cause) => {
              throw new Error(
                `Theme expected ${colour}, got ${await meta.evaluateAll((items) => items.map((item) => item.content))}; errors: ${errors.join('; ')}`,
                { cause },
              );
            });
        };
        const appearance = async (colorScheme) => {
          await page.evaluate(() => {
            window.themeChanged = new Promise((resolve) =>
              matchMedia('(prefers-color-scheme: dark)').addEventListener(
                'change',
                () => resolve(),
                { once: true },
              ),
            );
          });
          await page.emulateMedia({ colorScheme });
          await page.evaluate(() => window.themeChanged);
        };
        await expectChrome('rgb(247, 249, 247)');
        await appearance('dark');
        await expectChrome('rgb(19, 27, 24)');
        // An explicit app preference wins over the device. A custom palette
        // resolves through CSS, rather than a second list of colour constants.
        await page.evaluate(() => {
          document.documentElement.style.colorScheme = 'light';
        });
        await appearance('light');
        await expectChrome('rgb(247, 249, 247)');
        await appearance('dark');
        await expectChrome('rgb(247, 249, 247)');
        await page.evaluate(() => {
          document.documentElement.style.setProperty('--background', '#fef8ee');
          const owned = document.querySelector('meta[name="theme-color"]');
          owned.removeAttribute('data-sempods-theme');
          owned.content = '#123456';
        });
        await appearance('light');
        await expectChrome('rgb(254, 248, 238)');
        assert.equal(
          await page
            .locator('meta[name="theme-color"]')
            .first()
            .getAttribute('content'),
          '#123456',
        );
        assert.deepEqual(errors, []);
      }
      await context.close();
    }
    console.log(
      '✓ built app: move to the callback origin, startup splash, localized identity, static theme colours, system/explicit appearance and owner overrides',
    );
    await sharedContextsCheck({ browser, site, fixture: FIXTURE });
  } finally {
    await browser.close();
  }
}

/**
 * Opens the built site in Chromium, served at http://localhost as a static
 * host serves it, as a visitor with a German browser: the list launches apps
 * directly and leads to each app's page, whose language switch, screenshots,
 * install help and Share button work, also on narrow screens, in dark mode
 * and, apart from sharing, without script. Old /#<id> links lead to the page.
 */
async function overviewCheck(repo) {
  const require = createRequire(
    realpathSync(join(repo, 'node_modules/@sempods/apps/package.json')),
  );
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const site = join(repo, 'site-dist');
  const headers = policyHeaders(site);
  const mime = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jsonld': 'application/ld+json',
  };
  const serve = async (context) => {
    await context.route('**/*', async (route) => {
      const path = new URL(route.request().url()).pathname;
      const file = join(site, path.endsWith('/') ? `${path}index.html` : path);
      if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
      await route.fulfill({
        headers,
        body: readFileSync(file),
        contentType: mime[extname(file)] ?? 'application/octet-stream',
      });
    });
  };
  const origin = 'http://localhost';
  const appPage = `${origin}/apps/${FIXTURE}/`;
  const fits = (page) =>
    page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  try {
    const context = await browser.newContext({
      locale: 'de-DE',
      serviceWorkers: 'block',
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    await serve(context);
    // A share sheet that records what it was given.
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data) => { window.shared = data; },
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/`);
    const row = page.locator('.app-row').first();
    if ((await row.locator('h2').innerText()) !== 'Selbsttest')
      throw new Error('the overview does not show the German name');
    const open = row.locator('.open');
    if ((await open.getAttribute('href')) !== `/${FIXTURE}/` ||
        (await open.getAttribute('target')) !== '_blank')
      throw new Error('the overview does not launch the app in a new tab');
    await row.locator('.listing').click();
    await page.waitForURL(appPage);
    if ((await page.locator('h1').innerText()) !== 'Selbsttest' ||
        (await page.title()) !== 'Selbsttest · Apps')
      throw new Error("the app's page does not show the German name");
    // The screenshots load, with the German label as alternative text.
    const shots = page.locator('.shots img:visible');
    await shots.last().scrollIntoViewIfNeeded();
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.shots img')]
        .filter((image) => image.checkVisibility())
        .every((image) => image.complete),
    );
    if ((await shots.count()) !== 2 ||
        (await shots.first().getAttribute('alt')) !== SCREENSHOTS[0].label_localized.de ||
        !(await shots.evaluateAll((images) => images.every((image) => image.complete && image.naturalWidth > 0))))
      throw new Error("the app's page does not show its screenshots");
    await page.getByRole('button', { name: 'English', exact: true }).click();
    if ((await page.locator('h1').innerText()) !== 'Self test' ||
        (await page.title()) !== 'Self test · Apps' ||
        (await shots.first().getAttribute('alt')) !== SCREENSHOTS[0].label)
      throw new Error('the switch does not change the language');
    const install = page.locator('.install');
    if (await install.evaluate((el) => el.open))
      throw new Error('installation help should start collapsed');
    await install.locator('summary').click();
    if (!(await install.evaluate((el) => el.open)))
      throw new Error('installation help does not expand');
    // Share hands the canonical address to the share sheet, else copies it.
    const share = page.getByRole('button', { name: 'Share' });
    await share.click();
    const shared = await page.evaluate(() => window.shared);
    if (shared?.url !== `https://apps.example.org/apps/${FIXTURE}/` || shared.title !== 'Self test · Apps')
      throw new Error(`Share handed over ${JSON.stringify(shared)}`);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
    await share.click();
    await page.getByRole('status').filter({ hasText: 'Link copied' }).waitFor();
    if ((await page.evaluate(() => navigator.clipboard.readText())) !== `https://apps.example.org/apps/${FIXTURE}/`)
      throw new Error('Share did not copy the address');
    for (const scheme of ['light', 'dark'])
      for (const width of [375, 320, 1280]) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width, height: 800 });
        if (!(await fits(page)))
          throw new Error(`the app's page overflows at ${width}px in ${scheme} mode`);
      }
    await page.locator('.back').click();
    await page.waitForURL(`${origin}/`);
    if ((await page.locator('html').getAttribute('lang')) !== 'en' || !(await fits(page)))
      throw new Error('the overview forgot the language or overflows');
    // An old link to the detail view leads to the app's page.
    await page.goto(`${origin}/#${FIXTURE}`);
    await page.waitForURL(appPage);
    assert.deepEqual(errors, []);
    await context.close();

    const plain = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 375, height: 800 },
    });
    await serve(plain);
    const still = await plain.newPage();
    still.setDefaultTimeout(5000);
    await still.goto(`${origin}/#${FIXTURE}`);
    if (!(await still.locator(`#${FIXTURE}`).isVisible()))
      throw new Error('an old detail link does not reach the app without script');
    await still.goto(appPage);
    if ((await still.locator('h1').innerText()) !== 'Self test' ||
        (await still.locator('.share').isVisible()) ||
        (await still.locator('.shots img:visible').count()) !== 2 ||
        !(await fits(still)))
      throw new Error("the app's page does not work without script");
    await still.locator('.install summary').click();
    if (!(await still.locator('.install').evaluate((el) => el.open)))
      throw new Error('installation help fails without script');
    await still.locator('.back').click();
    if (!(await still.locator('.apps').isVisible()))
      throw new Error('returning to the list fails without script');
    await plain.close();
    console.log("✓ overview launches apps; each app's page shows, shares and works on mobile without script");
  } finally {
    await browser.close();
  }
}

// A page that renders the skeleton's example screens with the SDK's own
// components and synthetic hooks (no Pod): three short rows, the issue's
// name with an unconfirmed deletion and an unbroken long name.
const EXAMPLES_PAGE = {
  'index.html': `<!doctype html>
<html lang="en" data-actions="inverted" data-secondary="text">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
  </head>
  <body><div id="root"></div><script type="module" src="./main.tsx"></script></body>
</html>
`,
  'main.tsx': `import '../src/index.css';
import { createRoot } from 'react-dom/client';
import { createBrowserRuntime } from '@sempods/app-sdk';
import { SempodsProvider, useMounted } from '@sempods/app-sdk/react';
import { useNav } from '@sempods/app-ui';
import { places } from '../src/places.ts';
import { runtimeOptions } from '../src/sempods.generated.ts';
import { CollectionScreen } from '../src/examples/CollectionScreen.tsx';
import { ListScreen } from '../src/examples/ListScreen.tsx';
import { LogScreen } from '../src/examples/LogScreen.tsx';

const runtime = createBrowserRuntime(runtimeOptions);
const screens = { list: ListScreen, log: LogScreen, collection: CollectionScreen };
const Screen = screens[new URLSearchParams(location.search).get('screen') as keyof typeof screens];
function Check() {
  const nav = useNav(places);
  const mounted = useMounted();
  return <main className="mx-auto max-w-3xl p-4">{mounted && <Screen nav={nav} />}</main>;
}
createRoot(document.getElementById('root')!).render(
  <SempodsProvider runtime={runtime} language="en"><Check /></SempodsProvider>,
);
`,
  // The rows live in a small store the check drives through `sdkCheck`:
  // a row update stays pending until the check answers it.
  'sdk.ts': `import { useSyncExternalStore } from 'react';
export * from 'sempods-sdk-react';
const context = 'https://pod.example/lists/1/';
const names = ['Milk', 'Geschirrspülmaschinentabs', '${'Vorratspackung'.repeat(4)}', 'Bread'];
type Data = { name: string; done: boolean; day: string; text: string };
type Row = { snapshot: { iri: string; data: Data }; shown?: Data; asked?: Partial<Data>; canMutate: boolean; outcome: { kind: string } | null };
const idle = { outcome: null, checked: false, current: undefined, unreadable: false, onCheck: async () => false, onAcknowledge: () => {} };
const unconfirmed = { kind: 'unconfirmed', current: undefined, desiredObserved: false };
const notSent = async () => ({ kind: 'not-sent' });
let rows: Row[] = names.map((name, n) => ({
  snapshot: { iri: context + 'item-' + n, data: { name, done: n === 0, day: '2026-11-16', text: 'A short text.' } },
  canMutate: n !== 1,
  outcome: n === 1 ? unconfirmed : null,
}));
let key = 'target-1';
let mounted = true;
let version = 0;
const listeners = new Set<() => void>();
const change = (apply: () => void) => {
  apply();
  version++;
  listeners.forEach((listener) => listener());
};
const useVersion = () =>
  useSyncExternalStore((listener) => (listeners.add(listener), () => listeners.delete(listener)), () => version);
const set = (iri: string, patch: Partial<Row>) => {
  rows = rows.map((row) => (row.snapshot.iri === iri ? { ...row, ...patch } : row));
};
const answers = new Map<string, (outcome: unknown) => void>();
const calls: string[] = [];
Object.assign(window, {
  sdkCheck: {
    calls,
    // A confirmed update shows its values at once and spends the snapshot
    // until the list reads again; any other outcome shows in the notice.
    answer(iri: string, outcome: { kind: string }) {
      const row = rows.find((row) => row.snapshot.iri === iri)!;
      change(() =>
        outcome.kind === 'saved'
          ? set(iri, { shown: { ...(row.shown ?? row.snapshot.data), ...row.asked }, outcome })
          : set(iri, { canMutate: outcome.kind === 'not-saved', outcome }),
      );
      answers.get(iri)!(outcome);
      answers.delete(iri);
    },
    // The list reads again: fresh snapshots, spent rows usable again.
    refresh() {
      change(() => {
        rows = rows.map((row) => ({
          ...row,
          snapshot: { iri: row.snapshot.iri, data: row.shown ?? row.snapshot.data },
          shown: undefined,
          canMutate: row.canMutate || (row.outcome?.kind === 'saved' && !answers.has(row.snapshot.iri)),
        }));
      });
    },
    // Only this item stays listed.
    keep: (iri: string) => change(() => (rows = rows.filter((row) => row.snapshot.iri === iri))),
    target: (next: string) => change(() => (key = next)),
    mount: (next: boolean) => change(() => (mounted = next)),
  },
});
export const useMounted = () => (useVersion(), mounted);
export const useAppState = () => (useVersion(), { view: { contextIri: context, key }, changing: false });
export const useWorkflowAccess = () => ({ write: true });
export const useList = () => {
  useVersion();
  return { state: { kind: 'ready' }, data: { items: rows.map((row) => row.snapshot), skipped: 0 }, reload: async () => {} };
};
export const useFieldUpdate = () => {
  useVersion();
  return {
    unresolved: [],
    for: (entry: Row['snapshot']) => {
      const row = rows.find((row) => row.snapshot.iri === entry.iri)!;
      return {
        data: row.shown ?? entry.data,
        canMutate: row.canMutate && !row.shown,
        notice: { ...idle, outcome: row.outcome },
        update: (asked: Partial<Data>) => {
          calls.push(entry.iri);
          change(() => set(entry.iri, { canMutate: false, asked, outcome: null }));
          return new Promise((resolve) => answers.set(entry.iri, resolve));
        },
        remove: notSent,
      };
    },
  };
};
export const useCreation = () => ({ draft: rows[0].snapshot.data, canCreate: false, canEdit: true, busy: false, change: () => {}, create: notSent, notice: idle });
export const useContextEditor = () => ({ open: async () => {}, close: async () => true, target: null, editor: null, phase: 'idle' });
`,
  'vite.config.ts': `import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
// The app's directory is the root, so Tailwind finds the classes in src/.
export default defineConfig({
  root: here('..'),
  base: './',
  publicDir: false,
  logLevel: 'warn',
  build: {
    outDir: here('./dist'),
    cssTarget: 'esnext',
    chunkSizeWarningLimit: 2000,
    rollupOptions: { input: here('./index.html') },
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^@sempods\\/app-sdk\\/react$/, replacement: here('./sdk.ts') },
      { find: 'sempods-sdk-react', replacement: fileURLToPath(import.meta.resolve('@sempods/app-sdk/react')) },
    ],
  },
});
`,
};

/**
 * The example screens keep a row's recovery notice readable (#180): with a
 * long name and an unconfirmed deletion, the notice takes the row's or
 * card's full width at 375px and on desktop, light and dark; its actions
 * and the row's controls keep 44px targets, and rows without a notice keep
 * their height.
 */
async function examplesCheck(repo) {
  const app = join(repo, 'apps', FIXTURE);
  const dir = join(app, 'examples-check');
  mkdirSync(dir);
  for (const [file, source] of Object.entries(EXAMPLES_PAGE))
    writeFileSync(join(dir, file), source);
  const require = createRequire(
    realpathSync(join(repo, 'node_modules/@sempods/apps/package.json')),
  );
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  try {
    run('pnpm', ['exec', 'vite', 'build', '--config', 'examples-check/vite.config.ts'], app);
    const dist = join(dir, 'dist');
    const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
    const open = async (screen, options) => {
      const context = await browser.newContext(options);
      await context.route('**/*', async (route) => {
        const file = join(dist, new URL(route.request().url()).pathname);
        if (!existsSync(file)) return route.abort();
        await route.fulfill({ body: readFileSync(file), contentType: mime[extname(file)] });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`http://localhost/examples-check/index.html?screen=${screen}`);
      return { context, page, errors };
    };
    const backgrounds = new Set();
    for (const screen of ['list', 'log', 'collection'])
      for (const [width, height] of [[375, 812], [1280, 800]])
        for (const colorScheme of ['light', 'dark']) {
          const where = `${screen} at ${width}px, ${colorScheme}`;
          const { context, page, errors } = await open(screen, { viewport: { width, height }, colorScheme });
          const check = page.getByRole('button', { name: 'Check current version' });
          await check.waitFor();
          const shown = await page.evaluate(() => {
            const box = (el) => el.getBoundingClientRect().toJSON();
            const row = (name) => [...document.querySelectorAll('li')].find((li) => li.querySelector('a')?.textContent.startsWith(name));
            const uncertain = row('Geschirrspülmaschinentabs');
            const long = row([...document.querySelectorAll('li a')].map((a) => a.textContent).find((name) => name.length > 40));
            const notice = uncertain.querySelector('section');
            // Colours as sRGB bytes, whatever notation the style resolves to.
            const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
            const rgb = (colour) => {
              canvas.clearRect(0, 0, 1, 1);
              canvas.fillStyle = colour;
              canvas.fillRect(0, 0, 1, 1);
              return [...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)];
            };
            return {
              overflow: document.documentElement.scrollWidth - innerWidth,
              row: box(uncertain),
              notice: box(notice),
              buttons: [...uncertain.querySelectorAll('button')].map(box),
              link: box(uncertain.querySelector('a')),
              longLink: box(long.querySelector('a')),
              longRemove: box(long.querySelector('button')),
              plain: box(row('Bread')),
              checkbox: document.querySelector('[data-slot="checkbox"]') && (() => {
                const target = box(document.querySelector('[data-slot="checkbox"]'));
                const x = target.x + target.width / 2, y = target.y + target.height / 2;
                const hit = (dx, dy) => !!document.elementFromPoint(x + dx, y + dy)?.closest('[data-slot="checkbox"]');
                return hit(-21, 0) && hit(21, 0) && hit(0, -21) && hit(0, 21);
              })(),
              text: rgb(getComputedStyle(notice).color),
              background: rgb(getComputedStyle(document.body).backgroundColor),
            };
          });
          if (errors.length) throw new Error(`${where}: ${errors.join('; ')}`);
          if (shown.overflow > 0) throw new Error(`${where}: the page scrolls sideways`);
          // The card keeps its padding; a row's notice spans the row.
          if (shown.notice.width < shown.row.width - 40)
            throw new Error(`${where}: the notice is ${Math.round(shown.notice.width)}px wide in a ${Math.round(shown.row.width)}px row`);
          for (const button of shown.buttons)
            if (button.width < 44 || button.height < 44 || button.right > width)
              throw new Error(`${where}: a control of the row is smaller than 44px or off screen`);
          if (screen !== 'collection') {
            const middle = (box) => box.y + box.height / 2;
            if (Math.abs(middle(shown.longLink) - middle(shown.longRemove)) > 1 || shown.longLink.right > shown.longRemove.x)
              throw new Error(`${where}: a long name pushes Delete off its line`);
            if (shown.plain.height > 56)
              throw new Error(`${where}: a row without a notice grew to ${shown.plain.height}px`);
          }
          if (screen === 'list' && !shown.checkbox)
            throw new Error(`${where}: the checkbox has no 44px target`);
          const luminance = (rgb) => {
            const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const [light, dark] = [luminance(shown.text), luminance(shown.background)].sort((a, b) => b - a);
          if ((light + 0.05) / (dark + 0.05) < 4.5)
            throw new Error(`${where}: the notice's text lacks contrast`);
          backgrounds.add(shown.background.join());
          await check.scrollIntoViewIfNeeded();
          if (!(await check.isVisible())) throw new Error(`${where}: Check current version is not reachable`);
          await context.close();
        }
    if (backgrounds.size !== 2) throw new Error('the examples do not follow light and dark');
    console.log('✓ example screens: full-width row notices with long names at 375px and on desktop, light and dark');
    for (const options of [{ colorScheme: 'light' }, { colorScheme: 'dark' }, { colorScheme: 'light', reducedMotion: 'reduce' }]) {
      const where = `list ticks at 375px, ${options.colorScheme}${options.reducedMotion ? ', reduced motion' : ''}`;
      const { context, page, errors } = await open('list', { viewport: { width: 375, height: 812 }, ...options });
      await tickCheck(page, where, Boolean(options.reducedMotion));
      if (errors.length) throw new Error(`${where}: ${errors.join('; ')}`);
      await context.close();
    }
    console.log('✓ list example: immediate ticks, a confirmed exit, other outcomes and unmounting at 375px, light and dark, also with reduced motion');
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The list example's ticks (#188) against the synthetic hooks of
 * EXAMPLES_PAGE: a tick shows at once and is sent once; only a confirmed
 * write moves the row to Done, after a short exit that a list read does not
 * end early (at once with reduced motion); a refused or unconfirmed write
 * drops the tick and shows its notice; rows tick side by side, back and
 * forth; focus moves on from a leaving row, past boxes that are still
 * saving, or stays with it when no usable box is left; and a tick of an
 * earlier target or an unmounted screen ends without effect.
 */
async function tickCheck(page, where, reduced) {
  const long = 'Vorratspackung'.repeat(4);
  const row = (name) => page.locator('li', { has: page.getByRole('link', { name, exact: true }) });
  const press = (name) => row(name).locator('[data-slot="checkbox"]').click();
  // Items by name, as the rows show them before the screen unmounts.
  const iris = {};
  for (const name of ['Bread', 'Milk', long]) iris[name] = await row(name).getAttribute('data-item');
  const answer = (name, outcome) =>
    page.evaluate(([iri, outcome]) => window.sdkCheck.answer(iri, outcome), [iris[name], outcome]);
  const refresh = () => page.evaluate(() => window.sdkCheck.refresh());
  const calls = () => page.evaluate(() => window.sdkCheck.calls.length);
  // Where a row is: its group (0 open, 1 done), whether it is leaving,
  // ticked and saving, and its buttons.
  const state = (name) =>
    page.evaluate((name) => {
      const li = [...document.querySelectorAll('li')].find((li) => li.querySelector('a')?.textContent === name);
      return {
        group: [...document.querySelectorAll('ul')].indexOf(li.parentElement),
        leaving: li.inert,
        ticked: li.querySelector('input[type="checkbox"]').checked,
        saving: li.querySelector('[role="status"]').textContent,
        buttons: [...li.querySelectorAll('button')].map((button) => button.textContent || button.getAttribute('aria-label')),
      };
    }, name);
  // Waits up to 150 ms (less than the exit) for a row to show `expected`.
  const expect = async (name, expected, step) => {
    for (let tries = 0; ; tries++) {
      const shown = await state(name);
      const wrong = Object.keys(expected).find((key) => JSON.stringify(shown[key]) !== JSON.stringify(expected[key]));
      if (!wrong) return;
      if (tries === 15)
        throw new Error(`${where}, ${step}: ${name} has ${wrong} ${JSON.stringify(shown[wrong])}, expected ${JSON.stringify(expected[wrong])}`);
      await page.waitForTimeout(10);
    }
  };
  // Waits out the exit, then a frame.
  const settled = () => page.waitForTimeout(400);

  // A press ticks at once, saves once and leaves the other rows usable.
  await press('Bread');
  await expect('Bread', { group: 0, leaving: false, ticked: true, saving: 'Saving: Bread', buttons: [] }, 'pending');
  await press('Bread');
  await expect('Bread', { ticked: true, saving: 'Saving: Bread' }, 'pressed again');
  await press(long);
  if ((await calls()) !== 2) throw new Error(`${where}: a pending tick was sent again`);
  await expect(long, { ticked: true, saving: `Saving: ${long}` }, 'a second row');
  // A refusal drops the tick and shows the row's notice.
  await answer(long, { kind: 'not-saved', reason: 'refused', problem: { kind: 'refused', status: 403 } });
  await expect(long, { group: 0, leaving: false, ticked: false, saving: '' }, 'refused');
  if (!(await row(long).locator('section').count())) throw new Error(`${where}: a refused tick shows no notice`);
  await expect('Bread', { ticked: true, saving: 'Saving: Bread' }, 'beside a refusal');
  // A confirmed tick leaves, also while the list reads again.
  await answer('Bread', { kind: 'saved' });
  await refresh();
  if (!reduced) await expect('Bread', { group: 0, leaving: true, ticked: true, saving: '' }, 'leaving');
  else await expect('Bread', { group: 1, leaving: false, ticked: true }, 'saved without motion');
  await settled();
  await expect('Bread', { group: 1, leaving: false, ticked: true, saving: '' }, 'saved');
  // Back again from Done, by keyboard: the focus stays while it saves and
  // moves on to the next usable checkbox when the row leaves.
  await row('Bread').getByRole('checkbox').focus();
  await page.keyboard.press('Space');
  await expect('Bread', { group: 1, ticked: false, saving: 'Saving: Bread' }, 'unticked');
  if (!(await row('Bread').getByRole('checkbox').evaluate((input) => input === document.activeElement)))
    throw new Error(`${where}: a pending tick lost the focus`);
  await answer('Bread', { kind: 'saved' });
  await settled();
  await expect('Bread', { group: 0, leaving: false, ticked: false }, 'unticked and saved');
  if (!(await row('Milk').getByRole('checkbox').evaluate((input) => input === document.activeElement)))
    throw new Error(`${where}: the focus did not move on from a leaving row`);
  await refresh();
  // An unconfirmed write drops the tick and keeps its recovery.
  await press(long);
  await answer(long, { kind: 'unconfirmed', current: undefined, desiredObserved: false });
  await expect(long, { group: 0, leaving: false, ticked: false, saving: '' }, 'unconfirmed');
  if (!(await row(long).getByRole('button', { name: 'Check current version' }).count()))
    throw new Error(`${where}: an unconfirmed tick hides its recovery`);
  // A tick of an unmounted screen or an earlier target ends without effect.
  await press('Bread');
  await page.evaluate(() => window.sdkCheck.mount(false));
  await answer('Bread', { kind: 'saved' });
  await page.evaluate(() => window.sdkCheck.mount(true));
  await expect('Bread', { group: 1, leaving: false, ticked: true, saving: '' }, 'saved while unmounted');
  await refresh();
  await press('Bread');
  await page.evaluate(() => window.sdkCheck.target('target-2'));
  await expect('Bread', { group: 1, ticked: true, saving: '' }, 'another target');
  await answer('Bread', { kind: 'saved' });
  await expect('Bread', { group: 0, leaving: false, ticked: false }, 'saved for an earlier target');
  await settled();
  // The only usable open row passes the focus on to the Done group.
  await refresh();
  await row('Bread').getByRole('checkbox').focus();
  await page.keyboard.press('Space');
  await answer('Bread', { kind: 'saved' });
  await settled();
  await expect('Bread', { group: 1, leaving: false, ticked: true }, 'the last open row');
  if (!(await row('Milk').getByRole('checkbox').evaluate((input) => input === document.activeElement)))
    throw new Error(`${where}: the focus did not move on from the last open row`);
  // Two writes at once (#208): the focused row leaves, and the focus skips
  // the other row's box, which is still saving; with no usable box left,
  // the row takes it back in its new group, on its link.
  await refresh();
  await press('Bread');
  await row('Milk').getByRole('checkbox').focus();
  await page.keyboard.press('Space');
  await expect('Milk', { group: 1, ticked: false, saving: 'Saving: Milk' }, 'beside another pending tick');
  await expect('Bread', { group: 1, ticked: false, saving: 'Saving: Bread' }, 'pending beside the focused tick');
  await answer('Milk', { kind: 'saved' });
  await settled();
  await expect('Milk', { group: 0, leaving: false, ticked: false }, 'saved beside a pending tick');
  if (await row('Bread').getByRole('checkbox').evaluate((input) => input === document.activeElement))
    throw new Error(`${where}: the focus moved to a checkbox that is still saving`);
  if (!(await row('Milk').getByRole('link').evaluate((link) => link === document.activeElement)))
    throw new Error(`${where}: the row lost the focus beside a pending tick`);
  await answer('Bread', { kind: 'not-saved', reason: 'refused', problem: { kind: 'refused', status: 403 } });
  await expect('Bread', { group: 1, ticked: true, saving: '' }, 'refused beside the moved row');
  // Alone in the list, the row takes the focus back in its new group: on
  // its link while its checkbox waits for the list to read it again.
  await refresh();
  await page.evaluate((iri) => window.sdkCheck.keep(iri), iris.Bread);
  await row('Bread').getByRole('checkbox').focus();
  await page.keyboard.press('Space');
  await answer('Bread', { kind: 'saved' });
  await settled();
  await expect('Bread', { group: 0, leaving: false, ticked: false }, 'the only row');
  if (!(await row('Bread').getByRole('link').evaluate((link) => link === document.activeElement)))
    throw new Error(`${where}: the only row lost the focus when it moved`);
}

/**
 * The built app takes only browser code from the tooling: its theme helper,
 * none of the Vite plugin's Node modules.
 */
function bundleCheck(repo) {
  const assets = join(repo, 'site-dist', FIXTURE, 'assets');
  const scripts = readdirSync(assets)
    .filter((name) => name.endsWith('.js'))
    .map((name) => [name, readFileSync(join(assets, name), 'utf8')]);
  if (!scripts.length) throw new Error('the built app has no script');
  for (const [name, code] of scripts)
    for (const node of [/["'`]node:/, /\breadFileSync\b/, /\bcreateHash\b/])
      if (node.test(code))
        throw new Error(`assets/${name} contains Node code (${node})`);
  if (!scripts.some(([, code]) => code.includes('data-sempods-theme')))
    throw new Error('the built app does not contain the shared theme helper');
  console.log('✓ built app bundles the theme helper and no Node modules');
}

/** Configures a site, builds it for real and checks the profiles. */
function publish(repo) {
  const dir = join(repo, 'apps', FIXTURE);
  const production = PRODUCTION;
  const preview = 'https://preview--apps.example.org';
  // check built the local profile into dist/; build-site must leave it there.
  const assets = (path) => readdirSync(join(path, 'assets')).sort();
  const localBuild = assets(join(dir, 'dist')).join();
  // One real build; the layout is covered by build-site's tests.
  pnpmRun(
    repo,
    'configure-site',
    '--production',
    production,
    '--preview',
    preview,
  );
  pnpmRun(repo, 'build-site');
  const site = join(repo, 'site-dist');
  checkDemoOutput(dir, join(site, FIXTURE));
  for (const file of [
    'index.html',
    '404.html',
    `${FIXTURE}/index.html`,
    `${FIXTURE}/callback.html`,
    `${FIXTURE}/sw.js`,
    `${FIXTURE}/manifest.webmanifest`,
    `${FIXTURE}/app.jsonld`,
    `${FIXTURE}/client.json`,
    `${FIXTURE}/build.json`,
    `${FIXTURE}/${SCREENSHOTS[0].src}`,
    `apps/${FIXTURE}/index.html`,
    'apps.jsonld',
    '_headers',
    `${FIXTURE}/licenses/app-sdk/NOTICE`,
    `${FIXTURE}/licenses/app-ui/NOTICE`,
  ])
    if (!existsSync(join(site, file)))
      throw new Error(`build-site wrote no ${file}`);
  // The headers revalidate the service worker and manifest the build wrote,
  // by a rule whose path matches the file's as the hosts match it: a
  // placeholder such as :app stands for one path segment.
  const headers = readFileSync(join(site, '_headers'), 'utf8');
  const matches = (rule, path) =>
    new RegExp(
      `^${rule.split('/').map((segment) => (segment.startsWith(':') ? '[^/]+' : segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')}$`,
    ).test(path);
  for (const file of ['sw.js', 'manifest.webmanifest'])
    if (
      ![...headers.matchAll(/^(\/\S*)\n((?: {2}.*\n)+)/gm)].some(
        ([, rule, values]) =>
          matches(rule, `/${FIXTURE}/${file}`) &&
          values.includes('  Cache-Control: public, max-age=0, must-revalidate\n'),
      )
    )
      throw new Error(`_headers does not revalidate ${FIXTURE}/${file}`);
  // The plugin keeps the members its types do not know yet, and the
  // manifest names the language of its texts.
  const manifest = readJson(join(site, FIXTURE, 'manifest.webmanifest'));
  const expected = {
    lang: 'en',
    name: 'Self test',
    name_localized: { de: 'Selbsttest' },
    categories: ['utilities'],
    background_color: '#3e6b56',
    theme_color: '#3e6b56',
  };
  for (const [key, value] of Object.entries(expected))
    if (JSON.stringify(manifest[key]) !== JSON.stringify(value))
      throw new Error(
        `the built manifest has ${key} ${JSON.stringify(manifest[key])}, not ${JSON.stringify(value)}`,
      );
  if (!manifest.icons?.some((icon) => icon.purpose === 'maskable'))
    throw new Error('the built manifest names no maskable icon');
  // The manifest lists the screenshots below the app's path with one label;
  // the service worker does not precache them.
  const shots = SCREENSHOTS.map(({ label_localized, ...shot }) => ({
    ...shot,
    src: `/${FIXTURE}/${shot.src}`,
  }));
  if (JSON.stringify(manifest.screenshots) !== JSON.stringify(shots))
    throw new Error(`the built manifest has the screenshots ${JSON.stringify(manifest.screenshots)}`);
  const worker = readFileSync(join(site, FIXTURE, 'sw.js'), 'utf8');
  if (!worker.includes('icon-512') || worker.includes('screenshots/'))
    throw new Error('the service worker precaches the screenshots or no icons');
  if (!existsSync(join(site, FIXTURE, 'icon-maskable-512.png')))
    throw new Error('build-site wrote no maskable icon');
  const did = readJson(join(site, FIXTURE, 'did.json'));
  if (did.id !== `did:web:apps.example.org:${FIXTURE}`)
    throw new Error(`unexpected did.json id ${did.id}`);
  // The published descriptions name the app by its IRI, and build.json lists
  // every file the real build wrote, with its digest.
  const iri = `${production}/${FIXTURE}/`;
  const description = readJson(join(site, FIXTURE, 'app.jsonld'));
  if (
    description['@id'] !== iri ||
    description.name?.de !== 'Selbsttest' ||
    !description.identifier?.includes(did.id) ||
    description.mainEntityOfPage?.['@id'] !== `${production}/apps/${FIXTURE}/` ||
    description.screenshot?.[1]?.contentUrl !== `${iri}${SCREENSHOTS[1].src}` ||
    description.screenshot[1].width !== 1280 ||
    description.screenshot[1].caption?.de !== SCREENSHOTS[1].label_localized.de
  )
    throw new Error(`unexpected app.jsonld ${JSON.stringify(description)}`);
  if (readJson(join(site, FIXTURE, 'client.json')).client_uri !== iri)
    throw new Error('client.json names another app');
  if (!readFileSync(join(site, FIXTURE, 'index.html'), 'utf8').includes(`href="/${FIXTURE}/app.jsonld"`))
    throw new Error('the app page does not link its description');
  // The overview shows the app as its description has it.
  const overview = readFileSync(join(site, 'index.html'), 'utf8');
  for (const part of [
    '<html lang="en" data-languages="en de">',
    `<a class="listing" href="/apps/${FIXTURE}/">`,
    `<a class="open" href="/${FIXTURE}/" target="_blank" rel="noopener noreferrer">`,
  ])
    if (!overview.includes(part)) throw new Error(`the overview has no ${part}`);
  // The app's page: the address to share, with a link preview.
  const appPage = readFileSync(join(site, 'apps', FIXTURE, 'index.html'), 'utf8');
  for (const part of [
    `<link rel="canonical" href="${production}/apps/${FIXTURE}/" />`,
    `<meta property="og:image" content="${iri}${SCREENSHOTS[1].src}" />`,
    `<meta property="og:image:alt" content="${SCREENSHOTS[1].label}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    '<details class="install">',
  ])
    if (!appPage.includes(part)) throw new Error(`the app's page has no ${part}`);
  const listed = readJson(join(site, FIXTURE, 'build.json')).files;
  const built = readdirSync(join(site, FIXTURE), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== 'build.json')
    .map((entry) => `/${FIXTURE}/${relative(join(site, FIXTURE), join(entry.parentPath, entry.name)).split(sep).join('/')}`)
    .sort();
  if (JSON.stringify(listed.map((entry) => entry.path).sort()) !== JSON.stringify(built))
    throw new Error('build.json does not list exactly the built files');
  for (const { path, sha256 } of listed)
    if (createHash('sha256').update(readFileSync(join(site, path))).digest('hex') !== sha256)
      throw new Error(`build.json has another digest for ${path}`);
  if (assets(join(dir, 'dist')).join() !== localBuild)
    throw new Error('build-site changed the local build in dist/');
  // The shipped bundle itself must select the profile: Vite inlines the build
  // mode as the key that picks it (`production` in a plain build). Rolldown
  // 1.6 and later resolve that lookup, so only the profile's name is left, in
  // the variable that `profiles[profile] ?? unconfigured(profile)` reads.
  const SELECTS_PRODUCTION =
    /\[\s*[`'"]sempods-production[`'"]\s*\]|=\s*[`'"]production[`'"]\s*[,;]\s*[\w$]+\s*=\s*[\w$]+\[[\w$]+\]\s*\?\?/;
  const selects = (path) =>
    assets(path)
      .filter((file) => file.endsWith('.js'))
      .some((file) =>
        SELECTS_PRODUCTION.test(
          readFileSync(join(path, 'assets', file), 'utf8'),
        ),
      );
  if (!selects(join(site, FIXTURE)))
    throw new Error('the site bundle does not select the production profile');
  if (selects(join(dir, 'dist')))
    throw new Error('the local bundle selects a published profile');

  const test = join(dir, 'src', 'site-profile.test.ts');
  writeFileSync(test, PROFILE_TEST);
  const callback = (origin) => `${origin}/${FIXTURE}/callback`;
  // What build-site passes for a preview origin of its own.
  const pullRequest = {
    VITE_SEMPODS_CLIENT_ID: `did:web:pr-3.apps.example.org:${FIXTURE}`,
    VITE_SEMPODS_REDIRECT_URI: callback('https://pr-3.apps.example.org'),
  };
  const cases = [
    [[], { profile: 'local', kind: 'dynamic', development: 'loopback-http' }],
    [
      ['--mode', 'sempods-production'],
      {
        profile: 'production',
        kind: 'did-web',
        clientId: `did:web:apps.example.org:${FIXTURE}`,
        redirectUri: callback(production),
      },
    ],
    [
      ['--mode', 'sempods-preview'],
      {
        profile: 'preview',
        kind: 'did-web',
        clientId: `did:web:preview--apps.example.org:${FIXTURE}`,
        redirectUri: callback(preview),
      },
      // The values of a preview origin of its own change no other mode.
      pullRequest,
    ],
    [
      ['--mode', 'sempods-preview-origin'],
      {
        profile: 'preview',
        kind: 'did-web',
        clientId: pullRequest.VITE_SEMPODS_CLIENT_ID,
        redirectUri: pullRequest.VITE_SEMPODS_REDIRECT_URI,
      },
      pullRequest,
    ],
  ];
  try {
    for (const [args, expected, values = {}] of cases) {
      const result = pnpm(
        ['exec', 'vitest', 'run', 'src/site-profile.test.ts', ...args],
        {
          cwd: dir,
          env: { ...process.env, ...values, SEMPODS_EXPECTED: JSON.stringify(expected) },
        },
      );
      if (result.status !== 0)
        throw new Error(`the ${expected.profile} profile was not selected`);
    }
  } finally {
    rmSync(test);
  }
  console.log('✓ site build and profile selection');
}

/**
 * Builds a preview for an origin apps.json does not record, as for one pull
 * request: the real bundle signs in at that origin, and the repository stays
 * as it was.
 */
function previewOriginCheck(repo) {
  const origin = 'https://pr-7.apps.example.org';
  const files = [
    'apps.json',
    `apps/${FIXTURE}/src/sempods.generated.ts`,
    `apps/${FIXTURE}/vite.sempods.generated.ts`,
  ];
  const contents = () => files.map((file) => readFileSync(join(repo, file), 'utf8')).join('\0');
  const before = contents();
  pnpmRun(repo, 'build-site', '--preview-origin', origin);
  if (contents() !== before)
    throw new Error('build-site --preview-origin changed the repository');
  const app = join(repo, 'site-dist', FIXTURE);
  const bundle = () =>
    readdirSync(join(app, 'assets'))
      .filter((file) => file.endsWith('.js'))
      .map((file) => readFileSync(join(app, 'assets', file), 'utf8'))
      .join('\n');
  // The preview origin's identity and callback; any other is one apps.json
  // records, which the bundler may leave in even though no mode selects it.
  const hosts = ['pr-7.apps.example.org', 'apps.example.org', 'preview--apps.example.org'];
  const IDENTITY = new RegExp(`did:web:[a-z0-9.-]+:${FIXTURE}`, 'g');
  const CALLBACK = new RegExp(`https://[a-z0-9.-]+/${FIXTURE}/callback`, 'g');
  // Every name the pattern finds is one of `allowed`, and the first is there.
  const namesOnly = (code, pattern, allowed) => {
    const names = new Set(code.match(pattern));
    if (!names.has(allowed[0]) || [...names].some((name) => !allowed.includes(name)))
      throw new Error(`the preview bundle names ${[...names].join(' ')}, not ${allowed[0]}`);
  };
  const signsIn = (code) => {
    namesOnly(code, IDENTITY, hosts.map((host) => `did:web:${host}:${FIXTURE}`));
    namesOnly(code, CALLBACK, hosts.map((host) => `https://${host}/${FIXTURE}/callback`));
  };
  signsIn(bundle());
  if (readJson(join(app, 'did.json')).id !== `did:web:pr-7.apps.example.org:${FIXTURE}`)
    throw new Error('the preview did.json names another identity');
  if (readJson(join(app, 'app.jsonld'))['@id'] !== `${origin}/${FIXTURE}/`)
    throw new Error('the preview app.jsonld names another address');
  if (!readFileSync(join(repo, 'site-dist', '_headers'), 'utf8').includes('  X-Robots-Tag: noindex\n'))
    throw new Error('the preview _headers let search engines index it');
  // A reader without sign-in needs no identity, so it need not import the
  // generated configuration: such a preview builds too, and names none.
  const main = join(repo, 'apps', FIXTURE, 'src', 'main.tsx');
  const own = readFileSync(main, 'utf8');
  const anonymous = own
    .replace(/^import \{ runtimeOptions \} from '\.\/sempods\.generated\.ts';\n/m, '')
    .replace('createBrowserRuntime({ ...runtimeOptions, ', 'createBrowserRuntime({ ');
  if (anonymous.includes('runtimeOptions'))
    throw new Error('the reader of the article check no longer spreads runtimeOptions as expected');
  writeFileSync(main, anonymous);
  try {
    pnpmRun(repo, 'build-site', '--preview-origin', origin);
  } finally {
    writeFileSync(main, own);
  }
  const reader = bundle();
  // The SDK's own code mentions did:web; the app's identity is absent.
  if (new RegExp(`did:web:[a-z0-9.-]+:${FIXTURE}`).test(reader))
    throw new Error('the anonymous reader bundle names an identity of the app');
  if (readJson(join(app, 'did.json')).id !== `did:web:pr-7.apps.example.org:${FIXTURE}`)
    throw new Error('the anonymous reader preview did.json names another identity');
  // A plugin that loads the generated configuration before the page plugin
  // changes nothing: Vite writes the build values into every module.
  const config = join(repo, 'apps', FIXTURE, 'vite.config.ts');
  const ownConfig = readFileSync(config, 'utf8');
  const diskFirst = `import { readFileSync as readFromDisk } from 'node:fs';\n${ownConfig.replace(
    'plugins: [',
    `plugins: [
    {
      name: 'disk-first',
      enforce: 'pre' as const,
      load: (id: string) =>
        id.endsWith('/src/sempods.generated.ts') ? readFromDisk(id, 'utf8') : null,
    },`,
  )}`;
  if (diskFirst.split('disk-first').length !== 2)
    throw new Error('the fixture vite.config.ts has no plugins list');
  // Also with a second module of the same file, an import with a query.
  const mixed = `${own}
const metadata = import.meta.glob('./*.generated.ts', {
  eager: true,
  query: '?import',
  import: 'app',
});
console.log(metadata);
`;
  writeFileSync(config, diskFirst);
  try {
    for (const source of [own, mixed]) {
      writeFileSync(main, source);
      pnpmRun(repo, 'build-site', '--preview-origin', origin);
      signsIn(bundle());
    }
  } finally {
    writeFileSync(config, ownConfig);
    writeFileSync(main, own);
  }
  console.log('✓ preview build for an origin of its own, also of a reader without sign-in and with another plugin loading the configuration');
}

/** Customizes the repository, then migrates it to a later starter. */
function migrateExercise(repo, work, tooling) {
  const { sections } = readJson(join(TOOLING, 'update-policy.json'));
  const [OWNER] = sections['AGENTS.md'];
  const [RECORD] = sections['INIT.md'];
  const text = (root, file) => readFileSync(join(root, file), 'utf8');
  const edit = (root, file, change) =>
    writeFileSync(join(root, file), change(text(root, file)));
  const span = (file, [begin, end]) => {
    const value = text(repo, file);
    return value.slice(value.indexOf(begin), value.indexOf(end) + end.length);
  };
  edit(repo, 'AGENTS.md', (value) =>
    value.replace(
      'No instance-specific instructions recorded yet.',
      'Answer in German.',
    ),
  );
  edit(repo, 'INIT.md', (value) =>
    value.replace('- Status: not started', '- Status: done'),
  );
  edit(repo, 'docs/start.md', (value) => `${value}\nOwner addition.\n`);
  const owner = span('AGENTS.md', OWNER);
  const record = span('INIT.md', RECORD);

  // A later version whose starter changes the template part of AGENTS.md.
  const { version } = readJson(join(TOOLING, 'package.json'));
  // Newer than the current version, also when that is a final release.
  const next = semver.inc(version, 'patch');
  const later = join(work, 'later');
  cpSync(TOOLING, later, {
    recursive: true,
    filter: (src) =>
      !/[\\/](node_modules|shared)([\\/]|$)/.test(src.slice(TOOLING.length)),
  });
  writeJson(join(later, 'package.json'), {
    ...readJson(join(later, 'package.json')),
    version: next,
  });
  edit(later, 'starter/AGENTS.md', (value) =>
    value.replace(
      'Scope: the whole repository.',
      'Scope: the whole repository and every app in it.',
    ),
  );
  // The owner appended to docs/start.md too: a manual case.
  edit(later, 'starter/docs/start.md', (value) => `${value}\nStarter addition.\n`);
  const laterTarball = pack(later, work);

  // What `pnpm run update` installs: the later version for the root only;
  // the apps still declare the earlier one until migrate moves them.
  const manifest = readJson(join(repo, 'package.json'));
  manifest.devDependencies['@sempods/apps'] = next;
  writeJson(join(repo, 'package.json'), manifest);
  const workspace = readFileSync(join(repo, 'pnpm-workspace.yaml'), 'utf8');
  writeFileSync(
    join(repo, 'pnpm-workspace.yaml'),
    workspace.replace(
      `'@sempods/apps': ${JSON.stringify(`file:${tooling}`)}`,
      `'@sempods/apps': ${JSON.stringify(`file:${laterTarball}`)}`,
    ),
  );
  run('pnpm', [...INSTALL], repo);
  // The baseline's version is not on the registry: take its tarball.
  process.env.SEMPODS_APPS_PACKAGES = dirname(tooling);
  const open = pnpm(['run', 'migrate'], {
    cwd: repo,
    stdio: 'pipe',
    encoding: 'utf8',
  });
  if (
    open.status !== 3 ||
    !/docs\/start\.md: changed here and by the starter/.test(open.stdout)
  )
    throw new Error(
      `migrate did not leave docs/start.md as a manual case:\n${open.stdout}${open.stderr}`,
    );
  // The assistant's decision: both additions.
  edit(repo, 'docs/start.md', (value) => `${value}Starter addition.\n`);
  run('pnpm', ['run', 'migrate', '--done'], repo);
  const installed = join(repo, 'node_modules', '@sempods', 'apps');
  const { revision } = readSnapshot(join(installed, 'shared'));
  const baseline = readBaseline(repo);
  if (baseline.version !== next || baseline.revision !== revision)
    throw new Error('migrate did not advance the baseline to the later starter');
  if (!text(repo, 'AGENTS.md').includes('and every app in it.'))
    throw new Error('migrate did not apply the starter change');
  if (span('AGENTS.md', OWNER) !== owner || span('INIT.md', RECORD) !== record)
    throw new Error('migrate changed the owner section or the setup record');
  if (!/Owner addition\.\nStarter addition\./.test(text(repo, 'docs/start.md')))
    throw new Error('migrate --done did not keep the decided docs/start.md');
  if (existsSync(join(repo, '.sempods-migration')))
    throw new Error('migrate --done left .sempods-migration/ behind');
  const app = readJson(join(repo, 'apps', FIXTURE, 'package.json'));
  if (app.devDependencies['@sempods/apps'] !== next)
    throw new Error('migrate did not move the app to the later tooling');
  pnpmRun(repo, 'check');
  console.log('✓ migrate applies a later starter and keeps owner content');
}

const work = mkdtempSync(join(tmpdir(), 'sempods-self-test-'));
let failed = false;
try {
  const tooling = pack(TOOLING, work);
  const creator = pack(CREATOR, work);
  const listed = run('tar', ['-tzf', tooling], work, true)
    .split('\n')
    .filter(Boolean)
    .map((entry) => entry.replace(/^package\//, ''));
  const missing = REQUIRED.filter((file) => !listed.includes(file));
  const leaked = listed.filter((file) =>
    EXCLUDED.some((prefix) => file.startsWith(prefix)),
  );
  if (missing.length || leaked.length)
    throw new Error(
      `tarball: missing ${missing.join(', ') || 'nothing'}; must not contain ${leaked.join(', ') || 'nothing'}`,
    );
  console.log(`✓ tarball contents (${listed.length} files)`);
  const unpacked = unpack(tooling, join(work, 'unpacked'));
  const revision = checkSnapshot(unpacked, 'tarball snapshot');
  // Packaged instructions and skills link only within the package.
  if (!(await checkLinks(unpacked)))
    throw new Error('links in the packed package do not resolve');
  console.log('✓ links inside the package');

  // pnpm create @sempods/apps runs the creator with its exact @sempods/apps.
  const runner = join(work, 'runner', 'node_modules', '@sempods');
  cpSync(unpack(tooling, join(work, 'u-apps')), join(runner, 'apps'), {
    recursive: true,
  });
  cpSync(unpack(creator, join(work, 'u-create')), join(runner, 'create-apps'), {
    recursive: true,
  });
  const repo = join(work, 'my-apps');
  run(process.execPath, [join(runner, 'create-apps', 'index.mjs'), repo], work);
  const { version } = readJson(join(TOOLING, 'package.json'));
  const baseline = readBaseline(repo);
  if (baseline?.version !== version || baseline.revision !== revision)
    throw new Error('the new repository records another baseline');
  const branch = run('git', ['symbolic-ref', '--short', 'HEAD'], repo, true);
  if (branch.trim() !== 'main')
    throw new Error(`the new repository starts on ${branch.trim()}, not main`);
  for (const path of ['LICENSE', 'CONTRIBUTING.md', 'packages', '.sempods'])
    if (existsSync(join(repo, path)))
      throw new Error(`the new repository must not contain ${path}`);
  if (!(await checkLinks(repo)))
    throw new Error('links in the new repository do not resolve');
  console.log('✓ creator writes the starter and its baseline');

  // The version is not on the registry yet: install it from its tarball,
  // for the root and for each app that declares it (also in the standalone
  // copy, which takes the workspace settings), through an override.
  const manifest = readJson(join(repo, 'package.json'));
  if (manifest.devDependencies['@sempods/apps'] !== version)
    throw new Error('the new repository declares another @sempods/apps');
  const overrides = { '@sempods/apps': `file:${tooling}` };
  if (sdkTarballs) {
    const directory = resolve(sdkTarballs);
    const sdk = {};
    for (const file of readdirSync(directory).filter((name) =>
      name.endsWith('.tgz'),
    )) {
      const tarball = join(directory, file);
      const pkg = JSON.parse(
        run('tar', ['-xOf', tarball, 'package/package.json'], repo, true),
      );
      if (
        ['@sempods/client-sdk', '@sempods/app-sdk', '@sempods/app-ui', '@sempods/web-mcp'].includes(
          pkg.name,
        )
      ) {
        if (pkg.version !== manifest.devDependencies['@sempods/app-sdk'])
          throw new Error(
            `SDK tarball version differs from starter: ${pkg.name}`,
          );
        sdk[pkg.name] = `file:${tarball}`;
      }
    }
    if (!['@sempods/client-sdk', '@sempods/app-sdk', '@sempods/app-ui'].every((name) => sdk[name]))
      throw new Error('Provide one tarball for each SDK package.');
    Object.assign(overrides, sdk);
  }
  writeOverrides(repo, overrides);
  run('pnpm', ['install', '--no-frozen-lockfile'], repo);
  sessionCheck(repo);
  // The tooling's peers for the apps' Vite configuration are optional: the
  // root, which has no Vite of its own, does not get them installed.
  for (const name of ['vite', 'vite-plugin-pwa'])
    if (existsSync(join(repo, 'node_modules', name)))
      throw new Error(`the root installed the optional peer ${name}`);
  await nativeModalCheck(repo);
  checkSnapshot(
    join(repo, 'node_modules', '@sempods', 'apps'),
    'installed snapshot',
  );

  const { chromium, webkit } = createRequire(
    realpathSync(join(repo, 'node_modules/@sempods/apps/package.json')),
  )('playwright');
  const engines = process.env.SEMPODS_TEST_WEBKIT === '1' ? [chromium, webkit] : [chromium];
  const site = join(repo, 'site-dist');
  const empty = 'https://empty.apps.example.org';
  pnpmRun(repo, 'build-site', '--preview-origin', empty);
  for (const engine of engines) await scriptPolicyCheck({ engine, site, origin: empty });
  pnpmRun(repo, 'new-app', FIXTURE, '--title', 'Self test');
  // Verify the executable pnpm selects, not just the installed package
  // version: the tooling's TypeScript 6 must not shadow the app's compiler.
  const app = join(repo, 'apps', FIXTURE);
  // An owner may type import.meta.env strictly: every build of this app
  // type-checks the generated configuration that way.
  writeFileSync(
    join(app, 'src', 'strict-env.d.ts'),
    'interface ViteTypeOptions {\n  strictImportMetaEnv: unknown;\n}\n',
  );
  // The contract and demo must both accept document-relative subjects.
  const examples = join(app, 'data/examples.ttl');
  writeFileSync(examples, readFileSync(examples, 'utf8').replace(
    /<[^>]+> a schema:NoteDigitalDocument/, '<#stamps> a schema:NoteDigitalDocument',
  ));
  const appSource = join(app, 'src/App.tsx');
  const overviewSource = readFileSync(appSource, 'utf8');
  writeFileSync(
    appSource,
    "import { ContextSwitch } from './examples/ContextSwitch.tsx';\n" +
      overviewSource.replace(
        /<h1 className="flex items-center gap-2 text-2xl font-semibold">[\s\S]*?<\/h1>/,
        '<ContextSwitch title={app.title} icon={icon} label="List" />',
      ),
  );
  const expected = readJson(join(app, 'package.json')).devDependencies
    .typescript;
  const compiler = pnpm(['exec', 'tsc', '--version'], {
    cwd: app,
    encoding: 'utf8',
    stdio: 'pipe',
  });
  if (compiler.status !== 0 || compiler.stdout.trim() !== `Version ${expected}`)
    throw new Error(
      `app compiler: expected ${expected}, got ${compiler.stdout.trim() || compiler.stderr.trim()}`,
    );
  const before = readFileSync(join(repo, 'apps.json'), 'utf8');
  const rerun = spawnSync(
    'pnpm',
    ['run', 'new-app', FIXTURE, '--skip-install'],
    { cwd: repo, stdio: 'ignore', shell: process.platform === 'win32' },
  );
  if (rerun.status === 0) throw new Error('a rerun of new-app must be refused');
  if (readFileSync(join(repo, 'apps.json'), 'utf8') !== before)
    throw new Error('a refused rerun changed apps.json');
  standaloneCheck(repo);
  writeFileSync(appSource, overviewSource);
  themeCheck(repo);
  installedSplashCheck(repo, app);
  await ownDesignSystemCheck(repo, engines);
  ownerIcon(repo);
  await demoCheck({ app, chromium });
  pnpmRun(repo, 'regenerate');
  console.log('✓ installed package creates and checks an app');
  publish(repo);
  for (const engine of engines)
    await scriptPolicyCheck({ engine, site, origin: PRODUCTION, fixture: FIXTURE });
  await installedDeploymentCheck(repo, PRODUCTION);
  bundleCheck(repo);
  await overviewCheck(repo);
  await appThemeCheck(repo);
  await examplesCheck(repo);
  await settingsCheck({ app, site: join(repo, 'site-dist'), fixture: FIXTURE, chromium });
  // Even a build with development flags must not ship the local demo.
  await withNodeEnv('development', () =>
    pnpmRun(repo, 'build-site', '--preview-origin', 'https://pr-7.apps.example.org'),
  );
  checkDemoOutput(app, join(repo, 'site-dist', FIXTURE));
  for (const engine of engines)
    await scriptPolicyCheck({ engine, site, origin: 'https://pr-7.apps.example.org', fixture: FIXTURE });
  await articleReaderCheck({ repo, fixture: FIXTURE, pnpmRun, chromium });
  previewOriginCheck(repo);
  // Without an ID, dev lists the apps instead of starting one.
  if (!run('pnpm', ['run', '--silent', 'dev'], repo, true).includes(`${FIXTURE}  Self test  http://127.0.0.1:`))
    throw new Error('pnpm run dev without an ID does not list the app');
  console.log('✓ dev without an ID lists the apps');
  migrateExercise(repo, work, tooling);
  const preview = 'https://pr-7.apps.example.org';
  await installedDeploymentCheck(repo, preview, '--preview-origin', preview);
  // The current stable SDK predates public tools. Exercise the real
  // integration as soon as the installed SDK exports the hook.
  const hook = run(process.execPath, ['--input-type=module', '-e',
    "import * as sdk from '@sempods/app-sdk/react'; console.log(typeof sdk.useWebMcpView)"], app, true);
  const supported = hook.trim() === 'function';
  if (!supported && !semver.prerelease(version))
    throw new Error('A stable release needs a published SDK with useWebMcpView and public reader guidance.');
  if (sdkTarballs && supported && !overrides['@sempods/web-mcp'])
    throw new Error('Provide the matching @sempods/web-mcp tarball for this SDK.');
  if (supported) {
    assert.match(readFileSync(join(repo, 'node_modules/@sempods/app-sdk/docs/ai-app-builder.md'), 'utf8'), /WebMCP/);
    const pkg = readJson(join(app, 'package.json'));
    pkg.dependencies['@sempods/web-mcp'] = pkg.dependencies['@sempods/app-sdk'];
    writeJson(join(app, 'package.json'), pkg);
    run('pnpm', ['install', '--no-frozen-lockfile'], repo);
  }
  await readingCheck({ repo, fixture: FIXTURE, origin: PRODUCTION, pnpmRun, chromium, supported });
} catch (error) {
  console.error(`self-test: ${error.message}`);
  failed = true;
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(failed ? 'self-test failed.' : 'self-test passed.');
process.exit(failed ? 1 : 0);
