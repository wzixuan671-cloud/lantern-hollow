// Lantern Hollow — make.fun entry program (Node 22, standard library only).
// Copies the playable game/ and its screenshots/ into the output folder,
// then writes dossier.json with the official vendor library. The output is
// byte-for-byte deterministic: sorted walks, no timestamps, no randomness.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  const entries = readdirSync(from, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const src = join(from, entry.name);
    const dst = join(to, entry.name);
    if (entry.isDirectory()) copyTree(src, dst);
    else if (entry.isFile()) cpSync(src, dst);
  }
}

function main(): void {
  mkdirSync(outputDir, { recursive: true });
  for (const folder of ['game', 'screenshots']) {
    const target = join(outputDir, folder);
    if (existsSync(target)) rmSync(target, { recursive: true, force: true });
    copyTree(join(here, folder), target);
  }
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  // One calm line for the grader log; the bytes above are what count.
  console.log('Lantern Hollow: game, screenshots and dossier.json written to ' + outputDir);
}

main();
