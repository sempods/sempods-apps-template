import {
  constants,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';

// The files published from apps/<id>/data/ when its owner opts in.
export const SHAPES_FILE = 'data/shapes.ttl';
export const EXAMPLES_FILE = 'data/examples.ttl';
export const CONTRACT_RESOURCES = [
  { file: SHAPES_FILE, role: 'validation', type: 'text/turtle' },
  { file: EXAMPLES_FILE, role: 'example', type: 'text/turtle' },
  { file: 'data/guidance.md', role: 'guidance', type: 'text/markdown' },
];

export function readContract(dir) {
  const data = join(dir, 'data');
  if (!lstatSync(data, { throwIfNoEntry: false })?.isDirectory())
    throw new Error(`${data} must be a directory containing the public data contract.`);
  const entries = readdirSync(data, { withFileTypes: true });
  const flag = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const files = {};
  for (const { file } of CONTRACT_RESOURCES) {
    const path = join(dir, file);
    const invalid = `${path} must be a non-empty regular file of the public data contract.`;
    if (!entries.some((entry) => entry.name === basename(file) && entry.isFile()))
      throw new Error(invalid);
    const bytes = readFileSync(path, { flag });
    if (!bytes.toString('utf8').trim()) throw new Error(invalid);
    files[file] = bytes;
  }
  return files;
}

export function publishContract(dir, out) {
  const files = readContract(dir);
  const destination = join(out, 'data');
  if (lstatSync(destination, { throwIfNoEntry: false })?.isSymbolicLink())
    throw new Error(`${destination} must be a directory in the built app.`);
  mkdirSync(destination, { recursive: true });
  for (const [file, bytes] of Object.entries(files)) {
    try {
      writeFileSync(join(out, file), bytes, { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      throw new Error(`The app already builds ${file}. Remove the duplicate from its public assets so the data contract can publish that file.`, { cause: error });
    }
  }
}
