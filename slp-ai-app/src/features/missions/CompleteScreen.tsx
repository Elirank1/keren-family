import { useEffect } from 'react';
import { paceForChild, setVoicePace } from '@/voice/voice';
import { useNavigate, useParams } from 'react-router-dom';
import { repo } from '@/db/repo';
import { useAsync } from '@/lib/useAsync';
import { seedRewards, getMissionMeta } from '@/content';
import { Spinner } from '@/components/ui';
import { playClip } from '@/lib/media';
import { narrate, setCaption, stopVoice } from '@/voice/narrator';
import { Companion, cheerCompanion } from '@/avatar/Companion';
import { countProductions } from '@/lib/practice-phase';
import { WEEKLY_TARGET, weeklyProductions } from '@/lib/stats';
import { Confetti, Medal } from '@/components/Reward';
import { remainingText, stickerForSession, type SessionSticker } from '@/lib/stickers';
import { StickerView } from '@/features/album/StickerView';
import { tiltFor } from '@/features/album/album-data';
import type { ChildId, RecordingAttempt, TargetSound } from '@/lib/types';

const LETTER: Record<TargetSound, string> = { s: 'ס', sh: 'ש', ts: 'צ', ch: 'צ׳' };
const SOUND_COLOR: Record<TargetSound, string> = { s: '#22d3ee', sh: '#a78bfa', ts: '#f59e0b', ch: '#fb7185' };

// The end of a mission: a real reward moment. The companion cheers, a medal
// for the sound spins in, confetti falls, and the child sees what he did
// (how many times he said the sound) — counts only, never a score.
export default function CompleteScreen() {
  const { childId, sessionId } = useParams<{ childId: ChildId; sessionId: string }>();
  useEffect(() => setVoicePace(paceForChild(childId)), [childId]);
  const navigate = useNavigate();

  const { data, loading } = useAsync(async () => {
    if (!sessionId || !childId) return null;
    const session = await repo.getSession(sessionId);
    if (!session) return null;
    const mine = (await Promise.all(session.attemptIds.map((id) => repo.getAttempt(id)))).filter(
      (a): a is RecordingAttempt => !!a && a.childId === childId,
    );
    const all = await repo.getAttemptsByChild(childId);
    const mission = await repo.getMission(session.missionId);
    // The sticker this session earned (derived: one per completed session).
    const sticker = stickerForSession(childId, await repo.getAllSessions(), session.id);
    return {
      sticker,
      session,
      steps: mission?.steps.length ?? 0,
      productions: countProductions(mine),
      words: new Set(mine.map((a) => a.wordId ?? a.sentenceId ?? a.syllableId ?? a.phraseId ?? a.storyId).filter(Boolean)).size,
      week: weeklyProductions(all),
    };
  }, [sessionId, childId]);

  // Celebration audio once the session loads; the companion cheers with it.
  useEffect(() => {
    if (!data || !childId) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (childId === 'lavi') {
      playClip('sfx_mission_complete');
      timers.push(setTimeout(() => void narrate('mission_complete'), 1100));
    } else {
      playClip('sfx_star_collect');
      timers.push(setTimeout(() => void narrate('star'), 900));
    }
    timers.push(setTimeout(cheerCompanion, 600));
    return () => {
      timers.forEach(clearTimeout);
      stopVoice();
      setCaption(null);
    };
  }, [data, childId]);

  if (loading) return <Spinner />;
  if (!data || !childId) {
    return (
      <div dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-900 text-white">
        <button onClick={() => navigate('/')} className="rounded-2xl bg-indigo-600 px-6 py-3 font-bold">
          חזרה לבית
        </button>
      </div>
    );
  }

  const { session, productions, words, week, steps, sticker } = data;
  const sound = session.sound;
  const reward = seedRewards.find((r) => r.id === session.rewardId);
  const arena = childId === 'lavi';
  const theme = arena ? 'arena' : 'garden';
  const target = WEEKLY_TARGET[childId];
  const weekPct = Math.min(100, Math.round((week / target) * 100));

  return (
    <main
      dir="rtl"
      className={`relative mx-auto flex min-h-screen max-w-xl flex-col items-center gap-3 overflow-hidden px-5 py-3 text-center ${
        arena ? 'stage-arena text-white' : 'stage-garden text-slate-900'
      }`}
    >
      <Confetti theme={theme} />
      <Companion childId={childId} sound={sound} mood="happy" compact />

      <div className="reward-pop flex flex-col items-center gap-2" data-testid={arena ? 'lavi-medal' : 'niv-star'}>
        <Medal
          letter={arena ? LETTER[sound] : getMissionMeta('niv', sound).animal}
          color={SOUND_COLOR[sound]}
          emoji={reward?.emoji ?? (arena ? '🏅' : '⭐')}
          theme={theme}
          size={124}
        />
        <h1 className="text-3xl font-black leading-tight">
          {arena ? reward?.title ?? 'משימה הושלמה' : getMissionMeta('niv', sound).encourage}
        </h1>
        {arena && reward?.description && <p className="text-slate-300">{reward.description}</p>}
      </div>

      {/* What he did today: counts only, always positive — a zero is never shown. */}
      <div className="reward-rise grid w-full grid-cols-2 gap-3" style={{ animationDelay: '0.35s' }} data-testid="complete-stats">
        {productions > 0 ? (
          <Stat theme={theme} big={productions} label={`פעמים אמרת ${LETTER[sound]}`} icon={arena ? '⚡' : '🌟'} />
        ) : (
          <Stat theme={theme} big={steps} label={arena ? 'שלבים במשימה' : 'משחקים בגינה'} icon={arena ? '⚡' : '🌟'} />
        )}
        {words > 0 ? (
          <Stat theme={theme} big={words} label={arena ? 'מילים ומשפטים' : 'מילים'} icon={arena ? '🎯' : '🐾'} />
        ) : (
          <Stat theme={theme} big={1} label={arena ? 'מדליה חדשה' : 'כוכב חדש'} icon={arena ? '🏅' : '⭐'} />
        )}
      </div>

      {sticker && <StickerEarned sticker={sticker} childId={childId} onOpen={() => navigate(`/${childId}/album`)} />}

      <div
        className={`reward-rise w-full rounded-3xl p-4 ${arena ? 'bg-white/5 ring-1 ring-white/10' : 'bg-white/80 shadow-sm'}`}
        style={{ animationDelay: '0.55s' }}
        data-testid="complete-week"
      >
        <div className="mb-2 flex items-baseline justify-between text-sm font-bold">
          <span>{arena ? '🔋 כוח השבוע' : '🌱 הגינה גדלה השבוע'}</span>
          <span className="opacity-70" dir="ltr">
            {week} / {target}
          </span>
        </div>
        <div className={`h-4 overflow-hidden rounded-full ${arena ? 'bg-slate-800' : 'bg-amber-100'}`}>
          <div
            className={`reward-fill h-full rounded-full ${arena ? 'bg-gradient-to-l from-cyan-300 to-indigo-500' : 'bg-gradient-to-l from-lime-300 to-emerald-500'}`}
            style={{ width: `${Math.max(4, weekPct)}%` }}
          />
        </div>
      </div>

      {arena && (
        <div className="reward-rise w-full rounded-3xl bg-amber-400/10 p-4 ring-1 ring-amber-300/30" style={{ animationDelay: '0.75s' }}>
          <p className="mb-1 text-sm font-black text-amber-300">🌍 משימת עולם אמיתי</p>
          <p className="text-lg font-bold" data-testid="real-world-mission">
            {getMissionMeta('lavi', sound).realWorldMission}
          </p>
        </div>
      )}

      <div className="reward-rise sticky bottom-3 z-40 mt-auto flex w-full gap-3 pt-2" style={{ animationDelay: '0.9s' }}>
        <button
          onClick={() => navigate(`/${childId}/today`)}
          data-testid="complete-more"
          className={`flex-1 rounded-3xl px-4 py-4 text-lg font-black shadow-lg transition active:scale-95 ${
            arena ? 'bg-white/10 text-white ring-1 ring-white/20' : 'bg-white text-emerald-800'
          }`}
        >
          {arena ? '▶️ עוד משימה' : '▶️ עוד משחק'}
        </button>
        <button
          onClick={() => navigate('/')}
          data-testid="complete-home"
          className={`flex-1 rounded-3xl px-4 py-4 text-lg font-black text-white shadow-xl transition active:scale-95 ${
            arena ? 'bg-gradient-to-l from-indigo-500 to-cyan-500' : 'bg-gradient-to-l from-emerald-500 to-lime-500'
          }`}
        >
          {arena ? 'סיום 🏠' : 'כל הכבוד! 🏠'}
        </button>
      </div>
    </main>
  );
}

function Stat({ big, label, icon, theme }: { big: number; label: string; icon: string; theme: 'arena' | 'garden' }) {
  const arena = theme === 'arena';
  return (
    <div className={`flex flex-col items-center rounded-3xl p-3 ${arena ? 'bg-white/5 ring-1 ring-white/10' : 'bg-white/80 shadow-sm'}`}>
      <span className="text-xl" aria-hidden="true">
        {icon}
      </span>
      <span className={`reward-count text-4xl font-black ${arena ? 'text-cyan-300' : 'text-emerald-600'}`}>{big}</span>
      <span className={`text-sm font-bold ${arena ? 'text-slate-300' : 'text-slate-600'}`}>{label}</span>
    </div>
  );
}

// The sticker this mission earned, peeling onto the screen. A sticker that
// fills its page also brings the page's golden sticker with it, and the album
// button grows into a full-width "see the full page" button.
function StickerEarned({ sticker: earned, childId, onOpen }: { sticker: SessionSticker; childId: ChildId; onOpen: () => void }) {
  const arena = childId === 'lavi';
  const { sticker, page, completesPage } = earned;
  const size = arena ? 64 : 76;
  return (
    <section
      className={`reward-rise flex w-full flex-wrap items-center gap-3 rounded-3xl p-3 ${
        completesPage
          ? arena
            ? 'bg-amber-400/15 ring-2 ring-amber-300/60'
            : 'bg-amber-50 shadow-md ring-2 ring-amber-300'
          : arena
            ? 'bg-white/5 ring-1 ring-white/10'
            : 'bg-white/80 shadow-sm'
      }`}
      style={{ animationDelay: '0.45s' }}
      data-testid="complete-sticker"
      data-sticker={sticker.id}
      data-page-complete={completesPage}
    >
      <div className="flex shrink-0 items-center gap-2">
        <StickerView sticker={sticker} size={size} tilt={tiltFor(sticker.ordinal)} peel delay={1.1} />
        {completesPage && <StickerView sticker={page.golden} size={size} tilt={-6} peel delay={1.8} />}
      </div>
      <div className="min-w-0 flex-1 text-right">
        <p className={`text-xl font-black leading-tight ${arena ? 'text-amber-300' : 'text-amber-600'}`} data-testid="complete-sticker-title">
          {completesPage ? (
            'דף שלם!'
          ) : (
            <>
              {/* an isolated LTR run, so RTL text never turns "+1" into "1+" */}
              <bdi dir="ltr">+1</bdi> למדבקות
            </>
          )}
        </p>
        <p className={`text-sm font-bold ${arena ? 'text-slate-300' : 'text-slate-600'}`}>
          {completesPage ? (arena ? `מדבקת זהב: ${page.golden.label}` : page.golden.label) : remainingText(page.remaining)}
        </p>
      </div>
      <button
        onClick={onOpen}
        data-testid="complete-album"
        aria-label="לאלבום המדבקות"
        className={`inline-flex shrink-0 items-center justify-center rounded-2xl font-black shadow transition active:scale-95 ${
          completesPage ? 'min-h-12 basis-full gap-2 text-lg' : 'min-h-14 min-w-14 flex-col px-2 text-xs'
        } ${arena ? 'bg-white/10 text-white ring-1 ring-white/20' : 'bg-amber-400 text-white'}`}
      >
        <span className="text-2xl leading-none" aria-hidden="true">📒</span>
        {(arena || completesPage) && (completesPage ? (arena ? 'לדף המלא באלבום' : page.golden.emoji) : 'אלבום')}
      </button>
    </section>
  );
}
