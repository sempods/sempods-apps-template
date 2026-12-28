// Shared by the optional browser checks. The owner app needs no Playwright
// dependency, browser download during install or running development server.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { readApps } from './apps.mjs';
import { isFile } from './files.mjs';
import { pnpm, scriptArgs } from './pnpm.mjs';

export const SCHEMES = ['light', 'dark'];

export function browserArgs() {
  const { values, positionals } = parseArgs({
    args: scriptArgs(),
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      'install-browser': { type: 'boolean' },
    },
  });
  if (values['install-browser']) {
    if (!installBrowser()) throw new Error('the browser could not be installed');
    if (positionals.length === 0 && !values.json) return;
  }
  return { ids: positionals, json: values.json };
}

export function selectedApps(root, ids) {
  const { apps } = readApps(root);
  const unknown = ids.filter((id) => !apps.some((app) => app.id === id));
  if (unknown.length > 0)
    throw new Error(`${unknown.join(', ')} is not listed in apps.json`);
  return ids.length
    ? apps.filter((app) => ids.includes(app.id))
    : apps;
}

// Keep temporary builds under the app, outside the owner's dist.
export async function withBuild(appDir, inspect, build = buildApp) {
  if (!isFile(join(appDir, 'package.json'))) throw new Error('the app has no package.json');
  const cache = join(appDir, 'node_modules', '.cache');
  mkdirSync(cache, { recursive: true });
  const outDir = mkdtempSync(join(cache, 'sempods-check-'));
  try {
    build(appDir, outDir);
    return await inspect(outDir);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

/** Builds the app into `outDir`, or throws. */
function buildApp(appDir, outDir) {
  // The output path is relative to the app, so no user directory name passes
  // through the Windows shell (lib/pnpm.mjs).
  const result = pnpm(
    [
      ...['exec', 'vite', 'build', '--outDir', relative(appDir, outDir)],
      ...['--emptyOutDir', '--logLevel', 'error'],
    ],
    { cwd: appDir, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' },
  );
  if (result.status !== 0)
    throw new Error(
      `the build failed:\n${`${result.stdout}${result.stderr}`.trim()}`,
    );
}

export const MISSING_BROWSER =
  'the browser for the check is missing: run this command with --install-browser once, then again without it';

/** Starts Chromium through the tooling's Playwright. */
export async function launch() {
  const { chromium } = await import('playwright');
  try {
    return await chromium.launch();
  } catch (error) {
    if (/Executable doesn't exist|playwright install/i.test(error.message))
      throw new Error(MISSING_BROWSER);
    throw error;
  }
}

/** Installs the Chromium of the tooling's Playwright into its user cache. */
function installBrowser() {
  const cli = join(
    dirname(createRequire(import.meta.url).resolve('playwright/package.json')),
    'cli.js',
  );
  return (
    spawnSync(process.execPath, [cli, 'install', 'chromium'], {
      stdio: 'inherit',
    }).status === 0
  );
}

/** Serves `root` for requests below `prefix`, and nothing outside it. */
export function fileFrom(root, prefix, path) {
  if (!path.startsWith(prefix)) return undefined;
  let name;
  try {
    name = decodeURIComponent(path.slice(prefix.length));
  } catch {
    return undefined;
  }
  // A null byte names no file; the file system would refuse it.
  if (name.includes('\0')) return undefined;
  const file = resolve(root, name);
  return file.startsWith(root + sep) && isFile(file) ? file : undefined;
}
