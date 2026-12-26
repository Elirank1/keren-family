import { repo } from '@/db/repo';
import { buildAlbum, type Album } from '@/lib/stickers';
import type { ChildId } from '@/lib/types';

// The album is derived on the fly from the sessions store (sibling sessions
// included), so it needs no table of its own.
export async function loadAlbum(childId: ChildId): Promise<Album> {
  return buildAlbum(childId, await repo.getAllSessions());
}

// A small, stable tilt per sticker so a page looks hand-stuck, not printed.
export const tiltFor = (ordinal: number) => ((ordinal * 37) % 9) - 4;

// How many stickers the child has already looked at in the album, so the
// world's album button can glow when a new one is waiting. UI-only state.
const SEEN_KEY = (childId: ChildId) => `slp.album.seen.${childId}`;

export function albumSeen(childId: ChildId): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY(childId)) ?? 0) || 0;
  } catch {
    return 0;
  }
}

export function markAlbumSeen(childId: ChildId, total: number): void {
  try {
    localStorage.setItem(SEEN_KEY(childId), String(total));
  } catch {
    /* private mode: the badge just keeps glowing, harmless */
  }
}
