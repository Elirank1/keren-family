import type { ComponentType } from 'react';
import { ArenaChamber, ArenaCore } from './arena';
import { GardenHabitat, GardenMeadow } from './garden';
import type { RendererProps } from './common';

// Manifests name renderers by id; only this map turns an id into code. A node
// can never reach a component the app does not ship (p89: render trust is an
// explicit list, not an arbitrary import).
export const RENDERERS: Record<string, ComponentType<RendererProps & { totalLevel?: number }>> = {
  'arena.core': ArenaCore,
  'arena.chamber': ArenaChamber,
  'garden.meadow': GardenMeadow,
  'garden.habitat': GardenHabitat,
};
