// Advisory only. Compare installed packages with the configured registry's
// latest releases. The actual update commands do their own preflight.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import semver from 'semver';
import { readJson, replaceJson } from './json.mjs';
import { pnpmCommand } from './pnpm.mjs';
import { PENDING_UPDATE, SDK } from './sdk.mjs';
import { PACKAGE } from './shared.mjs';

const CACHE = '.sempods-update-check.json';
const DAY = 24 * 60 * 60 * 1000;
const execute = promisify(execFile);

// Use pnpm's registry selection, including any scoped registry. Query only
// these two public package names. Never send app names or repository data.
async function latest(root, name) {
  const call = pnpmCommand([
    'view',
    `${name}@latest`,
    'version',
    'peerDependencies',
    'sempods',
    '--json',
  ]);
  const { stdout } = await execute(call.command, call.args, {
    cwd: root,
    // Native pnpm view and versions that delegate to npm accept different
    // flags. Bound the fetch in either client, even if pnpm exits first.
    env: {
      ...process.env,
      pnpm_config_fetch_retries: '0',
      pnpm_config_fetch_timeout: '1000',
      pnpm_config_update_notifier: 'false',
      npm_config_fetch_retries: '0',
      npm_config_fetch_timeout: '1000',
      npm_config_update_notifier: 'false',
    },
    timeout: 1500,
    shell: call.shell,
  });
  return JSON.parse(stdout);
}

function stable(version) {
  return (
    typeof version === 'string' &&
    semver.valid(version) === version &&
    !semver.prerelease(version)
  );
}

function validReleases(releases) {
  return stable(releases?.apps?.version) && stable(releases?.sdk?.version);
}

async function releases(root, lookup, refresh) {
  const file = join(root, CACHE);
  if (!refresh) {
    try {
      const cached = readJson(file);
      const age = Date.now() - cached.checked;
      if (age >= 0 && age < DAY && validReleases(cached)) return cached;
    } catch {
      // Missing or damaged cache. Try the registry once.
    }
  }
  const [apps, sdk] = await Promise.all([
    lookup(root, PACKAGE),
    lookup(root, SDK[0]),
  ]);
  const result = { checked: Date.now(), apps, sdk };
  if (!validReleases(result)) throw new Error('No stable release metadata');
  try {
    replaceJson(file, result);
  } catch {
    // A read-only checkout can still get a recommendation.
  }
  return result;
}

function highlights(release) {
  const lines = release?.sempods?.highlights;
  if (!Array.isArray(lines)) return [];
  return lines
    .filter(
      (line) =>
        typeof line === 'string' &&
        line.length <= 200 &&
        line.trim() &&
        !/[\x00-\x1f\x7f]/.test(line),
    )
    .slice(0, 3);
}

/** Recommend exact versions without downgrading or crossing an SDK peer range. */
export function recommendation(tooling, sdkVersion, remote) {
  const installed = { apps: tooling.version, sdk: sdkVersion };
  const latest = { apps: remote.apps.version, sdk: remote.sdk.version };
  const moveApps = semver.gt(latest.apps, installed.apps);
  const target = moveApps ? remote.apps : tooling;
  const supports = (version) =>
    SDK.every((name) => {
      const range = target.peerDependencies?.[name];
      return typeof range === 'string' && semver.satisfies(version, range);
    });

  // Take a compatible patch in the same offer. If the SDK has moved on
  // to an incompatible minor, use the new starter's tested pair.
  const paired = target.sempods?.sdk;
  const sdk =
    [latest.sdk, paired].find(
      (version) =>
        stable(version) &&
        semver.gt(version, sdkVersion) &&
        semver.lte(version, latest.sdk) &&
        supports(version),
    ) ?? sdkVersion;
  const versions = { installed, latest };
  if (
    !supports(sdk) ||
    (!moveApps && sdk === sdkVersion && semver.gt(latest.sdk, sdk))
  )
    return { status: 'incompatible', ...versions };
  if (!moveApps && sdk === sdkVersion)
    return { status: 'current', ...versions };
  const notes = [
    ...(moveApps ? highlights(target) : []),
    ...(sdk !== sdkVersion && sdk === latest.sdk ? highlights(remote.sdk) : []),
  ];
  return {
    status: 'available',
    ...versions,
    target: { apps: target.version, sdk },
    highlights: notes.slice(0, 3),
  };
}

export async function checkUpdates(
  root,
  { lookup = latest, refresh = false } = {},
) {
  try {
    const declared = readJson(join(root, 'package.json')).devDependencies;
    const installed = (name) =>
      readJson(join(root, 'node_modules', name, 'package.json'));
    const tooling = installed(PACKAGE);
    const sdk = installed(SDK[0]).version;
    if (
      declared[PACKAGE] !== tooling.version ||
      SDK.some(
        (name) => declared[name] !== sdk || installed(name).version !== sdk,
      ) ||
      existsSync(join(root, PENDING_UPDATE)) ||
      existsSync(join(root, '.sempods-migration'))
    )
      return { status: 'pending' };
    return recommendation(tooling, sdk, await releases(root, lookup, refresh));
  } catch {
    // Missing installation, timeout or unavailable registry. Never report
    // "current" when we could not compare, or fail the owner's session.
    return { status: 'unavailable' };
  }
}

export function printCheck(result, json) {
  if (json) console.log(JSON.stringify(result));
  else if (result.status === 'available') {
    console.log('An app builder update is available.', ...result.highlights);
  } else if (result.status === 'current') {
    console.log('Your app builder is up to date.');
  } else if (result.status === 'incompatible') {
    console.log('No matching app builder update is available yet.');
  } else if (result.status === 'pending') {
    console.log('Finish the current installation or update first.');
  }
}
