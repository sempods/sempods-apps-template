#!/usr/bin/env node
// Creates apps/<id> from the skeleton with the root's SDK version, writes its
// description to apps/<id>/app.json and adds it to apps.json.
// Usage: pnpm run new-app <id> [--title "<title>"] [--description "<text>"]
//        [--language <auto|de|en>] [--text-language <de|en>]
//        [--theme <name>] [--no-pwa]
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  APP_LANGUAGES,
  AUTO,
  invalidDescription,
  invalidId,
  LANGUAGES,
  nextDevPort,
  readApps,
  writeApps,
} from './lib/apps.mjs';
import { describedApp, writeDescription } from './lib/describe.mjs';
import { writeGenerated } from './lib/generate.mjs';
import { escapeHtml } from './lib/html.mjs';
import { writeAppIcons } from './lib/icon.mjs';
import {
  DEFAULT_THEME,
  iconColours,
  themeCss,
  themeNames,
} from './lib/themes.mjs';
import { readJson, sortedKeys, writeJson } from './lib/json.mjs';
import { repositoryRoot, SKELETON, TOOLING } from './lib/paths.mjs';
import { INSTALL, pnpm, scriptArgs } from './lib/pnpm.mjs';
import { EXACT_VERSION, SDK } from './lib/sdk.mjs';
import { PACKAGE } from './lib/shared.mjs';

const TEXT = new Set(['.json', '.html', '.md', '.ts', '.tsx', '.css']);

function fillTokens(dir, app, theme) {
  // Directory entries carry their type, so no separate stat precedes the read
  // and write of the same path.
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const { name } = entry;
    const path = join(dir, name);
    if (entry.isDirectory()) {
      fillTokens(path, app, theme);
      continue;
    }
    if (!TEXT.has(extname(name))) continue;
    const title = extname(name) === '.html' ? escapeHtml(app.title) : app.title;
    const source = readFileSync(path, 'utf8');
    const filled = source
      .replaceAll('__APP_ID__', app.id)
      .replaceAll('__APP_THEME__', theme)
      .replaceAll('__APP_TITLE__', title)
      // The page's language until the app sets the one it resolved.
      .replaceAll(
        '__APP_LANGUAGE__',
        app.language === AUTO ? 'en' : app.language,
      );
    if (filled !== source) writeFileSync(path, filled);
  }
}

/**
 * The SDK versions a new app declares: the root's, so all apps share one
 * version. Each app still declares them itself and stays exportable.
 */
function rootSdk(root) {
  const { devDependencies = {} } = readJson(join(root, 'package.json'));
  return Object.fromEntries(
    SDK.map((name) => {
      const version = devDependencies[name];
      if (!EXACT_VERSION.test(version ?? ''))
        throw new Error(
          `package.json must declare ${name} with an exact version in devDependencies`,
        );
      return [name, version];
    }),
  );
}

/**
 * Creates one app. Throws with a one-line reason and changes nothing when the
 * ID is invalid or already used.
 */
export function createApp(
  root,
  {
    id,
    title = id,
    description,
    language = AUTO,
    textLanguage = language === AUTO ? 'en' : language,
    theme = DEFAULT_THEME,
    pwa = true,
  },
) {
  const reason = invalidId(id);
  if (reason) throw new Error(reason);
  if (!themeNames().includes(theme))
    throw new Error(`theme must be one of ${themeNames().join(', ')}`);
  const problem = invalidDescription(description);
  if (problem) throw new Error(problem);
  if (!APP_LANGUAGES.includes(language))
    throw new Error(`language must be one of ${APP_LANGUAGES.join(', ')}`);
  if (typeof title !== 'string' || title.trim() === '')
    throw new Error('the title must not be empty');
  if (!LANGUAGES.includes(textLanguage))
    throw new Error(
      `the text language must be one of ${LANGUAGES.join(', ')}: the language of the title and description`,
    );
  if (language !== AUTO && textLanguage !== language)
    throw new Error(
      `the title and description of a ${language} app are written in ${language}`,
    );
  const manifest = readApps(root);
  const appDir = join(root, 'apps', id);
  if (manifest.apps.some((app) => app.id === id) || existsSync(appDir))
    throw new Error(`apps/${id} already exists; nothing was changed`);

  const sdk = rootSdk(root);
  const entry = {
    id,
    language,
    path: `/${id}/`,
    devPort: nextDevPort(manifest),
    pwa,
    resources: ['items/:id'],
  };
  let app;
  try {
    cpSync(SKELETON, appDir, { recursive: true, errorOnExist: true });
    writeDescription(appDir, {
      lang: textLanguage,
      name: title.trim(),
      ...(description === undefined ? {} : { description: description.trim() }),
    });
    app = describedApp(root, entry);
    fillTokens(appDir, app, theme);
    writeAppIcons(appDir, app.title, iconColours(themeCss(appDir, theme)));
    const pkgFile = join(appDir, 'package.json');
    const pkg = readJson(pkgFile);
    pkg.dependencies = sortedKeys({ ...pkg.dependencies, ...sdk });
    // The generated configuration and the skeleton import this tooling's
    // exports, so the app declares exactly the version that wrote them.
    pkg.devDependencies = sortedKeys({
      ...pkg.devDependencies,
      [PACKAGE]: readJson(join(TOOLING, 'package.json')).version,
    });
    writeJson(pkgFile, pkg);
    writeGenerated(appDir, app, manifest.site);
    writeApps(root, { ...manifest, apps: [...manifest.apps, entry] });
  } catch (error) {
    rmSync(appDir, { recursive: true, force: true });
    throw error;
  }
  return app;
}

function main() {
  const { values, positionals } = parseArgs({
    args: scriptArgs(),
    allowPositionals: true,
    options: {
      title: { type: 'string' },
      description: { type: 'string' },
      language: { type: 'string' },
      'text-language': { type: 'string' },
      theme: { type: 'string' },
      'no-pwa': { type: 'boolean' },
      'skip-install': { type: 'boolean' },
    },
  });
  if (positionals.length !== 1) {
    console.error(
      'Usage: pnpm run new-app <id> [--title "<title>"] [--description "<text>"] [--language <auto|de|en>] [--text-language <de|en>] [--theme <name>] [--no-pwa]',
    );
    process.exit(2);
  }
  const root = repositoryRoot();
  let app;
  try {
    app = createApp(root, {
      id: positionals[0],
      title: values.title,
      description: values.description,
      theme: values.theme,
      language: values.language,
      textLanguage: values['text-language'],
      pwa: !values['no-pwa'],
    });
  } catch (error) {
    console.error(`new-app: ${error.message}`);
    process.exit(1);
  }
  console.log(`Created apps/${app.id} (${app.title}).`);
  if (!values['skip-install']) {
    const install = pnpm(INSTALL, { cwd: root });
    if (install.status !== 0) {
      console.error('pnpm install failed; run it again, then start the app.');
      process.exit(1);
    }
  }
  console.log(`Start it: pnpm run dev ${app.id}`);
  console.log(`Then open http://127.0.0.1:${app.devPort}${app.path}`);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main();
