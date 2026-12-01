// Ash: Survive the Long Night — make.fun entry hand-in program.
// Competition: best-survival-game-20261130-2200 (Make the best survival game).
//
// This program does not generate the game. The game is finished static files
// in game/ beside this file (game/index.html, a single self-contained page
// with no network requests). The program's one job is the hand-in:
//   1. copy game/ and screenshots/ from this repository into the output
//      directory (/output in the grader; MAKEFUN_OUTPUT_DIR elsewhere),
//   2. write dossier.json there with buildDossier from the vendored
//      make.fun library (vendor/makefun-game.ts, the kit's copy, unchanged).
// Output is deterministic: the copies are byte copies of fixed files and
// buildDossier writes canonical bytes from them, so two runs over the same
// repository write the same bytes. No timestamps, no randomness, no network.
// Node.js standard library only, plus the one vendored import below.

import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

// The scorer's own caps, the same values the kit's starter hands to
// buildDossier: only text_max_bytes shapes the dossier's bytes; the rest
// make this program refuse an entry the scorer would refuse anyway (more
// than 4 screenshots or one over 256 KiB; more than 993 files or 48 MiB
// under game/; a path under game/ over 1000 bytes).
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/**
 * Remove everything inside `dir` without removing `dir` itself. The output
 * directory is a mount point in the grader, so deleting and recreating it
 * would fail; clearing its contents also guarantees a rerun cannot inherit
 * stale files from an earlier hand-in, which keeps the two grader runs
 * byte-identical.
 */
function clearContents(dir: string): void {
  for (const name of readdirSync(dir)) {
    rmSync(join(dir, name), { recursive: true, force: true });
  }
}

/**
 * Copy the directory `from` to `to`, then walk the copy and restore normal
 * permissions. The repository is mounted read-only in the grader and cpSync
 * carries the source permission bits across, so without this the copied
 * files would stay read-only in the output. Files become 0644 and
 * directories 0755, deterministically, whatever the source modes were.
 */
function copyTree(from: string, to: string): void {
  cpSync(from, to, { recursive: true });
  const stack: string[] = [to];
  while (stack.length > 0) {
    const current = stack.pop()!;
    const stat = lstatSync(current);
    if (stat.isDirectory()) {
      chmodSync(current, 0o755);
      for (const name of readdirSync(current)) stack.push(join(current, name));
    } else if (stat.isFile()) {
      chmodSync(current, 0o644);
    }
  }
}

// ---- the hand-in itself ----

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const gameSource = join(here, 'game');
const shotsSource = join(here, 'screenshots');
if (!existsSync(join(gameSource, 'index.html'))) {
  console.error('main.ts: game/index.html is missing beside main.ts; nothing to hand in');
  process.exit(1);
}
if (!existsSync(shotsSource)) {
  console.error('main.ts: screenshots/ is missing beside main.ts; nothing to hand in');
  process.exit(1);
}

// The output directory itself is never removed (it is a mount point in the
// grader); it is created when absent and emptied when present.
mkdirSync(out, { recursive: true });
clearContents(out);

copyTree(gameSource, join(out, 'game'));
copyTree(shotsSource, join(out, 'screenshots'));

// buildDossier reads the copies back from the output directory and writes
// the canonical dossier bytes for exactly those files; if it refuses the
// entry (a cap exceeded, a screenshot that is not a PNG or JPEG, ...) it
// throws and this program exits nonzero with its message, like the starter.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, CAPS));
