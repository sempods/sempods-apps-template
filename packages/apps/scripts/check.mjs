#!/usr/bin/env node
// Checks the owner's apps: manifest, generated configuration, the shared SDK
// version and its shipped app-author reference, declared dependencies, and
// lint, typecheck, build and tests of every app. The tooling's own checks
// run in its source repository (check-tooling.mjs).
// Usage: pnpm run check [--standalone <id|all>]
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
} from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import semver from 'semver';
import { readApps } from './lib/apps.mjs';
import { describedApp, readDescription, screenshotProblems } from './lib/describe.mjs';
import { textCompleteness, uiLanguages } from './lib/texts.mjs';
import { staleGenerated } from './lib/generate.mjs';
import { iconProblems, OWNER_ICON } from './lib/icon.mjs';
import {
  MONOGRAM_ROLES,
  PAGE_ROLES,
  repositoryThemeProblems,
  themeProblems,
} from './lib/themes.mjs';
import { builtPageProblems, pageProblems } from './lib/page.mjs';
import { appShell, MODULES, wasmWarning } from './lib/script-policy.mjs';
import { migrationState } from './migrate.mjs';
import { PACKAGE } from './lib/shared.mjs';
import { readJson, writeJson } from './lib/json.mjs';
import { repositoryRoot, TOOLING } from './lib/paths.mjs';
import { INSTALL, pnpm, scriptArgs } from './lib/pnpm.mjs';
import {
  appSdk,
  EXACT_VERSION,
  REFERENCE,
  SDK,
  UI_KIT,
} from './lib/sdk.mjs';

const SOURCE_EXT = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const BUILTIN = new Set(builtinModules);

// Build output, installed packages and static files are not app source.
const SKIP_DIRS = new Set(['node_modules', 'dist', 'dev-dist', 'public']);

function sourceFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return SKIP_DIRS.has(name) || name.startsWith('.')
        ? []
        : sourceFiles(path);
    return SOURCE_EXT.test(name) ? [path] : [];
  });
}

let typescript;
function scanner() {
  // TypeScript's own import scanner: it skips comments and strings and finds
  // static and dynamic imports, re-exports and require() calls. Keep the root
  // dependency on TypeScript 6: TypeScript 7 does not ship this compiler API.
  // Apps can use the native compiler independently of this scanner.
  typescript ??= createRequire(import.meta.url)('typescript');
  return typescript;
}

/** Package names imported by a source file (bare specifiers only). */
export function importedPackages(source) {
  const names = new Set();
  const { importedFiles } = scanner().preProcessFile(source, true, true);
  for (const { fileName: spec } of importedFiles) {
    if (/^(\.|\/|node:|virtual:|[a-z]+:\/\/)/.test(spec)) continue;
    const parts = spec.split('/');
    const name = spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
    if (!BUILTIN.has(name)) names.add(name);
  }
  return names;
}

/**
 * Problems found without running any tool: manifest, generation, versions,
 * imports and an outstanding starter migration. `tooling` is the installed
 * @sempods/apps.
 */
export function staticProblems(root, { tooling = TOOLING } = {}) {
  const problems = [];
  let manifest;
  try {
    manifest = readApps(root);
  } catch (error) {
    return [error.message];
  }
  const appsDir = join(root, 'apps');
  // Every directory counts, with or without package.json: an unlisted one
  // would also block new-app for that ID.
  const dirs = existsSync(appsDir)
    ? readdirSync(appsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
    : [];
  for (const dir of dirs)
    if (!manifest.apps.some((app) => app.id === dir))
      problems.push(
        `apps/${dir} is not listed in apps.json; add it there or remove the directory`,
      );
  // A new app copies a repository theme and draws its icon from it, so each
  // one is held to the full theme contract before an app starts from it.
  problems.push(...repositoryThemeProblems(root));

  const rootManifest = readJson(join(root, 'package.json'));
  const toolingManifest = readJson(join(tooling, 'package.json'));

  const versions = new Map();
  const expect = (where, pkg, version) => {
    if (!EXACT_VERSION.test(version ?? ''))
      problems.push(
        `${where}: ${pkg} must be an exact version, found ${JSON.stringify(version)}`,
      );
    versions.set(`${where} ${pkg}`, version);
  };
  // The root installs the SDK and the UI kit too, so their shipped references
  // are there before any app; new-app gives a new app the root's version.
  for (const pkg of SDK)
    if (pkg === UI_KIT && rootManifest.devDependencies?.[pkg] === undefined)
      problems.push(
        `root: package.json declares no ${pkg}; run pnpm run sdk-update <version>, which adds it at the SDK's version`,
      );
    else expect('root', pkg, rootManifest.devDependencies?.[pkg]);

  for (const entry of manifest.apps) {
    const dir = join(appsDir, entry.id);
    if (!existsSync(join(dir, 'package.json'))) {
      problems.push(`apps/${entry.id} is listed in apps.json but missing`);
      continue;
    }
    problems.push(...textCompleteness(root, entry));
    let app;
    try {
      app = describedApp(root, entry);
    } catch {
      // textCompleteness reported why app.json cannot be read.
    }
    if (app) problems.push(...screenshotProblems(root, app.id, app.about));
    // The generated files take their colours from the theme, so an unreadable
    // role is reported instead of comparing them.
    const theme = themeProblems(dir);
    problems.push(...theme.map((problem) => `${problem}; then run pnpm run regenerate`));
    // Without an icon.svg of its own, pnpm run icon draws the monogram.
    if (!existsSync(join(dir, OWNER_ICON)))
      problems.push(
        ...themeProblems(
          dir,
          MONOGRAM_ROLES.filter((role) => !PAGE_ROLES.includes(role)),
        ).map(
          (problem) =>
            `${problem}; pnpm run icon ${entry.id} draws the app's monogram from it, as the app has no ${OWNER_ICON} of its own`,
        ),
      );
    if (app && theme.length === 0) {
      try {
        for (const file of staleGenerated(dir, app, manifest.site))
          problems.push(
            `apps/${app.id}/${file} does not match apps.json, apps/${app.id}/app.json or the app's theme; run pnpm run regenerate instead of editing it`,
          );
      } catch (error) {
        problems.push(`apps/${app.id}: ${error.message}`);
      }
    }
    problems.push(...iconProblems(dir, entry));
    problems.push(...pageProblems(dir, entry.id));
    const pkg = readJson(join(dir, 'package.json'));
    // The UI kit is optional: an app built before it keeps its own kit.
    for (const sdk of appSdk(pkg.dependencies))
      expect(`apps/${entry.id}`, sdk, pkg.dependencies?.[sdk]);
    // The generated configuration calls the installed tooling's exports.
    const pinned =
      pkg.devDependencies?.[PACKAGE] ?? pkg.dependencies?.[PACKAGE];
    if (pinned !== toolingManifest.version)
      problems.push(
        `apps/${entry.id}/package.json: ${PACKAGE} must be ${toolingManifest.version}, the installed tooling's version, found ${JSON.stringify(pinned ?? null)}; run pnpm run migrate`,
      );
    const declared = new Set([
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
    ]);
    for (const file of sourceFiles(dir))
      for (const name of importedPackages(readFileSync(file, 'utf8')))
        if (!declared.has(name))
          problems.push(
            `${file.slice(root.length + 1)} imports ${name}, which apps/${entry.id}/package.json does not declare`,
          );
  }

  const found = new Set(versions.values());
  for (const sdk of SDK) {
    const installed = join(root, 'node_modules', sdk, 'package.json');
    if (existsSync(installed)) found.add(readJson(installed).version);
  }
  if (found.size > 1)
    problems.push(
      `SDK versions differ (${[...found].join(', ')}): the root, all apps and the installed packages must use one version`,
    );
  // The tooling generates code against the SDK, so it names the releases it
  // supports.
  for (const sdk of SDK) {
    const range = toolingManifest.peerDependencies?.[sdk];
    const version = rootManifest.devDependencies?.[sdk];
    if (
      range &&
      EXACT_VERSION.test(version ?? '') &&
      !semver.satisfies(version, range, { includePrerelease: true })
    )
      problems.push(
        `${sdk} ${version} is outside the range ${toolingManifest.name} ${toolingManifest.version} supports (${range}); move the SDK with pnpm run sdk-update <version> in that range, or update ${toolingManifest.name}`,
      );
  }
  // The app-author reference ships inside the installed SDK.
  if (
    existsSync(join(root, 'node_modules', '@sempods', 'app-sdk')) &&
    !existsSync(join(root, ...REFERENCE.split('/')))
  )
    problems.push(
      `${REFERENCE} is missing: the installed @sempods/app-sdk ships no app-author reference`,
    );
  const migration = migrationState(root, tooling);
  if (migration) problems.push(migration);
  return problems;
}

const run = (args, cwd) => pnpm(args, { cwd }).status === 0;

/** The languages the data contract names its data in, and the owner's. */
function contractLanguages(root, app) {
  try {
    return { languages: uiLanguages(app), language: readDescription(root, app.id).lang };
  } catch {
    // staticProblems already reports missing or invalid app descriptions.
    return { languages: uiLanguages(app) };
  }
}

/**
 * Patch files the workspace's patchedDependencies name, as paths relative to
 * the repository root. pnpm resolves them, so a patch in any directory
 * counts, not only in pnpm's default patches/.
 */
export function workspacePatches(root) {
  const args = ['config', 'get', 'patchedDependencies', '--json'];
  const result = pnpm(args, { cwd: root, stdio: 'pipe', encoding: 'utf8' });
  if (result.status !== 0)
    throw new Error(`pnpm ${args.join(' ')} failed: ${result.stderr.trim()}`);
  // pnpm prints nothing when the workspace patches no dependency.
  const patched = result.stdout.trim() ? JSON.parse(result.stdout) : {};
  // pnpm prints absolute paths below the real path of the workspace.
  const real = realpathSync(root);
  return Object.entries(patched).map(([dependency, path]) => ({
    dependency,
    path: relative(real, resolve(real, path)),
  }));
}

const outsideRoot = (path) =>
  path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path);

const slashed = (path) => path.replaceAll('\\', '/');

/** The `.oxlintrc.json` files of an app, nested ones included. */
function oxlintConfigs(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')
        ? []
        : oxlintConfigs(path);
    return entry.name === '.oxlintrc.json' ? [path] : [];
  });
}

/**
 * Files that an app's oxlint configs `extend`, directly or through another
 * extended file, as paths relative to the repository root, each with the
 * config that names it. oxlint resolves an entry relative to the config that
 * names it. An entry that is not written as a path and names no file is a
 * package, and a file below node_modules is installed: neither is carried.
 */
export function lintExtends(root, id) {
  const files = new Map();
  const seen = new Set();
  const visit = (config) => {
    if (seen.has(config)) return;
    seen.add(config);
    // The config's own lint run reports a file that cannot be parsed.
    const text = readFileSync(config, 'utf8');
    const { config: parsed } = scanner().parseConfigFileTextToJson(
      config,
      text,
    );
    const entries = Array.isArray(parsed?.extends) ? parsed.extends : [];
    for (const entry of entries) {
      if (typeof entry !== 'string') continue;
      const target = resolve(dirname(config), entry);
      const written = /^\.{1,2}([\\/]|$)/.test(entry) || isAbsolute(entry);
      if (!written && !existsSync(target)) continue;
      const path = relative(root, target);
      if (/(^|[\\/])node_modules[\\/]/.test(path)) continue;
      if (!files.has(path))
        files.set(path, {
          path,
          where: `${slashed(relative(root, config))} extends ${entry}`,
        });
      if (!outsideRoot(path) && existsSync(target)) visit(target);
    }
  };
  for (const config of oxlintConfigs(join(root, 'apps', id))) visit(config);
  return [...files.values()];
}

/**
 * Copies files, given relative to the repository root, to the same paths
 * below `base`. Returns a problem for each file that is missing or lies
 * outside the repository; `where` says who names it, `move` how to bring it
 * into the repository and `restore` how to repair a missing one.
 */
function carry(root, base, files) {
  const problems = [];
  for (const { path, where, move, restore } of files) {
    if (outsideRoot(path))
      problems.push(`${where}, which lies outside the repository; ${move}`);
    else if (!existsSync(join(root, path)))
      problems.push(`${where}, which does not exist; ${restore}`);
    else {
      mkdirSync(dirname(join(base, path)), { recursive: true });
      cpSync(join(root, path), join(base, path));
    }
  }
  return problems;
}

/**
 * Copies an app with the workspace settings, the patch files they name and
 * the lint configs the app extends into `work`, without node_modules and
 * build output. The app keeps its place below the repository root,
 * `apps/<id>`, so a path that leaves it reaches the carried file. Returns
 * the app's directory in the copy and the problems that keep the copy from
 * installing or linting.
 */
export function standaloneCopy(root, id, work, packageManager) {
  const dir = join(work, 'apps', id);
  cpSync(join(root, 'apps', id), dir, {
    recursive: true,
    filter: (src) =>
      !/[\\/](node_modules|dist)([\\/]|$)/.test(src.slice(root.length)),
  });
  // The workspace settings (no install scripts, Node version, overrides,
  // patches) apply here too; its package pattern matches nothing in the copy.
  cpSync(join(root, 'pnpm-workspace.yaml'), join(dir, 'pnpm-workspace.yaml'));
  // A patch keeps its path relative to pnpm-workspace.yaml, so the copied
  // settings name it as they do in the workspace.
  const problems = [];
  let patches = [];
  try {
    patches = workspacePatches(root);
  } catch (error) {
    problems.push(error.message);
  }
  problems.push(
    ...carry(
      root,
      dir,
      patches.map(({ dependency, path }) => ({
        path,
        where: `pnpm-workspace.yaml: patchedDependencies names ${slashed(path)} for ${dependency}`,
        move: 'move the patch into it, for example to patches/',
        restore: `restore it, or remove the entry with pnpm patch-remove ${dependency}`,
      })),
    ),
  );
  // A rule for all apps lives in a file each app's lint config extends.
  problems.push(
    ...carry(
      root,
      work,
      lintExtends(root, id).map((file) => ({
        ...file,
        move: 'move it into the repository, for example to its root',
        restore: 'restore it, or remove the entry from extends',
      })),
    ),
  );
  // The copy installs with the root's pinned pnpm, not whichever pnpm or
  // Corepack default would serve a manifest without packageManager.
  const manifest = readJson(join(dir, 'package.json'));
  manifest.packageManager = packageManager;
  writeJson(join(dir, 'package.json'), manifest);
  return { dir, problems };
}

function standalone(root, id, packageManager) {
  const work = mkdtempSync(join(tmpdir(), `sempods-${id}-`));
  try {
    const { dir, problems } = standaloneCopy(root, id, work, packageManager);
    for (const problem of problems) console.error(`✗ ${problem}`);
    // Installs, lints, builds and tests without the workspace, so a package that
    // only another app or the root tooling provides fails here.
    return (
      problems.length === 0 &&
      run(INSTALL, dir) &&
      run(['run', 'lint'], dir) &&
      run(['run', 'build'], dir) &&
      run(['run', 'test'], dir)
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function main() {
  const { values } = parseArgs({
    args: scriptArgs(),
    options: { standalone: { type: 'string' } },
  });
  const root = repositoryRoot();
  const failures = staticProblems(root);
  for (const problem of failures) console.error(`✗ ${problem}`);

  const step = (label, ok) => {
    console.log(`${ok ? '✓' : '✗'} ${label}`);
    if (!ok) failures.push(label);
  };
  for (const app of readAppsSafe(root)) {
    const dir = join(root, 'apps', app.id);
    try {
      const { checkContract } = await import('./check-content.mjs');
      await checkContract(dir, contractLanguages(root, app));
      step(`apps/${app.id}: data contract and examples`, true);
    } catch (error) {
      console.error(error.message);
      step(`apps/${app.id}: data contract`, false);
    }
    step(`apps/${app.id}: lint`, run(['run', 'lint'], dir));
    const built = run(['run', 'build', '--manifest', MODULES], dir);
    step(`apps/${app.id}: typecheck and build`, built);
    if (built) {
      const out = join(dir, 'dist');
      const problems = builtPageProblems(out, app);
      try {
        // Validate the same scripts as build-site, leaving the local HTML
        // and Workbox revision intact. No published origin is required.
        appShell(app, dir, out, readFileSync(join(out, 'index.html'), 'utf8'));
      } catch (error) {
        problems.push(error.message);
      }
      for (const problem of problems) {
        console.error(`✗ ${problem}`);
        failures.push(problem);
      }
      const warning = wasmWarning(app, out);
      if (warning) console.warn(`check: ${warning}`);
    }
    step(`apps/${app.id}: tests`, run(['run', 'test'], dir));
  }
  // Outside the workspace, an app finds only what its own package.json
  // declares, including CLIs its scripts call.
  const apps = readAppsSafe(root).map((app) => app.id);
  const isolated =
    values.standalone === 'all'
      ? apps
      : values.standalone
        ? [values.standalone]
        : [];
  const { packageManager } = readJson(join(root, 'package.json'));
  for (const id of isolated)
    step(
      `apps/${id}: standalone install, lint, build and tests`,
      apps.includes(id) && standalone(root, id, packageManager),
    );

  if (failures.length > 0) {
    console.error(`\ncheck failed: ${failures.length} problem(s).`);
    process.exit(1);
  }
  console.log('\ncheck passed.');
}

function readAppsSafe(root) {
  try {
    return readApps(root).apps;
  } catch {
    return [];
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await main();
