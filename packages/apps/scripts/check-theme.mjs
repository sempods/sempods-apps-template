#!/usr/bin/env node
// Checks the contrast of an app's theme in a browser: builds the app, loads
// its stylesheet with the attributes of its <html> and runs the UI kit's role
// check (@sempods/app-ui/theme-check) under a light and a dark colour
// preference. Every action variant is sampled, the inactive ones too. A
// failure names the variant, state, roles, colours and ratio; fix the roles it
// names and run the command again. Screens still need a visual check.
// Usage: pnpm run check:theme [<id>] [--json] [--install-browser]
import { existsSync, readFileSync } from 'node:fs';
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
import { escapeHtml } from './lib/html.mjs';
import { readJson } from './lib/json.mjs';
import { repositoryRoot } from './lib/paths.mjs';
import { UI_KIT } from './lib/sdk.mjs';

// The page's origin: requests to it are answered from local files, nothing
// goes to the network.
const ORIGIN = 'http://theme-check.invalid';

/** The attributes of the page's <html> element, such as data-actions. */
export function htmlAttributes(html) {
  const tag = html.match(/<html\b([^>]*)>/i)?.[1] ?? '';
  return [...tag.matchAll(/([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g)]
    .map(([, name, a, b, c]) => [name.toLowerCase(), a ?? b ?? c ?? ''])
    .filter(([name]) => name !== 'lang');
}

/** The stylesheets a built page links, as paths below the build folder. */
export function linkedStylesheets(html, basePath) {
  return [...html.matchAll(/<link\b[^>]*>/gi)]
    .map(([tag]) => tag)
    .filter((tag) => /\brel\s*=\s*["']?stylesheet\b/i.test(tag))
    .map((tag) => tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1])
    .filter((href) => href?.startsWith(basePath))
    .map((href) => href.slice(basePath.length));
}

/** The check page: the app's stylesheets, its <html> attributes, the check. */
export function checkPage(attributes, stylesheets) {
  const attrs = attributes
    .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
    .join('');
  const links = stylesheets
    .map((file) => `<link rel="stylesheet" href="/app/${file}">`)
    .join('');
  return `<!doctype html><html${attrs}><head><meta charset="utf-8">${links}<script type="module">import * as check from '/theme-check/index.js'; window.themeCheck = check;</script></head><body></body></html>`;
}

/** The UI kit an app has installed, or undefined. */
function installedKit(root, appDir) {
  return [appDir, root]
    .map((base) => join(base, 'node_modules', ...UI_KIT.split('/')))
    .find((dir) => existsSync(join(dir, 'dist', 'theme-check', 'index.js')));
}

const TYPES = { '.css': 'text/css', '.js': 'text/javascript' };

/**
 * The reports of one built app under each colour preference: `{ scheme:
 * report }`, with `error` for a scheme whose check threw; null when the
 * app's stylesheets, as the browser loaded them, do not activate the UI
 * kit's stylesheet, whose action variants the check measures: the app is on
 * its own design system.
 * Throws when a stylesheet the page links does not load.
 */
export async function inspectBuild(browser, { outDir, kitDir, basePath }) {
  const html = readFileSync(join(outDir, 'index.html'), 'utf8');
  const stylesheets = linkedStylesheets(html, basePath);
  if (stylesheets.length === 0)
    throw new Error('the built page links no stylesheet');
  const page = await browser.newPage();
  const unloaded = [];
  const checkDir = join(kitDir, 'dist', 'theme-check');
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: checkPage(htmlAttributes(html), stylesheets),
      });
    const file = pathname.startsWith('/app/')
      ? fileFrom(outDir, '/app/', pathname)
      : pathname.startsWith('/theme-check/')
        ? fileFrom(checkDir, '/theme-check/', pathname)
        : undefined;
    if (!file) {
      if (route.request().resourceType() === 'stylesheet')
        unloaded.push(pathname.replace(/^\/app\//, basePath));
      return route.fulfill({ status: 404, body: '' });
    }
    return route.fulfill({
      contentType: TYPES[file.slice(file.lastIndexOf('.'))] ?? 'text/plain',
      body: readFileSync(file),
    });
  });
  // Fonts, images and anything else outside the page stay unloaded.
  await page.route(
    (url) => url.origin !== ORIGIN,
    (route) => route.abort(),
  );
  try {
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => 'themeCheck' in window);
    if (unloaded.length > 0)
      throw new Error(
        `the built page links a stylesheet that does not load: ${unloaded.join(', ')}`,
      );
    // The kit's stylesheet marks itself active on the root with
    // --sempods-app-ui-loaded: 1 (@sempods/app-ui/styles.css), through any
    // import path, layer or origin. Only with it does the page carry the
    // action variants this check measures. An app on its own design system
    // may map an SDK token to an action colour of its own, but has no marker.
    const kit = await page.evaluate(
      () =>
        getComputedStyle(document.documentElement)
          .getPropertyValue('--sempods-app-ui-loaded')
          .trim() === '1',
    );
    if (!kit) return null;
    const reports = {};
    for (const scheme of SCHEMES) {
      await page.emulateMedia({ colorScheme: scheme });
      reports[scheme] = await page.evaluate((only) => {
        try {
          return window.themeCheck.checkTheme(only);
        } catch (error) {
          return { error: String(error?.message ?? error) };
        }
      }, scheme);
    }
    return reports;
  } finally {
    await page.close();
  }
}

// The action variants the check samples: data-actions × data-secondary.
const VARIANT_COUNT = 6;

/**
 * Failures of the same pair with the same colours, once each, with the
 * variants they occur in; the page's own variant is marked.
 */
export function failureGroups(failures) {
  const groups = new Map();
  for (const f of failures) {
    const key = [
      f.state,
      f.pair,
      f.backdrop,
      f.foreground.colour,
      f.surface.colour,
    ].join('|');
    if (!groups.has(key)) groups.set(key, { failure: f, variants: [] });
    groups
      .get(key)
      .variants.push(
        `${f.variant.actions}/${f.variant.secondary}${f.active ? ' (the page)' : ''}`,
      );
  }
  return [...groups.values()].map(({ failure, variants }) => ({
    failure,
    variants:
      variants.length === VARIANT_COUNT
        ? 'every variant'
        : variants.join(', '),
  }));
}

/** The variants a scheme skipped and why, for the end of its line. */
function skippedNote(skips) {
  if (skips.length === 0) return '';
  const variants = skips.map((s) => `${s.variant.actions}/${s.variant.secondary}`);
  const reasons = [...new Set(skips.map((s) => s.reason))];
  return `; not sampled in ${[...new Set(variants)].join(', ')} (${reasons.join('; ')})`;
}

/**
 * Lines for the console and whether everything passed. A scheme the theme
 * excludes (a forced colour scheme) is reported as not sampled, not as
 * passing or failing: the kit's report has no samples and so no pass for it.
 * Each app needs at least one scheme with samples; variants a sampled scheme
 * skipped are named on its line.
 */
export function summarize(results) {
  const lines = [];
  let ok = true;
  for (const { id, error, reports } of results) {
    if (error) {
      ok = false;
      lines.push(`✗ apps/${id}: ${error}`);
      continue;
    }
    let sampled = false;
    for (const scheme of SCHEMES) {
      const report = reports[scheme];
      const label = `apps/${id} ${scheme}`;
      if (report.error) {
        ok = false;
        lines.push(`✗ ${label}: the check failed: ${report.error}`);
        continue;
      }
      const failures = report.failures.filter((f) => f.scheme === scheme);
      const skips = report.skipped.filter((skip) => skip.scheme === scheme);
      // The kit passes a scheme only with samples and no failure; without
      // either, nothing was measured.
      if (!report.pass && failures.length === 0) {
        lines.push(
          `– ${label}: not sampled (${skips[0]?.reason ?? 'no sample was taken'})`,
        );
        continue;
      }
      sampled = true;
      if (report.pass)
        lines.push(
          `✓ ${label}: every role pair passes in every sampled variant (the page uses ${report.active.actions}/${report.active.secondary})${skippedNote(skips)}`,
        );
      else {
        ok = false;
        const groups = failureGroups(failures);
        lines.push(
          `✗ ${label}: ${groups.length} pair(s) below the minimum${skippedNote(skips)}`,
        );
        for (const { failure: f, variants } of groups)
          lines.push(
            `    ${f.pair} on ${f.backdrop} (${f.state}): ${f.foreground.colour} on ${f.surface.colour}, ${f.ratio.toFixed(2)}:1, needs ${f.required}:1, in ${variants}. Adjust ${f.adjust.join(', ')}.`,
          );
      }
    }
    if (!sampled && SCHEMES.every((scheme) => !reports[scheme].error)) {
      ok = false;
      lines.push(`✗ apps/${id}: no colour scheme was sampled, so nothing was checked`);
    }
  }
  return { ok, lines };
}

/** Checks the given apps; the build and the inspection are replaceable for tests. */
export async function checkThemes(
  root,
  ids,
  { build, inspect, browser: start = launch } = {},
) {
  const selected = selectedApps(root, ids);
  const results = [];
  const skipped = [];
  let browser;
  try {
    for (const app of selected) {
      const appDir = join(root, 'apps', app.id);
      const { dependencies = {} } = readJson(join(appDir, 'package.json'));
      if (!dependencies[UI_KIT]) {
        skipped.push(
          `apps/${app.id} does not use ${UI_KIT}; its theme is not checked`,
        );
        if (ids.length) results.push({ id: app.id, error: skipped.at(-1) });
        continue;
      }
      const kitDir = installedKit(root, appDir);
      if (!kitDir) {
        results.push({
          id: app.id,
          error: `${UI_KIT} with its theme check is not installed; run pnpm install`,
        });
        continue;
      }
      try {
        const reports = await withBuild(appDir, async (outDir) => {
          const target = { outDir, kitDir, basePath: app.path };
          return inspect
            ? inspect(target)
            : inspectBuild((browser ??= await start()), target);
        }, build);
        // A build without the kit's action roles is on its own design
        // system, however its source imports its styles.
        if (reports === null)
          skipped.push(
            `apps/${app.id} builds without the stylesheet of ${UI_KIT}, so it is built on its own design system; check its contrast with that design system's means and on the screens`,
          );
        else results.push({ id: app.id, reports });
      } catch (error) {
        if (error.message === MISSING_BROWSER) throw error;
        results.push({ id: app.id, error: error.message });
      }
    }
  } finally {
    await browser?.close();
  }
  return { results, skipped };
}

async function main() {
  const options = browserArgs();
  if (!options) return;
  const root = repositoryRoot();
  const { results, skipped } = await checkThemes(root, options.ids);
  const { ok, lines } = summarize(results);
  if (options.json)
    console.log(
      JSON.stringify(
        {
          pass: ok,
          apps: results.map(({ id, error, reports }) => ({
            id,
            ...(error ? { error } : {}),
            ...(reports ? { schemes: reports } : {}),
          })),
          skipped,
        },
        null,
        2,
      ),
    );
  else {
    for (const line of skipped) console.log(`– ${line}`);
    for (const line of lines) console.log(line);
    if (results.length === 0) console.log("No app uses the UI kit's styles yet.");
    console.log(
      ok
        ? '\ncheck:theme passed. Check the screens visually as well.'
        : '\ncheck:theme failed: fix what is named above (a role, the colour scheme or the build), then run it again.',
    );
  }
  if (!ok) process.exitCode = 1;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main().catch((error) => {
    console.error(`check:theme: ${error.message}`);
    process.exitCode = 1;
  });
