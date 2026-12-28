// The skeleton's Settings dialog example (PreferencesDialog.tsx, #187) in a
// browser: from the header's menu and from the sign-in gate, with the
// keyboard, at 375px light and dark, a change of language beside an unsaved
// draft, the app's own larger text, and the startup scripts (this example's
// and the menu example's, Preferences.tsx) that show a stored appearance on
// the static splash before the app's module loads.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, extname, join } from 'node:path';
import { pnpm } from '../../scripts/lib/pnpm.mjs';

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
};

/** The <script> that an example's first lines add to index.html. */
export function startupScript(example) {
  const source = readFileSync(example, 'utf8');
  const lines = source.match(/^\/\/ +<script data-sempods-startup>$[\s\S]*?^\/\/ +<\/script>$/m);
  if (!lines) throw new Error(`${basename(example)} has no startup script`);
  return lines[0].replace(/^\/\/ {4}/gm, '');
}

// Exercise the installed command against the real Vite entry and AppStartup.
// The example module applies the saved appearance before React renders.
export function installedSplashCheck(repo, app) {
  const id = basename(app);
  const index = join(app, 'index.html');
  const entry = join(app, 'src/App.tsx');
  const html = readFileSync(index, 'utf8');
  const source = readFileSync(entry, 'utf8');
  const run = (pass, ...args) => {
    const result = pnpm(['--silent', 'run', 'check:splash', ...args, '--json'], {
      cwd: repo, stdio: 'pipe', encoding: 'utf8',
    });
    assert.equal(result.status, pass ? 0 : 1, result.stdout + result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.pass, pass);
    assert.equal(report.apps.length, 1);
    const [checked] = report.apps;
    assert.equal(checked.id, id);
    return checked;
  };
  const check = (preferences, { pass = true, pinned } = {}) => {
    const checked = preferences ? run(pass, id) : run(pass);
    assert.ifError(checked.error);
    assert.equal(checked.preferences, preferences);
    assert.equal(checked.cases.length, 32);
    assert.deepEqual(new Set(checked.cases.map((c) => c.width)), new Set([375, 1280]));
    for (const { system, name, expected, startup } of checked.cases) {
      const scheme = preferences && ['light', 'dark'].includes(name) ? name : (pinned ?? system);
      assert.equal(expected, scheme === 'light' ? 'rgb(247, 249, 247)' : 'rgb(19, 27, 24)');
      assert.equal(startup, expected);
    }
    return checked.cases.filter((c) => c.failures.length);
  };
  check(false);
  try {
    // Both palette values exist, but the app always uses light.
    writeFileSync(index, html.replace('</head>', '<style>:root { color-scheme: light; }</style></head>'));
    check(false, { pinned: 'light' });

    // Only the language comes from the same key. An external font link
    // must not prevent the local styles from being checked.
    writeFileSync(index, html.replace('</head>',
      '<link rel="stylesheet" href="https://fonts.example.invalid/family.css"></head>',
    ));
    writeFileSync(entry, source + `
try {
  const settings = JSON.parse(localStorage.getItem('${id}:preferences') ?? '{}');
  if (settings.language) document.documentElement.lang = settings.language;
} catch {}
`);
    check(false);

    const withPreferences = "import './examples/Preferences.tsx';\n" + source;
    writeFileSync(entry, withPreferences);
    for (const example of ['Preferences', 'PreferencesDialog']) {
      const script = startupScript(join(app, 'src/examples', example + '.tsx'));
      writeFileSync(index, html.replace('<style>', script + '\n    <style>'));
      check(true);
    }
    // Drop the early script but keep the module. Only the two opposite
    // choices at each width should flash. Also damage a foreign preference.
    writeFileSync(index, html);
    writeFileSync(entry, withPreferences + `
try { localStorage.removeItem('other:preferences'); } catch {}
`);
    const failed = check(true, { pass: false });
    assert.equal(failed.length, 8);
    for (const { name, system, failures } of failed) {
      assert.equal(failures.length, 1);
      if (name === 'other app') assert.match(failures[0], /changed.*other:preferences/);
      else {
        assert.equal(name, system === 'light' ? 'dark' : 'light');
        assert.match(failures[0], /#splash.*index\.html/);
      }
    }
    // The local theme still loads. A second, unavailable stylesheet must
    // fail the check even if the remaining CSS gives the right colours.
    writeFileSync(entry, source);
    writeFileSync(index, html.replace('</head>',
      '<link rel="stylesheet" href="./missing.css"></head>',
    ));
    assert.ok(run(false, id).error.endsWith(`stylesheet did not load: /${id}/missing.css`));
  } finally {
    writeFileSync(entry, source);
    writeFileSync(index, html);
  }
  console.log('✓ installed check:splash checks both recipes, the plain app, missing CSS and script, and a changed preference');
}

/**
 * The root size that step 1 gives src/index.css, as a page style, at the
 * app's own percentage: 100%, or another from the sizing recipe.
 */
export function rootSize(example, percent) {
  const rule = readFileSync(example, 'utf8').match(
    /^\/\/ +(html \{ font-size: calc\(100% \* var\(--text-scale, 1\)\); \})$/m,
  );
  if (!rule) throw new Error('PreferencesDialog.tsx has no root size');
  return `<style>${rule[1].replace('100%', `${percent}%`)}</style>`;
}

const page = (script, root, larger) => ({
  'index.html': `<!doctype html>
<html lang="en" data-actions="inverted" data-secondary="text">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    ${root}
    <script>
      // ?base=125: an app made larger with the sizing recipe.
      if (location.search.includes('base=125'))
        document.querySelector('style').outerHTML = ${JSON.stringify(larger)};
    </script>
    ${script}
  </head>
  <body><div id="root"></div><script type="module" src="./main.tsx"></script></body>
</html>
`,
  'main.tsx': `import '../src/index.css';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRuntime } from '@sempods/app-sdk';
import { AppAccess, SempodsProvider, useMessages } from '@sempods/app-sdk/react';
import { HeaderMenu, I18nProvider, Input } from '@sempods/app-ui';
import { runtimeOptions } from '../src/sempods.generated.ts';
import { preferenceTexts, usePreferences } from '../src/examples/Preferences.tsx';
import { SettingsContent, SettingsDialog } from '../src/examples/PreferencesDialog.tsx';

const runtime = createBrowserRuntime(runtimeOptions);
const gate = new URLSearchParams(location.search).has('gate');

function App() {
  const preferences = usePreferences();
  return (
    <SempodsProvider runtime={runtime} language={preferences.language} locale={preferences.locale}>
      <I18nProvider locale={preferences.locale}>
        <Frame preferences={preferences} />
      </I18nProvider>
    </SempodsProvider>
  );
}

function Frame({ preferences }: { readonly preferences: ReturnType<typeof usePreferences> }) {
  // As the example's first lines wire it.
  const [open, setOpen] = useState(false);
  const label = useMessages(preferenceTexts).settings;
  const settings = { label, content: <SettingsContent {...preferences} /> };
  return (
    <main className="mx-auto grid max-w-3xl gap-4 p-4">
      <HeaderMenu label="Menu" items={[{ label, onSelect: () => setOpen(true) }]} />
      <Input aria-label="Draft" />
      <SettingsDialog settings={settings} isOpen={open} onOpenChange={setOpen} />
      {gate && <AppAccess appName="Self test" settings={settings} />}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
`,
  'vite.config.ts': `import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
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
});
`,
});

async function serve(context, root) {
  await context.route('**/*', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const file = join(root, path.endsWith('/') ? path + 'index.html' : path);
    if (!existsSync(file)) return route.abort();
    await route.fulfill({
      body: readFileSync(file),
      contentType: MIME[extname(file)] ?? 'application/octet-stream',
    });
  });
}

// What the page shows: appearance, language, root size and the open dialog.
const shown = (page) =>
  page.evaluate(() => {
    // The settings' surface: the nearest box with a background of its own.
    let dialog = document.querySelector('[role=radiogroup]');
    while (dialog && getComputedStyle(dialog).backgroundColor === 'rgba(0, 0, 0, 0)')
      dialog = dialog.parentElement;
    const box = (el) => el.getBoundingClientRect();
    return {
      dark: getComputedStyle(document.documentElement).colorScheme === 'dark',
      lang: document.documentElement.lang,
      fontSize: getComputedStyle(document.documentElement).fontSize,
      overflow: document.documentElement.scrollWidth - innerWidth,
      background: dialog && getComputedStyle(dialog).backgroundColor,
      dialog: dialog && box(dialog).toJSON(),
      small: [...document.querySelectorAll('[role=radio], [aria-pressed]')]
        .filter((el) => dialog?.contains(el))
        .filter((el) => box(el).width < 44 || box(el).height < 44 || box(el).right > innerWidth)
        .map((el) => el.textContent),
    };
  });

/** Checks one presentation: choices, keyboard, language, larger text. */
async function exercise(page, where, returnTo, settingsLabel, sizes) {
  const dialog = page.getByRole('dialog', { name: settingsLabel.en });
  await dialog.waitFor();
  const appearance = dialog.getByRole('radiogroup', { name: 'Appearance' });
  const language = dialog.getByRole('radiogroup', { name: 'Language' });
  assert.equal(await appearance.getByRole('radio').count(), 3, `${where}: appearance choices`);
  assert.equal(await language.getByRole('radio').count(), 3, `${where}: language choices`);
  assert.equal(await appearance.getByRole('radio', { name: 'System' }).isChecked(), true, `${where}: System first`);
  const before = await shown(page);
  assert.equal(before.overflow <= 0, true, `${where}: the page scrolls sideways`);
  assert.equal(before.dialog.x >= 0 && before.dialog.right <= 375, true, `${where}: the dialog leaves the screen`);
  assert.deepEqual(before.small, [], `${where}: targets below 44px or off screen`);
  assert.equal(before.fontSize, sizes.base, `${where}: the app's root size`);
  // Arrow keys move within the group, Space chooses; a choice cannot be emptied.
  await appearance.getByRole('radio', { name: 'System' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  assert.equal(await appearance.getByRole('radio', { name: 'Light' }).isChecked(), true, `${where}: Space chooses Light`);
  await page.keyboard.press('Space');
  assert.equal(await appearance.getByRole('radio', { name: 'Light' }).isChecked(), true, `${where}: the choice was emptied`);
  const light = await shown(page);
  assert.equal(light.dark, false, `${where}: Light`);
  await appearance.getByRole('radio', { name: 'Dark' }).click();
  const dark = await shown(page);
  assert.equal(dark.dark, true, `${where}: Dark`);
  assert.notEqual(dark.background, light.background, `${where}: the dialog keeps its colours in Dark`);
  // German at once, in place: the dialog stays open under its new title.
  await language.getByRole('radio', { name: 'Deutsch' }).click();
  const german = page.getByRole('dialog', { name: settingsLabel.de });
  await german.waitFor();
  assert.equal((await shown(page)).lang, 'de', `${where}: <html lang>`);
  await german.getByRole('radiogroup', { name: 'Darstellung' }).waitFor();
  // The app's own preference keeps its value across closing and reopening.
  const large = german.getByRole('button', { name: 'Größere Schrift' });
  await large.click();
  assert.equal(await large.getAttribute('aria-pressed'), 'true', `${where}: larger text pressed`);
  assert.equal((await shown(page)).fontSize, sizes.large, `${where}: larger text`);
  await page.keyboard.press('Escape');
  await german.waitFor({ state: 'hidden' });
  // React Aria's FocusScope returns the focus in the animation frame after
  // the dialog unmounts, so it can still be on <body> when hidden resolves.
  const returned = await page
    .waitForFunction((el) => el === document.activeElement, await returnTo().elementHandle())
    .then(() => true, () => false);
  assert.equal(returned, true, `${where}: Escape returns the focus`);
  return german;
}

export async function settingsCheck({ app, site, fixture, chromium }) {
  const example = join(app, 'src/examples/PreferencesDialog.tsx');
  const script = startupScript(example);
  const menuScript = startupScript(join(app, 'src/examples/Preferences.tsx'));
  const dir = join(app, 'settings-check');
  mkdirSync(dir);
  const files = page(script, rootSize(example, 100), rootSize(example, 125));
  for (const [file, source] of Object.entries(files))
    writeFileSync(join(dir, file), source);
  const browser = await chromium.launch();
  try {
    const built = spawnSync(
      'pnpm',
      ['exec', 'vite', 'build', '--config', 'settings-check/vite.config.ts'],
      { cwd: app, stdio: 'inherit', shell: process.platform === 'win32' },
    );
    if (built.status !== 0) throw new Error('the settings page does not build');
    const root = join(dir, 'dist');
    const url = 'http://localhost/settings-check/index.html';
    const open = async (colorScheme) => {
      const context = await browser.newContext({
        viewport: { width: 375, height: 812 },
        colorScheme,
        locale: 'en-US',
      });
      await serve(context, root);
      const tab = await context.newPage();
      tab.setDefaultTimeout(5000);
      const errors = [];
      tab.on('pageerror', (error) => errors.push(error.message));
      return { context, page: tab, errors };
    };
    const label = { en: 'Settings', de: 'Einstellungen' };
    // Light and dark on the default root size; larger text also on a 125%
    // root, where it grows from 20px instead of setting a size of its own.
    const runs = [
      ['light', 100, { base: '16px', large: '18px' }],
      ['dark', 100, { base: '16px', large: '18px' }],
      ['light', 125, { base: '20px', large: '22.5px' }],
    ];
    for (const [colorScheme, base, sizes] of runs) {
      // From the header's menu, with the keyboard.
      let where = `menu dialog, ${colorScheme}, ${base}% root`;
      let { context, page: tab, errors } = await open(colorScheme);
      await tab.goto(`${url}?base=${base}`);
      const draft = tab.getByRole('textbox', { name: 'Draft' });
      await draft.fill('Unsaved milk');
      await tab.getByRole('button', { name: 'Menu' }).focus();
      await tab.keyboard.press('Enter');
      await tab.getByRole('menuitem', { name: label.en }).waitFor();
      await tab.keyboard.press('Enter');
      const menu = () => tab.getByRole('button', { name: 'Menu' });
      const reopened = await exercise(tab, where, menu, label, sizes);
      await tab.keyboard.press('Enter');
      await tab.getByRole('menuitem', { name: label.de }).click();
      await reopened.waitFor();
      assert.equal(await reopened.getByRole('button', { name: 'Größere Schrift' }).getAttribute('aria-pressed'), 'true', `${where}: larger text after reopening`);
      assert.equal(await reopened.getByRole('radio', { name: 'Deutsch' }).isChecked(), true, `${where}: German after reopening`);
      await reopened.getByRole('button', { name: 'Schließen' }).click();
      await reopened.waitFor({ state: 'hidden' });
      assert.equal(await draft.inputValue(), 'Unsaved milk', `${where}: the draft was lost`);
      // Stored: after a reload the page starts in the choices.
      await tab.reload();
      await draft.waitFor();
      const reloaded = await shown(tab);
      assert.deepEqual(
        [reloaded.dark, reloaded.lang, reloaded.fontSize],
        [true, 'de', sizes.large],
        `${where}: the choices after a reload`,
      );
      if (errors.length) throw new Error(`${where}: ${errors.join('; ')}`);
      await context.close();
      if (base !== 100) continue;

      // Above the sign-in gate: its settings button opens the same content.
      where = `gate settings, ${colorScheme}`;
      ({ context, page: tab, errors } = await open(colorScheme));
      await tab.goto(`${url}?gate`);
      const button = tab.getByRole('button', { name: label.en });
      await button.waitFor();
      await button.focus();
      await tab.keyboard.press('Enter');
      const gateButton = () => tab.getByRole('button', { name: label.de });
      const again = await exercise(tab, where, gateButton, label, sizes);
      await tab.keyboard.press('Enter');
      await again.waitFor();
      assert.equal(await again.getByRole('button', { name: 'Größere Schrift' }).getAttribute('aria-pressed'), 'true', `${where}: larger text after reopening`);
      await tab.keyboard.press('Escape');
      await again.waitFor({ state: 'hidden' });
      // The gate stays: its own Settings button, now in German.
      await tab.getByRole('button', { name: label.de }).waitFor();
      if (errors.length) throw new Error(`${where}: ${errors.join('; ')}`);
      await context.close();
    }

    // The static splash before the app's module loads: each example's
    // startup script in the published app's index.html, with the app's
    // script blocked. The menu's script shows the appearance only.
    const html = readFileSync(join(site, fixture, 'index.html'), 'utf8');
    assert.ok(html.includes('<style>'), 'the published index.html has no <style>');
    const splashRoot = join(dir, 'splash');
    mkdirSync(join(splashRoot, fixture), { recursive: true });
    const key = `${fixture}:preferences`;
    const cases = [
      ['dark stored, light system', 'light', { [key]: '{"appearance":"dark"}' }, true, '16px'],
      ['light stored, dark system', 'dark', { [key]: '{"appearance":"light","largeText":true}' }, false, '18px'],
      ['system stored, dark system', 'dark', { [key]: '{"appearance":"system"}' }, true, '16px'],
      ['invalid storage', 'dark', { [key]: '{"appearance":' }, true, '16px'],
      ['another app', 'light', { 'other:preferences': '{"appearance":"dark"}' }, false, '16px'],
      ['blocked storage', 'light', null, false, '16px'],
      ['125% root', 'light', { [key]: '{"appearance":"light"}' }, false, '20px', 125],
      ['larger text on a 125% root', 'light', { [key]: '{"largeText":true}' }, false, '22.5px', 125],
    ];
    const splashRuns = [
      ['settings', script, (fontSize) => fontSize],
      ['menu', menuScript, (fontSize, base) => `${(16 * base) / 100}px`],
    ].flatMap(([variant, startup, sizeOf]) =>
      cases.map(([name, colorScheme, stored, dark, fontSize, base = 100]) => ({
        where: `${variant}, ${name}`,
        startup,
        colorScheme,
        stored,
        dark,
        fontSize: sizeOf(fontSize, base),
        base,
      })),
    );
    for (const { where, startup, colorScheme, stored, dark, fontSize, base } of splashRuns) {
      // The app's root size as its src/index.css would set it, then the script.
      writeFileSync(
        join(splashRoot, fixture, 'index.html'),
        html.replace('<style>', `${rootSize(example, base)}\n    ${startup}\n    <style>`),
      );
      const context = await browser.newContext({ colorScheme, serviceWorkers: 'block' });
      await context.addInitScript((stored) => {
        if (!stored)
          Object.defineProperty(window, 'localStorage', {
            get() {
              throw new DOMException('blocked', 'SecurityError');
            },
          });
        else for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
      }, stored);
      await serve(context, splashRoot);
      await context.route(/\.js$/, (route) => route.abort());
      const tab = await context.newPage();
      const errors = [];
      tab.on('pageerror', (error) => errors.push(error.message));
      await tab.goto(`http://localhost/${fixture}/`);
      const splash = await tab.locator('#splash').evaluate((node) => {
        const [r, g, b] = getComputedStyle(node).backgroundColor.match(/[\d.]+/g).map(Number);
        return {
          dark: r + g + b < 3 * 128,
          fontSize: getComputedStyle(document.documentElement).fontSize,
        };
      });
      assert.deepEqual(splash, { dark, fontSize }, `splash, ${where}`);
      if (errors.length) throw new Error(`splash, ${where}: ${errors.join('; ')}`);
      await context.close();
    }
    console.log(
      '✓ settings example: menu dialog and sign-in gate, keyboard and focus, 375px light and dark, language beside a draft, larger text, splash before the module with either example script',
    );
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
