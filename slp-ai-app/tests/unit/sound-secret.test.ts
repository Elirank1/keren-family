import { describe, expect, it } from 'vitest';
import { lessonFor } from '@/avatar/tongue/SoundSecret';
import { POSES, tonguePoints, airPath, smoothClosed } from '@/avatar/tongue/geometry';
import type { ChildId, TargetSound } from '@/lib/types';

const SOUNDS: TargetSound[] = ['s', 'sh', 'ts', 'ch'];
const CHILDREN: ChildId[] = ['lavi', 'niv'];

describe('sound secret lessons', () => {
  for (const sound of SOUNDS)
    for (const child of CHILDREN)
      it(`${child}/${sound}: every step is drawable and ends with air`, () => {
        const steps = lessonFor(child, sound);
        expect(steps.length).toBeGreaterThanOrEqual(2);
        for (const st of steps) {
          expect(POSES).toHaveProperty(st.pose);
          if (st.release) expect(POSES).toHaveProperty(st.release);
          expect(st.title.length).toBeGreaterThan(2);
          // Readers get an explanation; pre-readers get a short title only.
          if (child === 'lavi') expect(st.text?.length ?? 0).toBeGreaterThan(5);
        }
        expect(steps.some((st) => st.air && st.hiss)).toBe(true);
      });

  it('geometry produces finite paths for every pose', () => {
    for (const p of Object.values(POSES)) {
      expect(smoothClosed(tonguePoints(p))).not.toMatch(/NaN/);
      expect(airPath(p)).not.toMatch(/NaN/);
    }
  });

  it('/s/ keeps the tongue tip behind the teeth; the "oops" pose puts it between them', () => {
    expect(POSES.s.tipX).toBeGreaterThan(115); // behind the upper incisor (x≈103–115)
    expect(POSES.oops.tipX).toBeLessThan(100);
  });
});
