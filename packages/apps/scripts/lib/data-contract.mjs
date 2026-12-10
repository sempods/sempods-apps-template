import { constants, copyFileSync, lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// The files published from apps/<id>/data/ when its owner opts in.
export const CONTRACT_RESOURCES = [
  { file: 'data/shapes.ttl', role: 'validation', type: 'text/turtle' },
  { file: 'data/examples.ttl', role: 'example', type: 'text/turtle' },
  { file: 'data/guidance.md', role: 'guidance', type: 'text/markdown' },
];

export function requireContract(dir) {
  if (!lstatSync(join(dir, 'data'), { throwIfNoEntry: false })?.isDirectory())
    throw new Error(`${dir}/data must be a directory containing the public data contract.`);
  for (const { file } of CONTRACT_RESOURCES) {
    const path = join(dir, file);
    if (
      !lstatSync(path, { throwIfNoEntry: false })?.isFile() ||
      !readFileSync(path, 'utf8').trim()
    )
      throw new Error(`${path} must be a non-empty regular file of the public data contract.`);
  }
}

export function publishContract(dir, out) {
  requireContract(dir);
  const destination = join(out, 'data');
  if (lstatSync(destination, { throwIfNoEntry: false })?.isSymbolicLink())
    throw new Error(`${destination} must be a directory in the built app.`);
  mkdirSync(destination, { recursive: true });
  for (const { file } of CONTRACT_RESOURCES) {
    // A public/ asset with the same path must not be overwritten.
    copyFileSync(join(dir, file), join(out, file), constants.COPYFILE_EXCL);
  }
}
