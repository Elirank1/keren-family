import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAsync } from '@/lib/useAsync';
import { Spinner } from '@/components/ui';
import { playClip } from '@/lib/media';
import { paceForChild, setVoicePace } from '@/voice/voice';
import { STICKERS_PER_PAGE, remainingText, type AlbumPage, type EarnedSticker } from '@/lib/stickers';
import type { ChildId } from '@/lib/types';
import { StickerView } from './StickerView';
import { loadAlbum, markAlbumSeen, tiltFor } from './album-data';

// The child's own sticker album. One page at a time: six slots, the stickers
// he has earned (one per finished practice), soft outlines for the ones still
// to come, and the page's golden sticker once the page is full.
// Lavi's version reads; Niv's works without reading: big stickers, arrows and
// emoji, a sound when a sticker is tapped. Each child only ever sees his own.
export default function AlbumScreen({ childId }: { childId: ChildId }) {
  useEffect(() => setVoicePace(paceForChild(childId)), [childId]);
  const navigate = useNavigate();
  const arena = childId === 'lavi';
  const { data: album, loading } = useAsync(() => loadAlbum(childId), [childId]);
  const [pageIndex, setPageIndex] = useState<number | null>(null);
  const [wiggle, setWiggle] = useState<number | null>(null);

  useEffect(() => {
    if (album) markAlbumSeen(childId, album.total);
  }, [album, childId]);

  if (loading || !album) return <Spinner />;

  const index = Math.min(pageIndex ?? album.currentPage, album.pages.length - 1);
  const page = album.pages[index]!;
  const canPrev = index > 0;
  const canNext = index < album.pages.length - 1;
  const go = (to: number) => {
    setPageIndex(to);
    playClip('sfx_quiet_wave');
  };
  const tap = (s: EarnedSticker) => {
    setWiggle(null);
    requestAnimationFrame(() => setWiggle(s.ordinal));
    playClip('sfx_star_collect');
  };

  return (
    <main
      dir="rtl"
      data-testid={`album-${childId}`}
      className={`relative mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] ${
        arena ? 'stage-arena text-white' : 'stage-garden text-slate-900'
      }`}
    >
      <header className="flex items-center justify-between gap-2">
        <button
          onClick={() => navigate(`/${childId}/today`)}
          data-testid="album-back"
          aria-label={arena ? 'חזרה לזירה' : 'חזרה לגן'}
          className={`inline-flex min-h-12 min-w-12 items-center justify-center gap-1 rounded-2xl px-3 text-lg font-bold transition active:scale-95 ${
            arena ? 'bg-white/10 text-slate-100 ring-1 ring-white/15' : 'bg-white/85 text-emerald-800 shadow-md'
          }`}
        >
          {arena ? '→ לזירה' : <span className="text-2xl" aria-hidden="true">🏡</span>}
        </button>
        <h1 className={`text-2xl font-black ${arena ? '' : 'text-emerald-800'}`}>
          {arena ? 'האלבום שלי 📒' : <span aria-label="האלבום שלי">📒</span>}
        </h1>
        <span
          className={`inline-flex min-h-12 items-center gap-1 rounded-2xl px-3 text-lg font-black ${
            arena ? 'bg-white/10 text-amber-300 ring-1 ring-white/15' : 'bg-white/85 text-amber-600 shadow-md'
          }`}
          data-testid="album-total"
          aria-label={`${album.total} מדבקות`}
        >
          <span aria-hidden="true">{arena ? '🎖️' : '⭐'}</span>
          {album.total}
        </span>
      </header>

      <Page page={page} childId={childId} wiggle={wiggle} onTap={tap} />

      <nav className="mt-auto flex items-center gap-3" aria-label="דפי האלבום">
        <PageButton
          testId="album-prev"
          arena={arena}
          disabled={!canPrev}
          onClick={() => go(index - 1)}
          label="לדף הקודם"
          text={arena ? '→ הקודם' : '→'}
        />
        <div className="flex flex-1 flex-wrap items-center justify-center gap-1.5" aria-hidden="true">
          {album.pages.length <= 10 ? (
            album.pages.map((p) => (
              <span
                key={p.index}
                className={`h-3 rounded-full transition-all ${p.index === index ? 'w-6' : 'w-3'} ${
                  p.complete ? 'bg-amber-400' : arena ? (p.index === index ? 'bg-cyan-300' : 'bg-white/25') : p.index === index ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              />
            ))
          ) : (
            <span className="text-base font-black" dir="ltr">
              {index + 1} / {album.pages.length}
            </span>
          )}
        </div>
        <PageButton
          testId="album-next"
          arena={arena}
          disabled={!canNext}
          onClick={() => go(index + 1)}
          label="לדף הבא"
          text={arena ? 'הבא ←' : '←'}
        />
      </nav>
    </main>
  );
}

function Page({
  page,
  childId,
  wiggle,
  onTap,
}: {
  page: AlbumPage;
  childId: ChildId;
  wiggle: number | null;
  onTap: (s: EarnedSticker) => void;
}) {
  const arena = childId === 'lavi';
  const nextSlot = page.slots.findIndex((s) => !s);
  return (
    <section
      key={page.index}
      data-testid="album-page"
      data-page={page.index}
      data-complete={page.complete}
      aria-label={`דף ${page.index + 1}: ${page.title}`}
      className={`route-enter flex flex-col gap-3 rounded-[2rem] p-4 ${
        arena ? 'bg-slate-900/75 ring-1 ring-white/10' : 'bg-white/85 shadow-xl ring-4 ring-amber-200/70'
      }`}
    >
      <div className="flex items-center gap-3">
        <span className={`text-4xl leading-none ${arena ? '' : 'text-5xl'}`} aria-hidden="true">
          {page.emoji}
        </span>
        <div className="flex-1">
          {arena && <p className="text-sm font-bold text-slate-400">דף {page.index + 1}</p>}
          <h2 className={`font-black leading-tight ${arena ? 'text-xl' : 'text-lg text-emerald-800'}`}>{page.title}</h2>
        </div>
        {/* The page's golden sticker: a faded preview until the page is full. */}
        <div className="flex flex-col items-center" data-testid="album-golden" data-earned={page.complete}>
          <StickerView sticker={page.golden} size={arena ? 60 : 68} tilt={-6} locked={!page.complete} />
          {arena && (
            <span className={`mt-1 text-xs font-black ${page.complete ? 'text-amber-300' : 'text-slate-500'}`}>
              {page.complete ? page.golden.label : 'מדבקת זהב'}
            </span>
          )}
        </div>
      </div>

      <ul className="grid grid-cols-3 gap-3" aria-label="מדבקות">
        {page.slots.map((s, j) =>
          s ? (
            <li key={j}>
              <button
                onClick={() => onTap(s)}
                data-testid="album-sticker"
                data-earned="true"
                data-sticker={s.id}
                aria-label={s.label}
                className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-3xl transition active:scale-95"
              >
                <StickerView
                  sticker={s}
                  size={arena ? 68 : 84}
                  tilt={tiltFor(s.ordinal)}
                  className={wiggle === s.ordinal ? 'sticker-wiggle' : ''}
                />
                {arena && <span className="text-xs font-bold text-slate-300">{s.label}</span>}
              </button>
            </li>
          ) : (
            <li key={j}>
              <div
                data-testid="album-sticker"
                data-earned="false"
                role="img"
                aria-label="מקום למדבקה"
                className={`flex aspect-square w-full items-center justify-center rounded-3xl border-[3px] border-dashed ${
                  arena ? 'border-white/20 bg-white/[0.03] text-white/30' : 'border-amber-300/80 bg-amber-50/70 text-amber-300'
                } ${j === nextSlot ? 'sticker-next' : ''}`}
              >
                <span className="text-3xl font-black" aria-hidden="true">
                  {j === nextSlot ? '+' : ''}
                </span>
              </div>
            </li>
          ),
        )}
      </ul>

      <p
        className={`text-center font-black ${arena ? 'text-lg text-amber-300' : 'text-xl text-amber-600'}`}
        data-testid="album-remaining"
        aria-live="polite"
      >
        {page.complete ? (
          <>
            {remainingText(0)} <span aria-hidden="true">{page.golden.emoji}</span>
          </>
        ) : (
          <>
            {remainingText(page.remaining)}
            {/* Pre-reader cue: one little outline per sticker still to come. */}
            {!arena && (
              <span className="mr-2 inline-flex gap-1 align-middle" aria-hidden="true">
                {Array.from({ length: Math.min(page.remaining, STICKERS_PER_PAGE) }, (_, i) => (
                  <span key={i} className="inline-block h-3 w-3 rounded-full border-2 border-amber-400" />
                ))}
              </span>
            )}
          </>
        )}
      </p>
    </section>
  );
}

function PageButton({
  testId,
  arena,
  disabled,
  onClick,
  label,
  text,
}: {
  testId: string;
  arena: boolean;
  disabled: boolean;
  onClick: () => void;
  label: string;
  text: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      aria-label={label}
      className={`inline-flex min-h-14 min-w-14 items-center justify-center rounded-2xl px-4 text-xl font-black shadow-lg transition active:scale-95 disabled:opacity-30 disabled:shadow-none ${
        arena ? 'bg-gradient-to-l from-indigo-500 to-cyan-500 text-white' : 'bg-emerald-400 text-3xl text-white'
      }`}
    >
      {text}
    </button>
  );
}
