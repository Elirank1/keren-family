#!/usr/bin/env node
// Faster versions of the guidance lines for the older child (Lavi, 7.5): the
// same clip at 1.2× speed with the pitch kept (ffmpeg atempo). Pronunciation
// models (sounds, words, sentences) and Niv's lines are never sped up.
// Idempotent: a fast file is remade only when its source clip changed.
// Usage: node scripts/media-pipeline/make-fast.mjs [--tempo 1.2]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PUBLIC = join(ROOT, 'public');
const MANIFEST = join(PUBLIC, 'generated', 'voice', 'manifest.json');

export function makeFast({ tempo = 1.2 } = {}) {
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) {
    console.warn('make-fast: ffmpeg not found, skipped');
    return 0;
  }
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  let made = 0;
  for (const clip of Object.values(manifest.clips)) {
    if (clip.kind !== 'line' || clip.key.includes('tip_niv_')) continue;
    const src = join(PUBLIC, clip.file);
    if (!existsSync(src)) continue;
    const fastFile = clip.file.replace(/\.(mp3|wav)$/, '-fast.mp3');
    const tag = `${clip.hash ?? clip.file}@${tempo}`;
    if (clip.fastFile === fastFile && clip.fastOf === tag && existsSync(join(PUBLIC, fastFile))) continue;
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-af', `atempo=${tempo}`, '-ac', '1', '-ar', '24000', '-b:a', '64k', join(PUBLIC, fastFile)]);
    if (r.status !== 0) {
      console.error(`  ✗ ${clip.key}`);
      continue;
    }
    clip.fastFile = fastFile;
    clip.fastOf = tag;
    made++;
  }
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`✓ make-fast: ${made} fast line clips (×${tempo})`);
  return made;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const i = process.argv.indexOf('--tempo');
  makeFast({ tempo: i > 0 ? Number(process.argv[i + 1]) : 1.2 });
}
