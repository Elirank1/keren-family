// Validates the hiss analysis on the real avatar clips (adult synthetic voice):
// ס/צ words should come out sharp, ש/צ׳ words soft. Needs ffmpeg to decode mp3;
// skipped where ffmpeg is not installed.
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyzeSibilant, defaultVerdict, type SoundPosition } from '@/lib/sibilant';
import type { TargetSound } from '@/lib/types';

const PUB = join(__dirname, '..', '..', 'public');
const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;

function decode(file: string): Float32Array {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', join(PUB, file), '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 64 << 20 });
  const b = r.stdout as Buffer;
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}

describe.skipIf(!hasFfmpeg)('hiss analysis on the avatar clips', () => {
  const words = JSON.parse(readFileSync(join(PUB, '..', 'src/content/words.json'), 'utf8')) as { id: string; positions: SoundPosition[] }[];
  const pos = (key: string) => words.find((w) => `word:${w.id}` === key)?.positions;
  const manifest = JSON.parse(readFileSync(join(PUB, 'generated/voice/manifest.json'), 'utf8'));
  const clips = Object.values(manifest.clips as Record<string, { key: string; file: string; kind: string; sound?: TargetSound }>).filter(
    (c) => (c.kind === 'word' || c.kind === 'sound') && c.sound,
  );

  it('classifies sharp vs soft hisses', () => {
    const rows = clips.map((c) => {
      const a = analyzeSibilant(decode(c.file), 44100, c.sound!, pos(c.key));
      return { key: c.key, sound: c.sound!, a, v: defaultVerdict(a, c.sound!) };
    });
    const table = rows.map((r) => `${r.key.padEnd(22)} ${r.v.padEnd(8)} c=${r.a.centroidHz} p=${r.a.peakHz} f=${r.a.flatness} d=${r.a.durationMs}`).join('\n');
    console.log(table);
    const good = rows.filter((r) => r.v === 'good').length;
    const wrong = rows.filter((r) => r.v === 'like_s' || r.v === 'like_sh');
    console.log(`good ${good}/${rows.length}, wrong: ${wrong.map((w) => w.key).join(', ')}`);
    expect(rows.every((r) => r.a.found)).toBe(true);
    expect(good / rows.length).toBeGreaterThan(0.85);
    // Release gate for newly generated clips: no clip may land on the wrong
    // side (e.g. a צ׳ said as צ — "ציטה"). "unclear" is tolerated, "wrong" is not.
    expect(wrong.map((w) => w.key)).toEqual([]);
  }, 30000);

  it('catches a swap: a ש word judged as if it should be ס, and the other way round', () => {
    const swapped = clips
      .filter((c) => c.kind === 'word' && !c.key.startsWith('word:ch_')) // צ׳ words also contain ס/צ hisses
      .map((c) => {
        const as: TargetSound = c.sound === 's' || c.sound === 'ts' ? 'sh' : 's';
        const v = defaultVerdict(analyzeSibilant(decode(c.file), 44100, as, pos(c.key)), as);
        if (v === "good") console.log("passed swap:", c.key, JSON.stringify(analyzeSibilant(decode(c.file), 44100, as, pos(c.key))));
        return v;
      });
    const caught = swapped.filter((v) => v === 'like_s' || v === 'like_sh').length;
    const passed = swapped.filter((v) => v === 'good').length;
    console.log(`swap: caught ${caught}/${swapped.length}, wrongly passed ${passed}`);
    expect(caught / swapped.length).toBeGreaterThan(0.85);
    expect(passed).toBe(0);
  }, 30000);
});
