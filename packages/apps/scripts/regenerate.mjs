#!/usr/bin/env node
// Rewrites every app's generated configuration, for example after a rename
// or tooling update. An app with invalid inputs keeps its generated files.
// Usage: pnpm run regenerate
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readApps } from './lib/apps.mjs';
import { describedApp } from './lib/describe.mjs';
import { prepareGenerated } from './lib/generate.mjs';
import { repositoryRoot } from './lib/paths.mjs';
import { themeProblems } from './lib/themes.mjs';

/**
 * Rewrites the generated files that differ: `changed` lists them as
 * apps/<id>/<file>, `problems` the reasons an app kept its old files.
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
    let config;
    try {
      config = prepareGenerated(dir, describedApp(root, entry), site);
    } catch (error) {
      problems.push(error.message);
      continue;
    }
    const stale = config.stale();
    if (stale.length === 0) continue;
    config.write();
    changed.push(...stale.map((file) => `apps/${entry.id}/${file}`));
  }
  return { changed, problems };
}

export function generationProblemMessage(problems) {
  return `${problems.join('\n')}\nThese apps kept their generated files. Fix the problems above, then run pnpm run regenerate again.`;
}

/** Like regenerateApps, but throws if any app could not be regenerated. */
export function regenerate(root) {
  const { changed, problems } = regenerateApps(root);
  if (problems.length > 0) throw new Error(generationProblemMessage(problems));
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
      console.error(`regenerate: ${generationProblemMessage(problems)}`);
      process.exitCode = 1;
    } else if (changed.length === 0)
      console.log('Generated configuration is up to date.');
  } catch (error) {
    console.error(`regenerate: ${error.message}`);
    process.exitCode = 1;
  }
}
