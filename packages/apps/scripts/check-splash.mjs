#!/usr/bin/env node
// Check the built HTML splash and the first SDK startup layer without a
// running server, a Pod or access to the owner's browser profile.
// Usage: pnpm run check:splash [<id>] [--json] [--install-browser]
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  browserArgs,
  fileFrom,
  launch,
  MISSING_BROWSER,
  SCHEMES,
  selectedApps,
  withBuild,
} from './lib/browser-check.mjs';
import { repositoryRoot } from './lib/paths.mjs';

// The local build has a dynamic identity and needs a loopback origin.
const ORIGIN = 'http://localhost';
const WIDTHS = [375, 1280];

export function splashCases(id) {
  const key = `${id}:preferences`;
  const other = `${id === 'other' ? 'another' : 'other'}:preferences`;
  const saved = (appearance) => JSON.stringify({ appearance, language: 'de' });
  return SCHEMES.flatMap((system) => {
    const opposite = system === 'light' ? 'dark' : 'light';
    return [
      ...[...SCHEMES, 'system'].map((name) => ({ name, value: saved(name) })),
      { name: 'empty' },
      { name: 'malformed', value: '{"appearance":' },
      { name: 'unknown', value: saved('unknown') },
      { name: 'blocked', value: saved(opposite) },
      { name: 'other app', foreign: saved(opposite) },
    ].map(({ name, value, foreign }) => ({
      system,
      name,
      stored: { [key]: value ?? null, [other]: foreign ?? null },
    }));
  });
}

// Runs before even the first inline script. A link can have a sheet after a
// failed response too, so wait for the browser's actual load or error event.
function prepare({ name, stored }) {
  const styles = new Map();
  const record = ({ target, type }) => {
    if (target instanceof HTMLLinkElement) styles.set(target, type);
  };
  document.addEventListener('load', record, true);
  document.addEventListener('error', record, true);

  // Keep the original reference even when denying the page storage access.
  const storage = window.localStorage;
  for (const [key, value] of Object.entries(stored))
    if (value !== null) storage.setItem(key, value);
  window.checkSplash = {
    styles,
    changed: () => Object.keys(stored).filter((key) => storage.getItem(key) !== stored[key]),
  };
  if (name === 'blocked')
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage blocked', 'SecurityError'); },
    });
}

function stylesReady() {
  if (document.readyState === 'loading') return false;
  const links = [...document.querySelectorAll('link[rel~="stylesheet"]')]
    .filter((link) => new URL(link.href).origin === location.origin);
  if (!links.length) return 'the built page links no local stylesheet';
  const { styles } = window.checkSplash;
  const failed = links.find((link) => styles.get(link) === 'error');
  if (failed) return `stylesheet did not load: ${new URL(failed.href).pathname}`;
  return links.every((link) => styles.get(link) === 'load');
}

// Runs in the built page with CSS loaded and the entry still pending.
function observe(schemes) {
  const splash = document.getElementById('splash');
  if (!splash) throw new Error('the built page has no #splash');
  // Resolve the app's own token independently of the appearance the script
  // actually applied. Comparing the two screens alone could pass two mistakes.
  const probe = document.createElement('span');
  probe.style.backgroundColor = 'var(--sempods-bg, var(--background))';
  document.body.append(probe);
  const backgrounds = {};
  for (const scheme of schemes) {
    probe.style.colorScheme = scheme;
    backgrounds[scheme] = getComputedStyle(probe).backgroundColor;
  }
  probe.remove();
  if (Object.values(backgrounds).includes('rgba(0, 0, 0, 0)'))
    throw new Error('the stylesheet provides no startup background');
  const result = {
    backgrounds,
    rootScheme: getComputedStyle(document.documentElement).colorScheme,
    splash: getComputedStyle(splash).backgroundColor,
    changed: window.checkSplash.changed(),
  };
  // AppStartup can disappear between two Playwright polls. Capture its
  // first colour in the page itself. The inline script has the same marker.
  const observer = new MutationObserver(() => {
    const layer = document.querySelector('[data-sempods-startup]:not(script)');
    if (!layer) return;
    observer.disconnect();
    result.startup = getComputedStyle(layer).backgroundColor;
    result.changed.push(...window.checkSplash.changed());
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  return result;
}

async function sample(browser, { path }, outDir, test, width) {
  const page = await browser.newPage({
    colorScheme: test.system,
    serviceWorkers: 'block',
    viewport: { width, height: 812 },
  });
  page.setDefaultTimeout(5000);
  const release = Promise.withResolvers();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.addInitScript(prepare, test);
    await page.context().route('**/*', async (route) => {
      const request = route.request();
      const { origin, pathname } = new URL(request.url());
      // Aborting a remote @import also fires error on its local parent
      // stylesheet. Keep external CSS offline without failing that link.
      if (origin !== ORIGIN) {
        if (request.resourceType() === 'stylesheet')
          return route.fulfill({ contentType: 'text/css', body: '' });
        return route.abort();
      }
      if (!pathname.startsWith(path)) return route.abort();
      const file = fileFrom(outDir, path, pathname === path ? path + 'index.html' : pathname);
      if (!file) return route.fulfill({ status: 404 });
      if (request.resourceType() === 'script') await release.promise;
      return route.fulfill({ path: file });
    });
    // DOMContentLoaded would wait for the module being held here.
    await page.goto(ORIGIN + path, { waitUntil: 'commit' });
    const ready = await (await page.waitForFunction(stylesReady)).jsonValue();
    if (ready !== true) throw new Error(ready);
    const result = await page.evaluateHandle(observe, SCHEMES);
    release.resolve();
    await page.waitForFunction((sample) => sample.startup, result).catch(() => {
      throw new Error(errors[0] ?? 'AppStartup did not appear after releasing the entry module');
    });
    const values = await result.jsonValue();
    const changed = await page.evaluate(() => window.checkSplash.changed());
    return { ...values, changed: [...new Set([...values.changed, ...changed])], errors };
  } finally {
    release.resolve();
    await page.close();
  }
}

function assess({ system, name, width, backgrounds, splash, startup, changed, errors }, scheme) {
  const expected = backgrounds[scheme];
  const failures = [...errors];
  if (splash !== expected)
    failures.push(`#splash is ${splash}, expected ${expected}. Check the startup script and styles in index.html.`);
  if (startup !== expected) failures.push(`AppStartup is ${startup}, expected ${expected}`);
  for (const key of changed) failures.push(`changed localStorage key ${key}`);
  return { system, name, width, scheme, expected, splash, startup, failures };
}

export function splashReport(samples) {
  // Use the empty run for this viewport and OS. Reading the root in a
  // saved-choice run would confuse the early script's override with a pin.
  const defaults = samples.filter((s) => s.name === 'empty').map((sample) => {
    const declared = sample.rootScheme.split(/\s+/);
    const allowed = SCHEMES.filter((scheme) => declared.includes(scheme));
    return { ...sample, scheme: allowed.length === 1 ? allowed[0] : sample.system };
  });
  const baseline = ({ width, system }) =>
    defaults.find((s) => s.width === width && s.system === system);
  // A language-only app can use the same storage key. Look for an actual
  // switch on either surface, so a missing early script still fails.
  const preferences = samples.some((sample) => {
    const { name, backgrounds } = sample;
    if (!SCHEMES.includes(name)) return false;
    const empty = baseline(sample);
    if (backgrounds[name] === backgrounds[empty.scheme]) return false;
    return ['splash', 'startup'].some((surface) =>
      sample[surface] === backgrounds[name] && sample[surface] !== empty[surface],
    );
  });
  const cases = samples.map((sample) => assess(
    sample,
    preferences && SCHEMES.includes(sample.name) ? sample.name : baseline(sample).scheme,
  ));
  return { preferences, cases, pass: cases.every((c) => !c.failures.length) };
}

export async function inspectSplash(browser, app, outDir) {
  const samples = [];
  for (const width of WIDTHS) {
    for (const test of splashCases(app.id)) {
      const { system, name } = test;
      try {
        const result = await sample(browser, app, outDir, test, width);
        samples.push({ system, name, width, ...result });
      } catch (error) {
        throw new Error(`${width}px, ${system} system, ${name}: ${error.message}`);
      }
    }
  }
  return splashReport(samples);
}

async function main() {
  const options = browserArgs();
  if (!options) return;
  const root = repositoryRoot();
  const selected = selectedApps(root, options.ids);
  const apps = [];
  let browser;
  try {
    for (const app of selected) {
      const { id } = app;
      try {
        const report = await withBuild(join(root, 'apps', id), async (outDir) =>
          inspectSplash((browser ??= await launch()), app, outDir),
        );
        apps.push({ id, ...report });
      } catch (error) {
        if (error.message === MISSING_BROWSER) throw error;
        apps.push({ id, error: error.message, pass: false });
      }
    }
  } finally {
    await browser?.close();
  }
  const pass = apps.every((app) => app.pass);
  if (options.json) console.log(JSON.stringify({ pass, apps }, null, 2));
  else {
    if (!apps.length) console.log('No apps in apps.json yet.');
    for (const { id, preferences, cases, error, pass } of apps) {
      if (error) console.log(`✗ apps/${id}: ${error}`);
      else if (pass) {
        const mode = preferences ? 'saved appearance' : 'theme default';
        console.log(`✓ apps/${id}: splash and AppStartup match in all ${cases.length} cases (${mode})`);
      } else {
        for (const { system, name, width, failures } of cases)
          if (failures.length)
            console.log(`✗ apps/${id} ${width}px, ${system} system, ${name}: ${failures.join('; ')}`);
      }
    }
  }
  if (!pass) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(`check:splash: ${error.message}`);
    process.exitCode = 1;
  });
