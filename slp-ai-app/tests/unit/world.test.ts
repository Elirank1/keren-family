import { describe, expect, it } from 'vitest';
import { layoutWorld, overlaps } from '@/world/layout';
import { levelFor } from '@/world/state';
import { WORLDS } from '@/world';
import { RENDERERS } from '@/world/renderers/registry';
import type { WorldManifest } from '@/world/types';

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
