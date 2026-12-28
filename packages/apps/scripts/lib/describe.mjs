// The owner's description of one app: apps/<id>/app.json with its name,
// description and categories in the Web App Manifest's field names, and an
// optional detail text in Markdown, details.md and details.<lang>.md. The
// generated configuration, the manifest and the overview are built from it;
// apps.json keeps only where and how an app runs.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isContextIri } from '@sempods/client-sdk';
import {
  appsFile,
  AUTO,
  invalidDescription,
  invalidId,
  invalidName,
  LANGUAGES,
  LEGACY_SCHEMA_VERSION,
  localizedProblems,
  readApps,
  SCHEMA_VERSION,
  textProblems,
} from './apps.mjs';
import { imageInfo } from './image.mjs';
import { ifPresent, readJson, writeJson } from './json.mjs';

export const DESCRIPTION_FILE = 'app.json';

// The manifest's known categories
// (https://github.com/w3c/manifest/wiki/Categories).
export const CATEGORIES = [
  'books',
  'business',
  'education',
  'entertainment',
  'finance',
  'fitness',
  'food',
  'games',
  'government',
  'health',
  'kids',
  'lifestyle',
  'magazines',
  'medical',
  'music',
  'navigation',
  'news',
  'personalization',
  'photo',
  'politics',
  'productivity',
  'security',
  'shopping',
  'social',
  'sports',
  'travel',
  'utilities',
  'weather',
];

const TEXT_FIELDS = {
  name: { invalid: invalidName, required: true },
  short_name: { invalid: invalidName },
  description: { invalid: invalidDescription },
};
const KEYS = new Set([
  'lang',
  'categories',
  'screenshots',
  'webMcp',
  ...Object.keys(TEXT_FIELDS).flatMap((field) => [field, `${field}_localized`]),
]);

/** Lists every problem of a parsed app.json, named as `where`. */
export function validateDescription(description, where = DESCRIPTION_FILE) {
  if (
    description === null ||
    typeof description !== 'object' ||
    Array.isArray(description)
  )
    return [`${where} must be an object`];
  const problems = [];
  for (const key of Object.keys(description))
    if (key === 'publishDataContract')
      // 0.12.0's prereleases published the contract only on request.
      problems.push(
        `${where}: remove publishDataContract; every app now publishes its data contract`,
      );
    else if (!KEYS.has(key))
      problems.push(`${where}: ${key} is not a known field`);
  problems.push(...textProblems(where, description, TEXT_FIELDS));
  const { categories } = description;
  if (categories !== undefined) {
    if (!Array.isArray(categories))
      problems.push(`${where}.categories must be a list`);
    else
      categories.forEach((category, i) => {
        if (!CATEGORIES.includes(category))
          problems.push(
            `${where}.categories: ${JSON.stringify(category)} is not a known category (${CATEGORIES.join(', ')})`,
          );
        else if (categories.indexOf(category) !== i)
          problems.push(`${where}.categories: ${category} is listed twice`);
      });
  }
  problems.push(...screenshotShapeProblems(description, where));
  if (description.webMcp !== undefined)
    problems.push(...sourceProblems(description.webMcp, `${where}.webMcp`));
  return problems;
}

// Keep this independent of sign-in, presets, grants and selected contexts.
// Only canonical public addresses may end up in the bundle or in JSON-LD.
function sourceProblems(value, where) {
  const { publicSources } = value ?? {};
  if (!Array.isArray(publicSources) || !publicSources.length || Object.keys(value).length !== 1)
    return [`${where} must contain only a non-empty publicSources list`];
  const problems = [];
  const seen = new Set();
  for (const [index, source] of publicSources.entries()) {
    const at = `${where}.publicSources[${index}]`;
    const { pod, context, profile } = source ?? {};
    const url = typeof pod === 'string' && URL.canParse(pod) && new URL(pod);
    if (!url || url.protocol !== 'https:' || url.username || url.password ||
        /[?#]/.test(pod) || url.href.replace(/\/+$/, '') !== pod) {
      problems.push(`${at}.pod must be a public HTTPS Pod base without credentials, query, fragment or trailing slash`);
      continue;
    }
    if (seen.has(pod)) problems.push(`${at}: declare each public Pod only once`);
    seen.add(pod);
    if (Object.keys(source).some((key) => !['pod', 'context', 'profile'].includes(key)))
      problems.push(`${at}: only pod, context and profile are public source fields`);
    if (context === undefined && profile === undefined) continue;
    if (profile !== 'self' || context === undefined)
      problems.push(`${at}: give a context of this Pod and profile "self" together, or just pod for an unprofiled source`);
    else if (typeof context !== 'string' || !isContextIri(context, pod))
      problems.push(`${at}.context must be a context IRI of this Pod under /_system/contexts/ without percent-encoding in the context path`);
  }
  return problems;
}

// A screenshot as the web app manifest describes one, with its file below the
// app's public/ and its label's translations beside it.
const SCREENSHOT_KEYS = new Set([
  'src',
  'sizes',
  'type',
  'form_factor',
  'label',
  'label_localized',
]);
const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
// Folders and a file name of plain characters, without a leading dot.
const SCREENSHOT_PATH =
  /^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\.(png|jpe?g)$/i;
export const FORM_FACTORS = ['narrow', 'wide'];

const invalidLabel = (label) =>
  typeof label !== 'string' || label.trim() === ''
    ? 'a label is text that says what the screenshot shows'
    : undefined;

/** The media type a screenshot's file name stands for, or undefined. */
const typeOf = (src) =>
  IMAGE_TYPES[src.match(SCREENSHOT_PATH)?.[1].toLowerCase()];

function screenshotShapeProblems(description, where) {
  const { screenshots } = description;
  if (screenshots === undefined) return [];
  if (!Array.isArray(screenshots))
    return [`${where}.screenshots must be a list`];
  const problems = [];
  screenshots.forEach((shot, i) => {
    const field = `${where}.screenshots[${i}]`;
    if (shot === null || typeof shot !== 'object' || Array.isArray(shot)) {
      problems.push(`${field} must be an object with src, sizes, type, form_factor and label`);
      return;
    }
    for (const key of Object.keys(shot))
      if (!SCREENSHOT_KEYS.has(key))
        problems.push(`${field}: ${key} is not a known field`);
    const type = typeof shot.src === 'string' ? typeOf(shot.src) : undefined;
    if (type === undefined)
      problems.push(
        `${field}.src must be a PNG or JPEG file below the app's public/ folder, written relative to it, such as screenshots/start-narrow.png`,
      );
    else if (shot.type !== type)
      problems.push(`${field}.type must be ${type}, the format its file name says`);
    if (typeof shot.sizes !== 'string' || !/^[1-9]\d*x[1-9]\d*$/.test(shot.sizes))
      problems.push(`${field}.sizes must be the image's width and height in pixels, such as 1280x800`);
    if (!FORM_FACTORS.includes(shot.form_factor))
      problems.push(
        `${field}.form_factor must be narrow (a phone) or wide (a desktop window)`,
      );
    const label = invalidLabel(shot.label);
    if (label) problems.push(`${field}.label: ${label}`);
    problems.push(
      ...localizedProblems(
        `${field}.label_localized`,
        shot.label_localized,
        description.lang,
        invalidLabel,
      ),
    );
  });
  return problems;
}

// What Chrome shows in its richer install dialog (Chromium's
// installable_data_fetcher.cc): wide screenshots on the desktop, the others
// on Android, only among the first 8 of the manifest's screenshots, every
// side from 320 to 3840 pixels, the longer side at most 2.3 times the
// shorter, all in the first one's aspect ratio. It leaves out a screenshot
// that breaks a rule without saying so.
export const SCREENSHOT_LIMITS = { count: 8, min: 320, max: 3840, ratio: 2.3 };

/**
 * The problems of the screenshot files an app.json names: each must exist
 * below the app's public/, be the image its type and sizes say, and fit what
 * Chrome shows. `description` is the valid app.json of app `id`.
 */
export function screenshotProblems(root, id, description) {
  const problems = [];
  const first = {};
  const shots = description.screenshots ?? [];
  const { min, max, ratio, count: most } = SCREENSHOT_LIMITS;
  if (shots.length > most)
    problems.push(
      `apps/${id}/app.json lists ${shots.length} screenshots; Chrome shows only screenshots among the first ${most}, of either form factor`,
    );
  for (const shot of shots) {
    const file = `apps/${id}/public/${shot.src}`;
    const bytes = ifPresent(() =>
      readFileSync(join(appDir(root, id), 'public', shot.src)),
    );
    if (bytes === undefined) {
      problems.push(`${file} is missing; app.json lists it as a screenshot`);
      continue;
    }
    const info = imageInfo(bytes);
    if (info === undefined) {
      problems.push(`${file} is not a complete PNG or JPEG image`);
      continue;
    }
    if (info.type !== shot.type)
      problems.push(
        `${file} is ${info.type === 'image/png' ? 'a PNG' : 'a JPEG'} image; give it a file name that says so`,
      );
    const actual = `${info.width}x${info.height}`;
    if (actual !== shot.sizes)
      problems.push(
        `${file} is ${actual} pixels, but app.json says ${shot.sizes}; write sizes as "${actual}"`,
      );
    const { width, height } = info;
    const kind = shot.form_factor;
    if (Math.min(width, height) < min || Math.max(width, height) > max)
      problems.push(
        `${file} is ${actual} pixels; Chrome shows screenshots only from ${min} to ${max} pixels on each side`,
      );
    else if (Math.max(width, height) > Math.min(width, height) * ratio)
      problems.push(
        `${file} is ${actual} pixels; Chrome shows no screenshot whose longer side is more than ${ratio} times its shorter side`,
      );
    else if (first[kind] === undefined) first[kind] = { file, width, height };
    else if (width * first[kind].height !== height * first[kind].width)
      problems.push(
        `${file} is ${actual} pixels, another shape than ${first[kind].file} (${first[kind].width}x${first[kind].height}); Chrome shows only ${kind} screenshots of the first one's aspect ratio`,
      );
  }
  return problems;
}

export const appDir = (root, id) => join(root, 'apps', id);

/** Reads and validates apps/<id>/app.json. Throws when it is missing or invalid. */
export function readDescription(root, id) {
  return readDescriptionIn(appDir(root, id), id);
}

function readDescriptionIn(dir, id) {
  const where = `apps/${id}/${DESCRIPTION_FILE}`;
  const description = ifPresent(() =>
    readJson(join(dir, DESCRIPTION_FILE)),
  );
  if (description === undefined)
    throw new Error(
      `${where} is missing; it holds the app's name and description`,
    );
  const problems = validateDescription(description, where);
  if (problems.length > 0) throw new Error(problems.join('; '));
  return description;
}

export function writeDescription(dir, description) {
  writeJson(join(dir, DESCRIPTION_FILE), description);
}

const trimmed = (map) =>
  map === undefined
    ? undefined
    : Object.fromEntries(
        Object.entries(map).map(([language, text]) => [language, text.trim()]),
      );

/** A screenshot of app.json with its texts trimmed, as `about` keeps it. */
const screenshot = ({ src, sizes, type, form_factor, label, label_localized }) => ({
  src,
  sizes,
  type,
  form_factor,
  label: label.trim(),
  ...(label_localized === undefined ? {} : { label_localized: trimmed(label_localized) }),
});

/**
 * One app of apps.json with its title and description from app.json: the
 * shape the generator, the icon and the overview work with. `about` holds
 * app.json's texts as the web app manifest takes them: trimmed, with the
 * short name falling back to the name.
 */
export function describedApp(root, app) {
  return describedAppIn(appDir(root, app.id), app);
}

/** A standalone app also owns its description, without a parent apps.json. */
export function describedAppIn(dir, app) {
  const described = readDescriptionIn(dir, app.id);
  const { lang, name, description, categories } = described;
  const shortName = described.short_name ?? name;
  const about = {
    lang,
    name: name.trim(),
    short_name: shortName.trim(),
    ...(description === undefined ? {} : { description: description.trim() }),
    ...(categories === undefined ? {} : { categories }),
    ...(described.screenshots === undefined
      ? {}
      : { screenshots: described.screenshots.map(screenshot) }),
  };
  const localized = {
    name_localized: described.name_localized,
    // Without a short name of its own, a language without a short
    // translation takes the name's translation, as the base value does.
    short_name_localized:
      described.short_name === undefined && described.name_localized
        ? { ...described.name_localized, ...described.short_name_localized }
        : described.short_name_localized,
    description_localized: described.description_localized,
  };
  for (const [key, map] of Object.entries(localized))
    if (map !== undefined) about[key] = trimmed(map);
  return {
    ...app,
    title: about.name,
    ...(described.webMcp && { webMcp: described.webMcp }),
    ...(description === undefined ? {} : { description: about.description }),
    about,
  };
}

/** apps.json with every app described. Throws when an app.json is missing. */
export function describedApps(root) {
  const manifest = readApps(root);
  return {
    ...manifest,
    apps: manifest.apps.map((app) => describedApp(root, app)),
  };
}

const legacyText = (value) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;

/**
 * Why an app.json that exists before the migration cannot take the place of
 * apps.json's title and description, otherwise undefined. app.json was not
 * reserved before schema 2, so it may hold something else entirely.
 */
function collision(file, path, title, description) {
  let existing;
  try {
    existing = readJson(path);
  } catch {
    return `${file} already exists and is not a JSON file`;
  }
  if (validateDescription(existing, file).length > 0)
    return `${file} already exists and is not an app description`;
  const differs = [
    ['title', title, existing.name],
    ['description', description, existing.description],
  ].filter(
    ([, old, current]) =>
      old !== undefined && old !== current?.trim(),
  );
  if (differs.length > 0)
    return `${file} already exists with another ${differs.map(([key]) => key).join(' and ')} than apps.json`;
  return undefined;
}

/**
 * Moves each app's title and description from a schema 1 apps.json into a new
 * apps/<id>/app.json and raises the schema version. Does nothing for any other
 * apps.json. Returns the changed files and notes for the owner's assistant.
 * Throws, before it changes anything, when an app.json already exists and is
 * not the same description, so neither text is lost.
 */
export function adoptDescriptions(root) {
  const manifest = ifPresent(() => readJson(appsFile(root)));
  const result = { changed: [], notes: [] };
  if (
    manifest?.schemaVersion !== LEGACY_SCHEMA_VERSION ||
    !Array.isArray(manifest.apps)
  )
    return result;
  const known = (entry) =>
    entry !== null && typeof entry === 'object' && !invalidId(entry.id);
  const collisions = manifest.apps.filter(known).flatMap((entry) => {
    const path = join(appDir(root, entry.id), DESCRIPTION_FILE);
    if (!existsSync(path)) return [];
    const reason = collision(
      `apps/${entry.id}/${DESCRIPTION_FILE}`,
      path,
      legacyText(entry.title),
      legacyText(entry.description),
    );
    return reason ? [reason] : [];
  });
  if (collisions.length > 0)
    throw new Error(
      `${collisions.join('; ')}. From this version on, ${DESCRIPTION_FILE} holds an app's name and description. Move a file that holds something else elsewhere; where both hold texts, keep the right ones in ${DESCRIPTION_FILE} and remove title and description from that app in apps.json. Then run the same command again. apps.json was not changed.`,
    );
  const apps = manifest.apps.map((entry) => {
    if (!known(entry)) return entry;
    const { title, description, ...rest } = entry;
    const dir = appDir(root, entry.id);
    const file = `apps/${entry.id}/${DESCRIPTION_FILE}`;
    if (!existsSync(dir)) {
      result.notes.push(
        `apps/${entry.id} is missing, so its title ${JSON.stringify(title)} was not kept`,
      );
      return rest;
    }
    // Checked above: the same texts are already there.
    if (existsSync(join(dir, DESCRIPTION_FILE))) return rest;
    const lang = LANGUAGES.includes(entry.language) ? entry.language : 'en';
    const text = legacyText(description);
    writeDescription(dir, {
      lang,
      name: legacyText(title) ?? entry.id,
      ...(text === undefined ? {} : { description: text }),
    });
    result.changed.push(file);
    if (entry.language === AUTO)
      result.notes.push(
        `${file}: the app follows the browser's language, and its texts were taken as English (lang "en"). If they are German, set lang to "de"; then add the description in the other language as description_localized. pnpm run check lists what is missing.`,
      );
    return rest;
  });
  // The order and anything else in apps.json stay as they were.
  writeJson(appsFile(root), {
    ...manifest,
    schemaVersion: SCHEMA_VERSION,
    apps,
  });
  result.changed.push('apps.json');
  return result;
}
