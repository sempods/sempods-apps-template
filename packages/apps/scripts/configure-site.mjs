#!/usr/bin/env node
// Records where the site is published in apps.json and regenerates every app's
// configuration from it. Each app gets a did:web identity per site origin;
// local development keeps its own profile.
// Usage: pnpm run configure-site --production <origin> [--preview <origin> |
//        --no-preview] [--change-domain]
import { callbackUrl, checkDidWeb } from '@sempods/client-sdk/oauth/host';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  readApps,
  SITE_PROFILES,
  siteIdentity,
  validateApps,
  writeApps,
} from './lib/apps.mjs';
import { describedApp } from './lib/describe.mjs';
import { prepareGenerated } from './lib/generate.mjs';
import { repositoryRoot } from './lib/paths.mjs';
import { scriptArgs } from './lib/pnpm.mjs';

/**
 * The SDK's own checks, so an origin is accepted exactly when the runtime
 * would accept its identities (canonical HTTPS callback, no loopback,
 * did:web matching the callback).
 */
export function sdkAcceptsOrigin(origin) {
  const { clientId, redirectUri } = siteIdentity(origin, {
    id: 'app',
    path: '/app/',
  });
  try {
    checkDidWeb(clientId, callbackUrl(redirectUri, false));
    return true;
  } catch {
    return false;
  }
}

/** Applies the options to apps.json and regenerates the apps; returns the site. */
export function configureSite(
  root,
  { production, preview, noPreview = false, changeDomain = false } = {},
) {
  const manifest = readApps(root);
  const current = manifest.site;
  if (preview !== undefined && noPreview)
    throw new Error('Use either --preview or --no-preview.');
  // A new origin is a new identity for every app: logins and grants start over.
  if (
    current?.production &&
    production !== undefined &&
    production !== current.production &&
    !changeDomain
  )
    throw new Error(
      `site.production is ${current.production}. Changing it gives every app a new identity, so every login and Pod grant must be made again. Rerun with --change-domain if that is intended.`,
    );
  const nextPreview = noPreview ? undefined : (preview ?? current?.preview);
  const site = {
    production: production ?? current?.production,
    ...(nextPreview && { preview: nextPreview }),
  };
  if (site.production === undefined)
    throw new Error('Name the published site: --production <https-origin>.');
  const next = { ...manifest, site };
  const problems = validateApps(next);
  if (problems.length > 0) throw new Error(problems.join('; '));
  for (const profile of SITE_PROFILES)
    if (site[profile] && !sdkAcceptsOrigin(site[profile]))
      throw new Error(
        `site.${profile} ${site[profile]} is not a published address the SDK accepts: use a public HTTPS host, such as https://apps.example.org.`,
      );
  // Validate every app, including its reading profile, before changing any identity.
  const generated = next.apps
    .filter((app) => existsSync(join(root, 'apps', app.id)))
    .map((app) => prepareGenerated(join(root, 'apps', app.id), describedApp(root, app), site));
  writeApps(root, next);
  for (const config of generated) config.write();
  return next;
}

function main() {
  const { values } = parseArgs({
    args: scriptArgs(),
    options: {
      production: { type: 'string' },
      preview: { type: 'string' },
      'no-preview': { type: 'boolean' },
      'change-domain': { type: 'boolean' },
    },
  });
  const root = repositoryRoot();
  const { site, apps } = configureSite(root, {
    production: values.production,
    preview: values.preview,
    noPreview: values['no-preview'],
    changeDomain: values['change-domain'],
  });
  console.log('Site configured.');
  for (const profile of SITE_PROFILES) {
    if (!site[profile]) continue;
    console.log(`\n${profile}: ${site[profile]}`);
    for (const app of apps) {
      const { clientId, redirectUri } = siteIdentity(site[profile], app);
      console.log(`  ${app.id}: ${clientId} → ${redirectUri}`);
    }
  }
  console.log(
    '\nBuild it: pnpm run build-site (see instructions/publish.md in @sempods/apps)',
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main();
  } catch (error) {
    console.error(`configure-site: ${error.message}`);
    process.exitCode = 1;
  }
}
