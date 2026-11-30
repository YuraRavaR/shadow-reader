// The app version: `const VERSION = 'X.Y.Z'` in src/shadow-reader.js, which must match package.json.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Reads the app version of the repo at `root`; throws if it's missing or differs from package.json.
 * @param {string} root
 * @returns {string}
 */
export function readVersion(root) {
  const src = readFileSync(join(root, 'src/shadow-reader.js'), 'utf8');
  const version = (src.match(/const VERSION = '([^']+)'/) || [])[1];
  if (!version) throw new Error('VERSION not found in src/shadow-reader.js');
  const pkgVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  if (pkgVersion !== version) throw new Error(`Version mismatch: src/shadow-reader.js has ${version}, package.json has ${pkgVersion}`);
  return version;
}
