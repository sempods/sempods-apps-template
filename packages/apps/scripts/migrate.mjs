#!/usr/bin/env node
// Applies the starter of the installed @sempods/apps to this repository, from
// the starter it last applied (.sempods-baseline.json). The script applies
// only what is unambiguous: a file only the starter changed, a new or dropped
// file nobody changed here, seed files, the starter entries of the root
// manifest. Everything that needs judgment is a manual case: the file stays
// as it is, and MIGRATION_DIR holds the list, the starter's versions and a
// merge suggestion for the assistant (update skill). With manual cases open,
// `pnpm run migrate --done` confirms that each was decided and completes:
// regenerate the apps' configuration, install, advance the baseline.
// Usage: pnpm run migrate [--done]
import { randomBytes } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { appsFile, readApps } from './lib/apps.mjs';
import {
  adoptDescriptions,
  describedApp,
  DESCRIPTION_FILE,
} from './lib/describe.mjs';
import {
  isDirectory,
  isFile,
  isSymlink,
  readText,
  removeFile,
  replaceFile,
} from './lib/files.mjs';
import {
  adoptBrowserTheme,
  adoptToolingPin,
  BROWSER_THEME,
} from './lib/exports.mjs';
import { GENERATED_FILES } from './lib/generate.mjs';
import {
  MASKABLE_ICON,
  TOUCH_ICON,
  monogramLetter,
  monogramPng,
  monogramSvg,
  OWNER_ICON,
} from './lib/icon.mjs';
import { copiedKit, kitNote } from './lib/kit.mjs';
import {
  adoptPageHead,
  adoptPageSplash,
  adoptPageTitle,
  PAGE,
  VITE_CONFIG,
} from './lib/page.mjs';
import { formatJson, ifPresent, readJson, replaceJson } from './lib/json.mjs';
import { mergeManifest, mergeText, withSection } from './lib/merge.mjs';
import { repositoryRoot, TOOLING } from './lib/paths.mjs';
import { INSTALL, pnpm, scriptArgs } from './lib/pnpm.mjs';
import { compareVersions, EXACT_VERSION, PENDING_UPDATE } from './lib/sdk.mjs';
import {
  baselineSnapshot,
  BASELINE_FILE,
  declaredVersion,
  downloadPackage,
  installedVersion,
  PACKAGE,
  readBaseline,
  starterAt,
  writeBaseline,
} from './lib/shared.mjs';
import { appTheme, iconColours, themeCss } from './lib/themes.mjs';
import { generationProblemMessage, regenerateApps } from './regenerate.mjs';

export const MIGRATION_DIR = '.sempods-migration';
export const MIGRATION_FILE = `${MIGRATION_DIR}/migration.json`;
const label = (migration) => `sempods-migration:${migration.id}`;

/**
 * The migration recorded in MIGRATION_DIR while it is open: from the current
 * baseline. A record whose target the baseline already is was completed.
 */
export function openMigration(root, baseline) {
  const migration = ifPresent(() => readJson(join(root, MIGRATION_FILE)));
  return migration && migration.from.revision === baseline.revision
    ? migration
    : undefined;
}

/** Stops before anything changes while an SDK update is unfinished. */
export function refuseUnfinishedSdkUpdate(root) {
  if (existsSync(join(root, PENDING_UPDATE)))
    throw new Error(
      `an SDK update is unfinished (${PENDING_UPDATE}); complete it with pnpm run sdk-update first. Nothing was changed.`,
    );
}

// A broken apps.json names no apps here; regenerating reports it later. A
// schema 1 apps.json, which this migration converts, still names its apps.
function appsOf(root) {
  try {
    return readApps(root).apps;
  } catch {
    let apps;
    try {
      apps = ifPresent(() => readJson(appsFile(root)))?.apps;
    } catch {
      apps = undefined;
    }
    return Array.isArray(apps)
      ? apps.filter((app) => typeof app?.id === 'string')
      : [];
  }
}

/**
 * Symbolic links where an update writes: the command's own files, the apps'
 * generated configuration, page and Vite configuration and the given starter
 * paths, each with its ancestors, and anything inside the migration folder.
 */
export function linkedPaths(root, files = []) {
  const found = new Set();
  const apps = appsOf(root);
  for (const path of [
    'package.json',
    'pnpm-lock.yaml',
    'node_modules',
    BASELINE_FILE,
    MIGRATION_DIR,
    ...apps.flatMap(({ id }) =>
      [
        ...GENERATED_FILES,
        'package.json',
        BROWSER_THEME,
        PAGE,
        VITE_CONFIG,
        DESCRIPTION_FILE,
        `public/${MASKABLE_ICON}`,
      ].map((file) => `apps/${id}/${file}`),
    ),
    ...files,
  ]) {
    const parts = path.split('/');
    for (let i = 1; i <= parts.length; i += 1) {
      const prefix = parts.slice(0, i).join('/');
      if (isSymlink(join(root, prefix))) {
        found.add(prefix);
        break;
      }
    }
  }
  if (isDirectory(join(root, MIGRATION_DIR)) && !found.has(MIGRATION_DIR))
    for (const entry of readdirSync(join(root, MIGRATION_DIR), {
      recursive: true,
      withFileTypes: true,
    }))
      if (entry.isSymbolicLink())
        found.add(relative(root, join(entry.parentPath, entry.name)));
  return [...found].sort();
}

/** Stops before anything changes where an update would write through a link. */
export function refuseLinks(root, files) {
  const links = linkedPaths(root, files);
  if (links.length > 0)
    throw new Error(
      `the update writes where symbolic links are: ${links.join(', ')}. Replace each with the file or directory it points to, then run the command again. Nothing was changed.`,
    );
}

/**
 * Stops a tooling update or migration that would be unsafe, before anything
 * changes: during an unfinished SDK update, with a linked file the update
 * writes, toward a version older than the
 * repository's, or toward another version than an open migration's.
 */
export function refuseUnsafe(root, version) {
  refuseUnfinishedSdkUpdate(root);
  refuseLinks(root);
  const baseline = readBaseline(root);
  for (const current of [
    baseline?.version,
    declaredVersion(root),
    installedVersion(root),
  ])
    if (
      EXACT_VERSION.test(current ?? '') &&
      compareVersions(version, current) < 0
    )
      throw new Error(
        `${PACKAGE} ${version} is older than this repository's ${current}; updates do not go back. Nothing was changed.`,
      );
  const open = baseline && openMigration(root, baseline);
  if (open && open.to.version !== version)
    throw new Error(
      `an open migration to ${PACKAGE} ${open.to.version} is recorded in ${MIGRATION_FILE}. Finish it with that version installed (pnpm run migrate, or --done once its manual cases are decided), then update. Nothing was changed.`,
    );
}

/** What `check` reports about the repository's starter state. */
export function migrationState(root, installed = TOOLING) {
  const baseline = readBaseline(root);
  if (!baseline || !existsSync(join(installed, 'shared', 'snapshot.json')))
    return undefined;
  const migration = openMigration(root, baseline);
  if (migration)
    return migration.manual.length > 0
      ? `the migration to ${PACKAGE} ${migration.to.version} is open: decide the manual cases in ${MIGRATION_FILE} (${migration.manual.map(({ file }) => file).join(', ')}), then run pnpm run migrate --done`
      : `the migration to ${PACKAGE} ${migration.to.version} is unfinished: run pnpm run migrate`;
  const { revision } = readJson(join(installed, 'shared', 'snapshot.json'));
  if (revision !== baseline.revision)
    return `the shared files are from ${PACKAGE} ${baseline.version}, but the installed ${readJson(join(installed, 'package.json')).version} ships another starter: run pnpm run migrate`;
  return undefined;
}

/**
 * What the starter change means for each file: automatic writes (content, or
 * null to remove) and manual cases with their reason and texts. Reads only;
 * files of an open migration's manual cases (`skip`) are left to it.
 */
function plan(root, { base, snapshot, policy, seeds, skip }) {
  const auto = [];
  const manual = [];
  const sections = (text, ours, file) => {
    let result = text;
    for (const markers of policy.sections?.[file] ?? []) {
      result = withSection(result, markers, ours);
      if (result === null) return null;
    }
    return result;
  };
  const texts = (file) => ({
    baseText: base.files[file] ? readText(base.path(file)) : null,
    theirs: snapshot.files[file] ? readText(snapshot.path(file)) : null,
    ours: readText(join(root, file)),
  });
  const files = [
    ...new Set([...Object.keys(base.files), ...Object.keys(snapshot.files)]),
  ].sort();
  // Starter paths that change between file and directory here. Nothing at or
  // below them is written automatically, on this run or a later one.
  const blocked = new Map();
  for (const file of files) {
    const parts = file.split('/');
    const obstacle = parts
      .slice(0, -1)
      .map((_, i) => parts.slice(0, i + 1).join('/'))
      .find((dir) => isFile(join(root, dir)));
    if (snapshot.files[file] && obstacle)
      blocked.set(
        file,
        `the starter needs a directory where ${obstacle} is a file here`,
      );
    else if (isDirectory(join(root, file)))
      blocked.set(
        file,
        snapshot.files[file]
          ? 'a directory here, a file in the starter'
          : 'a directory here; the starter dropped the file',
      );
  }
  const below = (file) =>
    [...blocked.keys()].some((path) => file.startsWith(`${path}/`));
  // Paths that differ only in letter case are one file on case-insensitive
  // file systems; such a rename needs a decision.
  const caseRenamed = (file) =>
    files.some(
      (other) => other !== file && other.toLowerCase() === file.toLowerCase(),
    );

  for (const file of files) {
    if (file === policy.rootManifest || skip.has(file) || below(file)) continue;
    const { baseText, theirs, ours } = texts(file);
    const add = (reason) =>
      manual.push({ file, reason, baseText, theirs, ours });
    if (blocked.has(file)) {
      add(blocked.get(file));
      continue;
    }
    if (caseRenamed(file)) {
      add('the starter renames it by letter case only');
      continue;
    }
    if (seeds.has(file)) {
      // Written once, when a starter first brings it; the owner's from then on.
      if (theirs !== null && ours === null && baseText === null)
        auto.push({ file, content: theirs, kind: 'added' });
      continue;
    }
    if (theirs === null) {
      if (ours === baseText)
        auto.push({ file, content: null, kind: 'removed' });
      else if (ours !== null) add('the starter dropped it; changed here');
      continue;
    }
    if (ours === null) {
      if (baseText === null)
        auto.push({ file, content: theirs, kind: 'added' });
      else if (baseText !== theirs) add('removed here; the starter changed it');
      continue;
    }
    // Compared with this repository's owner sections kept, so a changed owner
    // section alone is no change to merge.
    const expected = sections(theirs, ours, file);
    if (expected === null) {
      add('an owner section is incomplete here or in the starter');
      continue;
    }
    // Already applied, or changed only here.
    if (ours === expected || theirs === baseText) continue;
    if (baseText !== null && ours === sections(baseText, ours, file))
      auto.push({ file, content: expected, kind: 'updated' });
    else
      add(
        baseText === null
          ? 'added here and by the starter'
          : 'changed here and by the starter',
      );
  }
  return { auto, manual };
}

/**
 * Adds manual cases to the migration record, with the starter's versions and
 * a merge suggestion in MIGRATION_DIR, and saves it before anything changes.
 */
function record(root, migration, cases, labels) {
  const work = join(root, MIGRATION_DIR);
  if (cases.length === 0 && existsSync(join(root, MIGRATION_FILE))) return;
  for (const { file, reason, baseText, theirs, ours } of cases) {
    if (baseText !== null) replaceFile(join(work, 'base', file), baseText);
    if (theirs !== null) replaceFile(join(work, 'starter', file), theirs);
    if (ours !== null && theirs !== null)
      replaceFile(
        join(work, 'suggestion', file),
        mergeText(ours, baseText ?? '', theirs, labels).text,
      );
    migration.manual.push({ file, reason });
  }
  replaceJson(join(root, MIGRATION_FILE), migration);
}

/** The root manifest with the starter's tooling, SDK and script entries. */
function mergedManifest(root, { base, snapshot, policy, from, to }, notes) {
  const file = policy.rootManifest;
  const ours = readJson(join(root, file));
  const starter = (snap, version) => {
    const manifest = readJson(snap.path(file));
    manifest.devDependencies[PACKAGE] = version;
    return manifest;
  };
  // The SDK stays at the repository's version; sdk-update moves it.
  const merged = formatJson(
    mergeManifest(
      ours,
      starter(base, from),
      starter(snapshot, to),
      policy.sdk,
      ours.devDependencies?.[policy.sdk[0]],
      notes,
      file,
    ),
  );
  return merged === formatJson(ours) ? null : merged;
}

/**
 * Migrates `root` from its baseline to the starter of the installed package.
 * With `done`, the open manual cases count as decided. The other options are
 * for tests: the installed package, how to fetch the baseline's package and
 * how to install.
 */
export function migrate(
  root,
  {
    done = false,
    installed = TOOLING,
    download = downloadPackage,
    install = () =>
      pnpm(INSTALL, { cwd: root, stdio: ['ignore', 2, 2] }).status === 0,
  } = {},
) {
  const baseline = readBaseline(root);
  if (!baseline)
    throw new Error(
      `${BASELINE_FILE} is missing: this repository was not created from the ${PACKAGE} starter`,
    );
  const target = starterAt(installed);
  refuseUnsafe(root, target.version);
  const work = join(root, MIGRATION_DIR);
  let migration = openMigration(root, baseline);
  // Same version, other starter (a repacked package): the record does not
  // describe this starter.
  if (migration && migration.to.revision !== target.snapshot.revision)
    throw new Error(
      `the open migration in ${MIGRATION_FILE} was planned for another ${PACKAGE} ${target.version}; reinstall the package it was planned with, or remove ${MIGRATION_DIR}/ to plan again. Nothing was changed.`,
    );
  const report = {
    from: baseline.version,
    to: target.version,
    updated: [],
    added: [],
    removed: [],
    manual: [],
    notes: [],
    regenerated: [],
  };
  if (!migration) {
    if (done)
      throw new Error(
        'no migration is open; run pnpm run migrate first and decide its manual cases',
      );
    if (baseline.revision === target.snapshot.revision) {
      // A leftover of a completed migration.
      rmSync(work, { recursive: true, force: true });
      // The tooling may still have changed what it generates for apps, and
      // the apps declare its version.
      // A failed install fails the command: the app manifests already name
      // the new version, so a rerun has nothing left to install.
      if (updateApps(root, report, target.version) && !install(root))
        return {
          ...report,
          unchanged: true,
          failed:
            "pnpm install failed after the apps' package.json changed; fix the cause, then run pnpm install",
        };
      return { ...report, unchanged: true };
    }
  }

  // The baseline's package is fetched outside the repository and cached in
  // MIGRATION_DIR only once the links are checked; an open migration reuses
  // it. The copy is renamed into place, so a partial copy is never taken for
  // the cached one.
  const cache = join(work, 'package');
  const unpacked = join(cache, 'package');
  const fetched = mkdtempSync(join(tmpdir(), 'sempods-migrate-'));
  let base;
  try {
    const cached =
      migration &&
      ifPresent(() => readJson(join(unpacked, 'package.json')))?.version;
    let dir;
    base = baselineSnapshot(baseline, {
      download: (version) =>
        (dir = version === cached ? unpacked : download(version, fetched)),
    });
    refuseLinks(root, [
      ...Object.keys(base.files),
      ...Object.keys(target.snapshot.files),
    ]);
    // Without an open record, anything in MIGRATION_DIR is a leftover of a
    // completed migration.
    if (!migration) rmSync(work, { recursive: true, force: true });
    if (dir === join(fetched, 'package')) {
      const partial = join(work, `package.${process.pid}`);
      rmSync(partial, { recursive: true, force: true });
      cpSync(fetched, partial, { recursive: true });
      rmSync(cache, { recursive: true, force: true });
      renameSync(partial, cache);
      base = baselineSnapshot(baseline, { download: () => unpacked });
    }
  } finally {
    rmSync(fetched, { recursive: true, force: true });
  }
  const { policy, snapshot } = target;
  // A file that was a seed in either starter stays the owner's, also when the
  // new starter drops it together with its policy entry.
  const seeds = new Set([...policy.seed, ...(base.policy?.seed ?? [])]);
  migration ??= {
    id: randomBytes(4).toString('hex'),
    from: baseline,
    to: { version: target.version, revision: snapshot.revision },
    manual: [],
  };
  const { auto, manual } = plan(root, {
    base,
    snapshot,
    policy,
    seeds,
    skip: new Set(migration.manual.map(({ file }) => file)),
  });
  // The complete list of manual cases is saved before any repository file
  // changes; a later run adds what has become ambiguous since.
  // Both conflict markers carry the label, so --done can find either.
  record(root, migration, manual, [
    label(migration),
    `${PACKAGE} ${baseline.version}`,
    `${label(migration)} ${PACKAGE} ${target.version}`,
  ]);

  for (const { file, content, kind } of auto) {
    if (content === null) removeFile(root, join(root, file));
    else replaceFile(join(root, file), content);
    report[kind].push(file);
  }
  const manifest = mergedManifest(
    root,
    { base, snapshot, policy, from: baseline.version, to: target.version },
    report.notes,
  );
  if (manifest !== null) {
    replaceFile(join(root, policy.rootManifest), manifest);
    report.updated.push(policy.rootManifest);
  }

  report.manual = migration.manual;
  // --done confirms only cases decided before this run; new ones come first.
  if (done && manual.length > 0)
    report.deferred = manual.map(({ file }) => file);
  if (migration.manual.length > 0 && (!done || report.deferred)) {
    // pnpm refuses `pnpm run` while the manifest and node_modules disagree,
    // so the next command must find automatic changes installed.
    const changed =
      report.updated.length + report.added.length + report.removed.length > 0;
    if (changed && !install(root))
      report.notes.push(
        'pnpm install failed; fix the cause and run pnpm install before pnpm run migrate --done',
      );
    return { ...report, unfinished: true };
  }
  // --done attests that every manual case was decided; a copied suggestion
  // with its conflicts unresolved is the one mistake the script can see.
  const unresolved = migration.manual.filter(({ file }) => {
    const text = readText(join(root, file)) ?? '';
    return ['<<<<<<<', '>>>>>>>'].some((marker) =>
      text.includes(`${marker} ${label(migration)}`),
    );
  });
  if (unresolved.length > 0)
    throw new Error(
      `${unresolved.map(({ file }) => file).join(', ')} still contain an unresolved suggestion; resolve them, then run pnpm run migrate --done again`,
    );
  updateApps(root, report, target.version);
  // A new starter can change the manifest or the workspace settings, so the
  // lockfile and node_modules follow before the migration counts as done.
  if (!install(root))
    return {
      ...report,
      unfinished: true,
      failed:
        'pnpm install failed; fix the cause, then run the same command again',
    };
  writeBaseline(root, {
    version: target.version,
    revision: snapshot.revision,
  });
  rmSync(work, { recursive: true, force: true });
  return report;
}

/**
 * The apps' part of a migration: files a release moves where that is
 * unambiguous, the tooling `version` the apps declare, then the generated
 * configuration. App code that needs a decision, such as a copied UI kit,
 * stays as it is with a note. Returns whether an app's package.json changed,
 * which needs an install.
 */
function updateApps(root, report, version) {
  let manifests = false;
  // Schema 1 kept titles and descriptions in apps.json (before 0.11.0).
  const descriptions = adoptDescriptions(root);
  report.updated.push(...descriptions.changed);
  report.notes.push(...descriptions.notes);
  for (const entry of appsOf(root)) {
    const dir = join(root, 'apps', entry.id);
    if (!existsSync(dir)) continue;
    let app;
    try {
      app = describedApp(root, entry);
    } catch (error) {
      report.notes.push(error.message);
      continue;
    }
    const changed = [
      ...adoptPageTitle(dir, app),
      ...adoptPageHead(dir, app),
      ...adoptPageSplash(dir, app),
    ];
    // The generated configuration imports the tooling's exports.
    if (adoptToolingPin(dir, version)) {
      changed.push(`apps/${app.id}/package.json`);
      manifests = true;
    }
    const theme = adoptBrowserTheme(dir, app.id);
    if (theme.changed) changed.push(`apps/${app.id}/${BROWSER_THEME}`);
    if (theme.note) report.notes.push(theme.note);
    report.updated.push(...new Set(changed));
    adoptMaskableIcon(dir, app, report);
    const kit = copiedKit(dir);
    if (kit) report.notes.push(kitNote(app.id, kit));
  }
  const { changed, problems } = regenerateApps(root);
  report.regenerated = changed;
  if (problems.length > 0) report.notes.push(generationProblemMessage(problems));
  return manifests;
}

/**
 * Draws the maskable icon a PWA's manifest names since 0.11.0, when the app
 * still shows the monogram the tooling drew; an icon of the owner's own is
 * left to them with a note.
 */
function adoptMaskableIcon(dir, app, report) {
  if (!app.pwa) return;
  const missing = [MASKABLE_ICON, TOUCH_ICON].filter(
    (file) => !existsSync(join(dir, 'public', file)),
  );
  if (!missing.length) return;
  if (existsSync(join(dir, OWNER_ICON))) {
    report.notes.push(
      `apps/${app.id}/public/${missing.join(', ')} is missing; run pnpm run icon ${app.id} to draw it from the existing apps/${app.id}/${OWNER_ICON}.`,
    );
    return;
  }
  const theme = appTheme(dir);
  let colours;
  try {
    colours = theme && iconColours(themeCss(dir, theme));
  } catch {
    // A theme without the icon's roles: the note below applies.
  }
  const letter = monogramLetter(app.title);
  const favicon = ifPresent(() =>
    readFileSync(join(dir, 'public', 'favicon.svg'), 'utf8'),
  );
  if (
    colours &&
    favicon === monogramSvg(letter, colours)
  ) {
    for (const file of missing) {
      writeFileSync(
        join(dir, 'public', file),
        monogramPng(letter, file === TOUCH_ICON ? 180 : 512, colours, { maskable: true }),
      );
      report.updated.push(`apps/${app.id}/public/${file}`);
    }
    return;
  }
  report.notes.push(
    `apps/${app.id}/public/${missing.join(', ')} is missing, and the app's icon is not the monogram the tooling draws. Put the icon as a square SVG, its essential artwork inside the centred circle of radius 40 % of its width, into apps/${app.id}/${OWNER_ICON} and run pnpm run icon ${app.id}; or run it without that file to draw the monogram.`,
  );
}

export function formatMigration(report) {
  const list = (title, items) =>
    items.length ? [`${title}:`, ...items.map((item) => `  ${item}`)] : [];
  if (report.unchanged)
    return [
      `The shared files already match ${PACKAGE} ${report.to}; nothing to migrate.`,
      ...list('Updated', report.updated),
      ...list('Regenerated', report.regenerated),
      ...list('Notes', report.notes),
      ...(report.failed ? [report.failed] : []),
    ].join('\n');
  const lines = [
    `Migration from ${PACKAGE} ${report.from} to ${report.to}${report.unfinished ? ' is open' : ' is complete'}.`,
    ...list('Updated', report.updated),
    ...list('Added', report.added),
    ...list('Removed', report.removed),
    ...list('Regenerated', report.regenerated),
    ...list('Notes', report.notes),
  ];
  if (report.failed) lines.push(report.failed);
  else if (report.unfinished)
    lines.push(
      ...(report.deferred
        ? [
            `--done was not applied: ${report.deferred.join(', ')} became manual cases on this run.`,
          ]
        : []),
      ...list(
        `Manual cases (left unchanged; base, starter and suggestion are in ${MIGRATION_DIR}/)`,
        report.manual.map(({ file, reason }) => `${file}: ${reason}`),
      ),
      'Decide each case with the update skill, then run pnpm run migrate --done. The baseline stays at the old starter until then.',
    );
  else
    lines.push(
      'Run pnpm run check and review the changes before you commit them.',
    );
  return lines.join('\n');
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const { values } = parseArgs({
      args: scriptArgs(),
      options: { done: { type: 'boolean', default: false } },
    });
    const report = migrate(repositoryRoot(), { done: values.done });
    console.log(formatMigration(report));
    if (report.unfinished) process.exitCode = 3;
    else if (report.failed) process.exitCode = 1;
  } catch (error) {
    console.error(`migrate: ${error.message}`);
    process.exitCode = 1;
  }
}
