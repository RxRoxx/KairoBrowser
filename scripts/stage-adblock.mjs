import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'node_modules');
const target = path.join(root, 'vendor', 'node_modules');
const packages = [
  '@ghostery/adblocker',
  '@ghostery/adblocker-content',
  '@ghostery/adblocker-electron',
  '@ghostery/adblocker-electron-preload',
  '@ghostery/adblocker-extended-selectors',
  '@ghostery/url-parser',
  '@remusao/guess-url-type',
  '@remusao/small',
  '@remusao/smaz',
  '@remusao/smaz-compress',
  '@remusao/smaz-decompress',
  '@remusao/trie',
  'tldts-core',
  'tldts-experimental',
];

fs.rmSync(target, { recursive: true, force: true });
for (const name of packages) {
  const from = path.join(source, name);
  const to = path.join(target, name);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true, dereference: true });
}
