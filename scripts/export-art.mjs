// Exports every art-src/**/*.aseprite file to client/art/<name>.png + .json using Aseprite's command line.
// A layer named "Armor" is exported on its own as <name>.armor.png/.json (and left out of the base sheet).
//
// Usage: npm run art            (all files)
//        npm run art skeleton   (only files whose name contains "skeleton")
// Finds Aseprite in the usual install folders; set ASEPRITE=/path/to/aseprite if yours is elsewhere.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'art-src'), OUT = join(root, 'client', 'art');
const filter = (process.argv[2] || '').toLowerCase();

const candidates = [
  process.env.ASEPRITE,
  'C:\\Program Files\\Aseprite\\Aseprite.exe',
  'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Aseprite\\Aseprite.exe',
  'C:\\Program Files\\Steam\\steamapps\\common\\Aseprite\\Aseprite.exe',
  '/Applications/Aseprite.app/Contents/MacOS/aseprite',
  `${process.env.HOME}/Library/Application Support/Steam/steamapps/common/Aseprite/Aseprite.app/Contents/MacOS/aseprite`,
].filter(Boolean);
const aseprite = candidates.find(p => existsSync(p)) || 'aseprite';

const walk = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = existsSync(SRC) ? walk(SRC).filter(f => /\.(aseprite|ase)$/i.test(f) && basename(f).toLowerCase().includes(filter)) : [];
if (!files.length) { console.log(`No .aseprite files${filter ? ` matching "${filter}"` : ''} in art-src/.`); process.exit(0); }
mkdirSync(OUT, { recursive: true });

const run = args => execFileSync(aseprite, ['-b', ...args], { encoding: 'utf8' });
const sheetArgs = name => ['--sheet', join(OUT, `${name}.png`), '--data', join(OUT, `${name}.json`), '--format', 'json-array',
  '--list-tags', '--list-slices', '--sheet-type', 'rows', '--filename-format', '{title} {frame}'];

let ok = 0;
for (const file of files) {
  const name = basename(file).replace(/\.(aseprite|ase)$/i, '').toLowerCase();
  try {
    const layers = run(['--list-layers', file]).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const armor = layers.find(l => l.toLowerCase() === 'armor');
    if (armor) {
      run(['--ignore-layer', armor, file, ...sheetArgs(name)]);
      run(['--layer', armor, file, ...sheetArgs(`${name}.armor`)]);
      console.log(`✓ ${name} (+ armor layer)`);
    } else {
      run([file, ...sheetArgs(name)]);
      console.log(`✓ ${name}`);
    }
    ok++;
  } catch (e) {
    console.error(`✗ ${name}: ${e.message.split('\n')[0]}`);
    if (e.code === 'ENOENT') { console.error(`Aseprite not found. Set ASEPRITE to its path, e.g. set ASEPRITE="C:\\Program Files\\Aseprite\\Aseprite.exe"`); process.exit(1); }
  }
}
console.log(`\nExported ${ok} of ${files.length} file(s) to client/art/. Run "npm run dev:client" to see them in the game.`);
