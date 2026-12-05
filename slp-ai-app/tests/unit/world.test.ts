import { describe, expect, it } from 'vitest';
import { layoutWorld, overlaps } from '@/world/layout';
import { levelFor, recommendedPlace } from '@/world/state';
import { WORLDS } from '@/world';
import { RENDERERS } from '@/world/renderers/registry';
import type { PlaceState, WorldManifest } from '@/world/types';

describe('world layout engine', () => {
  for (const [child, manifest] of Object.entries(WORLDS)) {
    it(`${child}: places every node with no overlapping footprints`, () => {
      const placed = layoutWorld(manifest);
      expect(placed).toHaveLength(manifest.nodes.length);
      expect(overlaps(placed)).toEqual([]);
      expect(placed.find((n) => n.id === manifest.entry)?.position).toEqual([0, 0, 0]);
    });

    it(`${child}: one place per target sound, every renderer id is registered`, () => {
      const sounds = manifest.nodes.filter((n) => n.kind === 'place').map((n) => n.sound).sort();
      expect(sounds).toEqual(['ch', 's', 'sh', 'ts']);
      for (const n of manifest.nodes) expect(RENDERERS[n.renderer], n.renderer).toBeDefined();
    });
  }

  it('is deterministic', () => {
    expect(layoutWorld(WORLDS.lavi)).toEqual(layoutWorld(WORLDS.lavi));
  });

  it('pushes a crowded ring outward instead of overlapping', () => {
    const crowded: WorldManifest = {
      format: 'slp-world',
      schemaVersion: 1,
      id: 't',
      childId: 'lavi',
      name: 't',
      theme: 'arena',
      entry: 'hub',
      nodes: [
        { id: 'hub', kind: 'hub', renderer: 'arena.core', label: 'hub', radius: 1 },
        ...Array.from({ length: 12 }, (_, i) => ({
          id: `p${i}`,
          kind: 'place' as const,
          renderer: 'arena.chamber',
          label: `p${i}`,
          connectsTo: 'hub',
          radius: 2,
        })),
      ],
    };
    expect(overlaps(layoutWorld(crowded))).toEqual([]);
  });

  it('refuses a node that connects to a missing node', () => {
    const bad: WorldManifest = { ...WORLDS.niv, nodes: [...WORLDS.niv.nodes, { id: 'x', kind: 'place', renderer: 'garden.habitat', label: 'x', connectsTo: 'nope' }] };
    expect(() => layoutWorld(bad)).toThrow(/missing nope/);
  });
});

describe('progress levels', () => {
  it('front-loads early levels and caps at 5', () => {
    expect([0, 1, 2, 3, 4, 7, 10, 50].map(levelFor)).toEqual([0, 1, 2, 2, 3, 4, 5, 5]);
  });
});

describe('recommendedPlace: the world opens with a place already chosen', () => {
  const P = (sound: 's' | 'sh' | 'ts' | 'ch', o: Partial<PlaceState> = {}): PlaceState => ({
    sound,
    unlocked: true,
    focus: false,
    sessions: 0,
    level: 0,
    leveledUp: false,
    ...o,
  });
  it('a place that just levelled up wins', () => {
    expect(recommendedPlace([P('s', { focus: true }), P('sh', { leveledUp: true })])?.sound).toBe('sh');
  });
  it("then this week's focus", () => {
    expect(recommendedPlace([P('s', { sessions: 0 }), P('ts', { focus: true, sessions: 9 })])?.sound).toBe('ts');
  });
  it('else the unlocked sound practised least', () => {
    expect(recommendedPlace([P('s', { sessions: 4 }), P('sh', { sessions: 1 }), P('ch', { sessions: 0, unlocked: false })])?.sound).toBe('sh');
  });
  it('nothing unlocked: nothing chosen', () => {
    expect(recommendedPlace([P('s', { unlocked: false })])).toBeUndefined();
  });
});
