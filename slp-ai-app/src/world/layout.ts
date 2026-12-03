import type { PlacedNode, WorldManifest, WorldNode } from './types';

const CLEARANCE = 3; // metres between footprints, same spirit as p89's ~3 m rule
const DEFAULT_RADIUS = 2.5;

// Deterministic layout: the hub sits at the origin; children of a node are
// spread evenly on a ring around it, the ring pushed outward until no two
// footprints (circles) overlap. Pure, so it is unit-testable and stable across
// renders and devices.
export function layoutWorld(manifest: WorldManifest): PlacedNode[] {
  const byId = new Map(manifest.nodes.map((n) => [n.id, n]));
  const placed = new Map<string, PlacedNode>();
  const r = (n: WorldNode) => n.radius ?? DEFAULT_RADIUS;

  const roots = manifest.nodes.filter((n) => !n.connectsTo);
  if (roots.length !== 1) {
    throw new Error(`world ${manifest.id}: expected exactly one root node, got ${roots.length}`);
  }
  for (const n of manifest.nodes) {
    if (n.connectsTo && !byId.has(n.connectsTo)) {
      throw new Error(`world ${manifest.id}: node ${n.id} connects to missing ${n.connectsTo}`);
    }
  }

  const root = roots[0]!;
  placed.set(root.id, { ...root, position: [0, 0, 0], angle: 0 });

  const queue = [root];
  while (queue.length) {
    const parent = queue.shift()!;
    const p = placed.get(parent.id)!;
    const kids = manifest.nodes.filter((n) => n.connectsTo === parent.id);
    if (!kids.length) continue;

    // Ring radius: far enough from the parent, and far enough that neighbours
    // on the ring (chord length) do not touch.
    const maxKid = Math.max(...kids.map(r));
    const fromParent = r(parent) + maxKid + CLEARANCE;
    const step = (2 * Math.PI) / kids.length;
    const chordNeeded = 2 * maxKid + CLEARANCE;
    const fromChord = kids.length > 1 ? chordNeeded / (2 * Math.sin(step / 2)) : 0;
    const ring = Math.max(fromParent, fromChord);

    // Start in front of the camera (towards +z) and go around, so the first
    // listed place is the one nearest the viewer.
    kids.forEach((kid, i) => {
      const a = Math.PI / 2 + i * step;
      const x = p.position[0] + ring * Math.cos(a);
      const z = p.position[2] + ring * Math.sin(a);
      placed.set(kid.id, {
        ...kid,
        position: [round(x), 0, round(z)],
        angle: Math.atan2(p.position[0] - x, p.position[2] - z),
      });
      queue.push(kid);
    });
  }

  return manifest.nodes.map((n) => {
    const out = placed.get(n.id);
    if (!out) throw new Error(`world ${manifest.id}: node ${n.id} is unreachable from the root`);
    return out;
  });
}

// Pairs of nodes whose footprints overlap (should always be empty).
export function overlaps(nodes: PlacedNode[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i]!;
      const b = nodes[j]!;
      const d = Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]);
      if (d < (a.radius ?? DEFAULT_RADIUS) + (b.radius ?? DEFAULT_RADIUS)) out.push([a.id, b.id]);
    }
  }
  return out;
}

const round = (v: number) => Math.round(v * 1000) / 1000;
