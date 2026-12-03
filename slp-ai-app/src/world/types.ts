import type { ChildId, TargetSound } from '@/lib/types';

// A world manifest is the SLP-AI analogue of a p89 complex (hsc.json): a flat
// list of nodes that reference renderers by id. The layout engine places them;
// nobody hand-writes coordinates. Content stays declarative and data-only.
export interface WorldManifest {
  format: 'slp-world';
  schemaVersion: 1;
  id: string;
  childId: ChildId;
  name: string;
  theme: 'arena' | 'garden';
  entry: string; // node the camera starts on
  nodes: WorldNode[];
}

export interface WorldNode {
  id: string;
  kind: 'hub' | 'place';
  renderer: string; // key into the renderer registry
  label: string;
  sound?: TargetSound; // a place is anchored to exactly one target sound
  connectsTo?: string; // "this place is reached from that node"
  radius?: number; // footprint radius in metres (layout uses it for clearance)
  config?: Record<string, unknown>; // per-instance renderer config (like node.definition.config)
}

export interface PlacedNode extends WorldNode {
  position: [number, number, number];
  angle: number; // facing angle back towards its parent, radians
}

// What the world reflects: progress lives in the place, not in a separate screen.
export interface PlaceState {
  sound: TargetSound;
  unlocked: boolean;
  focus: boolean;
  sessions: number; // completed sessions for this sound
  level: number; // 0..MAX_LEVEL
  leveledUp: boolean; // level rose since the child last saw the world
}

export const MAX_LEVEL = 5;
