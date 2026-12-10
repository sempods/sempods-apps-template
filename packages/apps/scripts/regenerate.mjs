#!/usr/bin/env node
// Rewrites every app's generated configuration from apps.json, the app's
// app.json and its theme, for example after a rename or after a tooling update
// changed the generator. An app whose theme lacks a role the configuration
// takes its colours from keeps its files, and the command fails naming the
// theme file and the role. Usage: pnpm run regenerate
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readApps } from './lib/apps.mjs';
import { describedApp } from './lib/describe.mjs';
import { staleGenerated, writeGenerated } from './lib/generate.mjs';
import { repositoryRoot } from './lib/paths.mjs';
import { themeProblems } from './lib/themes.mjs';

/**
 * Rewrites the generated files that differ: `changed` lists them as
 * apps/<id>/<file>, `problems` the theme roles that kept an app's files
 * unchanged.
 */
export function regenerateApps(root) {
  const { apps, site } = readApps(root);
  const changed = [];
  const problems = [];
  for (const entry of apps) {
    const dir = join(root, 'apps', entry.id);
    if (!existsSync(dir)) continue;
    const theme = themeProblems(dir);
    if (theme.length > 0) {
      problems.push(...theme);
      continue;
    }
    const app = describedApp(root, entry);
    const stale = staleGenerated(dir, app, site);
    if (stale.length === 0) continue;
    writeGenerated(dir, app, site);
    changed.push(...stale.map((file) => `apps/${app.id}/${file}`));
  }
  return { changed, problems };
}

/** Explains theme problems: what to fix and that those apps kept their files. */
export function themeProblemMessage(problems) {
  return `${problems.join('\n')}\nThe generated page and manifest take their colours from these theme roles, so those apps kept their generated files: fix the roles, then run pnpm run regenerate again.`;
}

/** Like regenerateApps, but throws when a theme kept an app's files. */
export function regenerate(root) {
  const { changed, problems } = regenerateApps(root);
  if (problems.length > 0) throw new Error(themeProblemMessage(problems));
  return changed;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const { changed, problems } = regenerateApps(repositoryRoot());
    if (changed.length > 0)
      console.log(
        `Regenerated:\n${changed.map((file) => `  ${file}`).join('\n')}`,
      );
    if (problems.length > 0) {
      console.error(`regenerate: ${themeProblemMessage(problems)}`);
      process.exitCode = 1;
    } else if (changed.length === 0)
      console.log('Generated configuration is up to date.');
  } catch (error) {
    console.error(`regenerate: ${error.message}`);
    process.exitCode = 1;
  }
}
