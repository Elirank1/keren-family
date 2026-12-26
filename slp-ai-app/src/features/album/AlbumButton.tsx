import { Link } from 'react-router-dom';
import { useAsync } from '@/lib/useAsync';
import type { ChildId } from '@/lib/types';
import { albumSeen, loadAlbum } from './album-data';

// The way into the sticker album from the child's world: a big album icon with
// his own sticker count. The badge pulses when a sticker he has not looked at
// yet is waiting.
export function AlbumButton({ childId, className = '' }: { childId: ChildId; className?: string }) {
  const { data: album } = useAsync(() => loadAlbum(childId), [childId]);
  const arena = childId === 'lavi';
  const total = album?.total ?? 0;
  const fresh = !!album && total > albumSeen(childId);
  return (
    <Link
      to={`/${childId}/album`}
      data-testid="world-album"
      data-count={total}
      aria-label={`אלבום המדבקות, ${total} מדבקות`}
      className={`relative inline-flex h-12 w-12 items-center justify-center rounded-2xl text-2xl backdrop-blur transition active:scale-95 ${
        arena ? 'bg-slate-950/60 ring-1 ring-amber-300/40 hover:bg-slate-900/70' : 'bg-white/80 shadow-md ring-2 ring-amber-300 hover:bg-white'
      } ${className}`}
    >
      <span aria-hidden="true">📒</span>
      <span
        className={`absolute -left-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-black shadow ${
          arena ? 'bg-amber-400 text-slate-900' : 'bg-rose-500 text-white'
        } ${fresh ? 'album-badge-new' : ''}`}
        aria-hidden="true"
        data-testid="world-album-count"
      >
        {total}
      </span>
    </Link>
  );
}
