import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { ifPresent } from './json.mjs';

// The files published from apps/<id>/data/ when its owner opts in.
export const SHAPES_FILE = 'data/shapes.ttl';
export const EXAMPLES_FILE = 'data/examples.ttl';
export const CONTRACT_RESOURCES = [
  { file: SHAPES_FILE, role: 'validation', type: 'text/turtle' },
  { file: EXAMPLES_FILE, role: 'example', type: 'text/turtle' },
  { file: 'data/guidance.md', role: 'guidance', type: 'text/markdown' },
];

function readArtifact(path) {
  const reason = `${path} must be a non-empty regular file of the public data contract.`;
  const flags = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0);
  const fd = ifPresent(() => openSync(path, flags));
  if (fd === undefined) throw new Error(reason);
  try {
    const opened = fstatSync(fd);
    // Also check the directory entry on systems without O_NOFOLLOW.
    const entry = lstatSync(path);
    if (!entry.isFile() || entry.dev !== opened.dev || entry.ino !== opened.ino)
      throw new Error(reason);
    // Read the measured file through its descriptor. An in-place edit or
    // truncation during the read must not publish a partial artifact.
    const changed = `${path} changed while reading the public data contract. Try again.`;
    const bytes = Buffer.alloc(opened.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (count === 0) throw new Error(changed);
      offset += count;
    }
    const after = fstatSync(fd);
    if (opened.size !== after.size || opened.mtimeMs !== after.mtimeMs || opened.ctimeMs !== after.ctimeMs)
      throw new Error(changed);
    if (!bytes.toString('utf8').trim()) throw new Error(reason);
    return bytes;
  } finally {
    closeSync(fd);
  }
}

export function readContract(dir) {
  if (!lstatSync(join(dir, 'data'), { throwIfNoEntry: false })?.isDirectory())
    throw new Error(`${dir}/data must be a directory containing the public data contract.`);
  return Object.fromEntries(CONTRACT_RESOURCES.map(({ file }) => [file, readArtifact(join(dir, file))]));
}

export function publishContract(dir, out) {
  const files = readContract(dir);
  const destination = join(out, 'data');
  if (lstatSync(destination, { throwIfNoEntry: false })?.isSymbolicLink())
    throw new Error(`${destination} must be a directory in the built app.`);
  mkdirSync(destination, { recursive: true });
  // Publish exactly the bytes read and checked. An existing public/ asset
  // at the same path makes exclusive creation fail.
  for (const [file, bytes] of Object.entries(files))
    writeFileSync(join(out, file), bytes, { flag: 'wx' });
}
