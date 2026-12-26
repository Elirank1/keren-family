import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { paceForChild, setVoicePace } from '@/voice/voice';
import { useNavigate } from 'react-router-dom';
import { useAsync } from '@/lib/useAsync';
import { buildAndSaveMission } from '@/lib/mission-service';
import { getMissionMeta } from '@/content';
import { playClip } from '@/lib/media';
import { Spinner } from '@/components/ui';
import { BackHome } from '@/components/BackHome';
import { MuteToggle } from '@/components/MuteToggle';
import { SoundBadge, soundDisplayName } from '@/components/SoundBadge';
import LaviToday from '@/features/missions/LaviToday';
import NivToday from '@/features/missions/NivToday';
import type { ChildId, TargetSound } from '@/lib/types';
import { WORLDS } from './index';
import { loadWorldState, markWorldSeen, recommendedPlace } from './state';
import { hasWebGL, prefersReducedMotion } from './webgl';
import { MAX_LEVEL, type PlaceState } from './types';
import { SecretButton } from '@/avatar/tongue/SoundSecret';
import { AlbumButton } from '@/features/album/AlbumButton';

// three.js + the scene live in their own chunk, fetched only when a child
// opens their world (and precached by the service worker for offline use).
const WorldScene = lazy(() => import('./WorldScene'));

const SELECT_SFX: Record<TargetSound, string> = {
  s: 'sfx_air_power',
  sh: 'sfx_quiet_wave',
  ts: 'sfx_spark',
  ch: 'sfx_burst',
};

export default function ChildWorld({ childId }: { childId: ChildId }) {
  useEffect(() => setVoicePace(paceForChild(childId)), [childId]);
  // No WebGL (old device, blocked GPU): the classic screen, same missions.
  if (!hasWebGL()) return childId === 'lavi' ? <LaviToday /> : <NivToday />;
  return (
    <SceneBoundary fallback={childId === 'lavi' ? <LaviToday /> : <NivToday />}>
      <WorldScreen key={childId} childId={childId} />
    </SceneBoundary>
  );
}

function WorldScreen({ childId }: { childId: ChildId }) {
  const navigate = useNavigate();
  const manifest = WORLDS[childId];
  const arena = manifest.theme === 'arena';
  const [selected, setSelected] = useState<TargetSound | undefined>();
  const [busy, setBusy] = useState(false);
  const [reduced] = useState(prefersReducedMotion);
  const { data: places, loading } = useAsync(() => loadWorldState(childId), [childId]);

  // A level that rose since the last visit: fly there and celebrate once.
  useEffect(() => {
    if (!places) return;
    const up = places.find((p) => p.leveledUp && p.unlocked);
    if (up) playClip('sfx_star_collect');
    // Arrive with a place already chosen: one tap on start, or pick another.
    setSelected((cur) => cur ?? recommendedPlace(places)?.sound);
    markWorldSeen(childId, places);
  }, [places, childId]);

  if (loading || !places) return <Spinner />;

  const visible = arena ? places : places.filter((p) => p.unlocked);
  const current = places.find((p) => p.sound === selected);

  const select = (sound: TargetSound) => {
    const p = places.find((x) => x.sound === sound);
    if (!p?.unlocked) return;
    setSelected(sound);
    playClip(SELECT_SFX[sound]);
  };

  const start = async () => {
    if (!selected || busy) return;
    setBusy(true);
    playClip('sfx_portal_open');
    const mission = await buildAndSaveMission(childId, selected);
    navigate(`/practice/${childId}/${mission.id}`);
  };

  return (
    <main
      dir="rtl"
      data-testid={`world-${childId}`}
      className={`relative h-[100dvh] w-full overflow-hidden ${arena ? 'bg-[#070b1a] text-white' : 'bg-[#bfe9ff] text-slate-900'}`}
    >
      {/* drei positions scene labels with left/top: they must not inherit RTL */}
      <div className="absolute inset-0" dir="ltr">
        <Suspense fallback={<Spinner />}>
          <WorldScene manifest={manifest} places={places} selected={selected} onSelect={select} reducedMotion={reduced} />
        </Suspense>
      </div>

      {/* top bar */}
      <header className="pointer-events-none absolute z-30 inset-x-0 top-0 flex items-start justify-between gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className={`pointer-events-auto rounded-2xl ${arena ? 'bg-slate-950/60' : 'bg-white/70'} backdrop-blur`}>
          <BackHome theme={manifest.theme} />
        </div>
        <h1
          className={`rounded-2xl px-4 py-1.5 text-xl font-black backdrop-blur ${
            arena ? 'bg-slate-950/60 text-white' : 'bg-white/75 text-emerald-800'
          }`}
        >
          {arena ? '🦁 ' : '🌳 '}
          {manifest.name}
        </h1>
        {/* mute on top, the sticker album right under it: a column, so the top
            bar stays one row wide even on a 375px phone */}
        <div className="flex flex-col items-center gap-2">
          <div className={`pointer-events-auto rounded-2xl ${arena ? 'bg-slate-950/60' : 'bg-white/70'} backdrop-blur`}>
            <MuteToggle theme={manifest.theme} />
          </div>
          <AlbumButton childId={childId} className="pointer-events-auto" />
        </div>
      </header>

      {/* bottom: selected place + the dock of places */}
      <div className="absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {current && (arena ? <ArenaCard place={current} onStart={start} busy={busy} /> : <GardenCard place={current} onStart={start} busy={busy} />)}
        {!current && (
          <p className={`rounded-full px-4 py-1.5 text-sm font-bold backdrop-blur ${arena ? 'bg-slate-950/60 text-slate-200' : 'bg-white/75 text-slate-600'}`}>
            {arena ? 'בחר תא כוח' : 'בחרו חבר 🐾'}
          </p>
        )}
        <nav
          aria-label={arena ? 'תאי הכוח' : 'החברים בגן'}
          className={`flex w-full max-w-md justify-center gap-2 rounded-3xl p-2 backdrop-blur ${arena ? 'bg-slate-950/70 ring-1 ring-white/10' : 'bg-white/80 shadow-lg'}`}
        >
          {visible.length === 0 && (
            <span className="p-2 text-sm text-slate-500">אפשר להפעיל צליל באזור ההורים.</span>
          )}
          {visible.map((p) => (
            <DockChip key={p.sound} childId={childId} place={p} active={p.sound === selected} onClick={() => select(p.sound)} />
          ))}
        </nav>
      </div>
    </main>
  );
}

function DockChip({ childId, place, active, onClick }: { childId: ChildId; place: PlaceState; active: boolean; onClick: () => void }) {
  const arena = childId === 'lavi';
  const meta = getMissionMeta('niv', place.sound); // animal + name, used by the garden dock
  return (
    <button
      onClick={onClick}
      disabled={!place.unlocked}
      data-testid={`${childId}-sound-${place.sound}`}
      data-focus={place.focus || undefined}
      aria-pressed={active}
      aria-label={arena ? soundDisplayName(place.sound) : meta.animalName}
      className={`relative flex min-h-touch flex-1 flex-col items-center justify-center rounded-2xl px-1 py-1.5 transition active:scale-95 disabled:opacity-40 ${
        arena
          ? active
            ? 'bg-indigo-600/80 ring-2 ring-amber-300'
            : 'bg-white/5'
          : active
            ? 'bg-amber-100 ring-2 ring-amber-400'
            : 'bg-transparent'
      }`}
    >
      {place.focus && <span className="absolute -top-1.5 -right-1 text-base" aria-hidden="true">⭐</span>}
      {arena ? <SoundBadge sound={place.sound} size="sm" /> : <span className="text-4xl leading-none" aria-hidden="true">{meta.animal}</span>}
      <LevelPips level={place.level} arena={arena} />
    </button>
  );
}

function LevelPips({ level, arena }: { level: number; arena: boolean }) {
  return (
    <span className="mt-1 flex gap-0.5" aria-hidden="true">
      {Array.from({ length: MAX_LEVEL }, (_, i) => (
        <span
          key={i}
          className={`h-1.5 w-1.5 rounded-full ${i < level ? (arena ? 'bg-cyan-300' : 'bg-amber-400') : arena ? 'bg-white/15' : 'bg-slate-300'}`}
        />
      ))}
    </span>
  );
}

function ArenaCard({ place, onStart, busy }: { place: PlaceState; onStart: () => void; busy: boolean }) {
  const meta = getMissionMeta('lavi', place.sound);
  return (
    <section className="w-full max-w-md rounded-3xl bg-slate-950/80 p-4 ring-1 ring-white/15 backdrop-blur" aria-live="polite">
      <div className="flex items-center gap-3">
        <SoundBadge sound={place.sound} size="lg" />
        <div className="flex-1">
          <h2 className="text-xl font-black">{meta.title}</h2>
          <p className="text-sm text-slate-300">
            רמת כוח {place.level}/{MAX_LEVEL}
            {place.focus && <span className="mr-2 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-black text-slate-900">⭐ מיקוד השבוע</span>}
          </p>
        </div>
      </div>
      <div className="mt-2 flex justify-center">
        <SecretButton childId="lavi" sound={place.sound} variant="arena" />
      </div>
      <button
        onClick={onStart}
        disabled={busy}
        data-testid="world-start"
        className="mt-3 w-full rounded-2xl bg-gradient-to-l from-indigo-500 to-cyan-500 py-3.5 text-xl font-black shadow-lg shadow-cyan-500/20 transition active:scale-[0.98] disabled:opacity-60"
      >
        ▶ התחל משימה
      </button>
    </section>
  );
}

function GardenCard({ place, onStart, busy }: { place: PlaceState; onStart: () => void; busy: boolean }) {
  const meta = getMissionMeta('niv', place.sound);
  return (
    <section className="flex w-full max-w-md items-center gap-3 rounded-[2rem] bg-white/90 p-3 shadow-xl" aria-live="polite">
      <span className="text-6xl leading-none" aria-hidden="true">{meta.animal}</span>
      <div className="flex-1">
        <h2 className="text-2xl font-black text-slate-700">{meta.animalName}</h2>
        <p className="text-lg text-amber-500" aria-label={`${place.level} כוכבים`}>
          {'★'.repeat(place.level)}
          <span className="text-slate-300">{'★'.repeat(MAX_LEVEL - place.level)}</span>
        </p>
        <SecretButton childId="niv" sound={place.sound} variant="chip" />
      </div>
      <button
        onClick={onStart}
        disabled={busy}
        data-testid="world-start"
        aria-label={`משחקים עם ה${meta.animalName}`}
        className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-400 text-4xl text-white shadow-lg shadow-emerald-500/30 transition active:scale-95 disabled:opacity-60 motion-safe:animate-pulse"
      >
        ▶
      </button>
    </section>
  );
}

// If the 3D chunk fails to load or throws (driver bug, lost context), the
// child still gets a working screen rather than an error page.
class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn('[world] falling back to classic screen', err);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
