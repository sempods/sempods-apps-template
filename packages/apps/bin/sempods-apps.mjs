#!/usr/bin/env node
// The sempods-apps command. It runs one tooling command in the apps
// repository it is started in: sempods-apps <command> [arguments]
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const COMMANDS = {
  create: 'create a new apps repository from the starter',
  'new-app': 'create apps/<id> and add it to apps.json',
  icon: "draw an app's monogram icon again in its theme's accent",
  dev: 'start the development server of one app, or list the apps',
  regenerate: "rewrite every app's generated configuration from apps.json",
  'configure-site': 'record where the apps are published',
  'build-site': 'build all apps and the overview into site-dist/',
  'check-deployment': 'check the published site and its apps with read-only requests',
  check: "check the repository's apps",
  'check-content': 'validate a public Pod context or a local RDF graph against SHACL shapes',
  'check-theme': "check the contrast of an app's theme in a browser",
  'check-splash': "check an app's splash and first SDK startup colours in a browser",
  'sdk-update': 'move all apps to one SDK release',
  update: 'check for app-builder updates with --check, or install and migrate',
  migrate: "apply the installed @sempods/apps' starter to this repository",
};

const [command, ...args] = process.argv.slice(2);
if (!Object.hasOwn(COMMANDS, command ?? '')) {
  console.error('Usage: sempods-apps <command> [arguments]\n');
  for (const [name, summary] of Object.entries(COMMANDS))
    console.error(`  ${name.padEnd(18)}${summary}`);
  process.exit(command ? 2 : 0);
}
const script = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'scripts',
  `${command}.mjs`,
);
// Each command runs its own main when it is the started script, as it does
// when run directly with node.
process.argv = [process.argv[0], script, ...args];
await import(pathToFileURL(script).href);
