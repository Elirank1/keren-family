import lavi from './manifests/lavi.json';
import niv from './manifests/niv.json';
import type { WorldManifest } from './types';
import type { ChildId } from '@/lib/types';

export const WORLDS: Record<ChildId, WorldManifest> = {
  lavi: lavi as WorldManifest,
  niv: niv as WorldManifest,
};
