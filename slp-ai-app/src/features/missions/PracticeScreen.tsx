import type React from 'react';
import { paceForChild, setVoicePace } from '@/voice/voice';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { repo } from '@/db/repo';
import { useAsync } from '@/lib/useAsync';
import { uid, nowIso } from '@/lib/ids';
import type {
  AcousticCheck,
  AttemptRating,
  ChildId,
  ContrastItem,
  GeneratedMission,
  MissionStep,
  PracticePhase,
  PracticeSentence,
  PracticeWord,
  PromptType,
  RecordingAttempt,
  TargetSound,
  PracticePhrase,
  PracticeStory,
  PracticeSyllable,
  SelfRating,
} from '@/lib/types';
import type { RecordingResult } from '@/lib/recorder';
import { Button, Spinner } from '@/components/ui';
import { TargetText, WordCard, wordEmoji } from '@/components/WordCard';
import { Confetti } from '@/components/Reward';
import { useWakeLock } from '@/lib/wakeLock';
import { AudioRecorder } from '@/components/AudioRecorder';
import { ModelPlayback } from '@/components/ModelPlayback';
import {
  LAVI_RATINGS,
  NIV_RATINGS,
  RatingLegend,
  RatingPicker,
} from '@/components/RatingPicker';
import { SoundBadge, soundDisplayName } from '@/components/SoundBadge';
import { MuteToggle } from '@/components/MuteToggle';
import { getMissionMeta, seedSyllables } from '@/content';
import { StoryStep } from './StoryStep';
import { SoundHuntStep } from './SoundHuntStep';
import { halfwayStep } from '@/lib/mission-engine';
import { AvatarCoach, type AvatarCoachHandle } from '@/avatar/AvatarCoach';
import type { AvatarMood } from '@/avatar/AvatarFace';
import { TeacherPanel } from '@/avatar/TeacherPanel';
import { useLipSync } from '@/avatar/useLipSync';
import { deviceFallbackAllowed, resolveModelAudio, voiceKey } from '@/voice/voice';
import { speakHebrew } from '@/voice/deviceSpeech';
import { lineUrls, narrate, playVoice, setCaption, stopVoice, voiceIdle, type LineId } from '@/voice/narrator';
import { Companion, cheerCompanion } from '@/avatar/Companion';
import { InlineApproval } from '@/voice/InlineApproval';
import { SystemCheck } from '@/components/SystemCheck';
import { checkAttempt } from '@/lib/checkAttempt';
import type { SoundPosition } from '@/lib/sibilant';
import { unlockAudio } from '@/lib/audio';
import { isMuted, playClip } from '@/lib/media';

interface MissionData {
  mission: GeneratedMission;
  words: Record<string, PracticeWord>;
  sentences: Record<string, PracticeSentence>;
  contrasts: Record<string, ContrastItem>;
  phrases: Record<string, PracticePhrase>;
  stories: Record<string, PracticeStory>;
}

/** Which content item an attempt is about (one of these is set). */
export type ItemRefs = { wordId?: string; sentenceId?: string; syllableId?: string; phraseId?: string; storyId?: string };
/** The model-audio / voice-clip item id above the word level. */
const itemIdOf = (r: ItemRefs) => r.sentenceId ?? r.syllableId ?? r.phraseId;
const SYLLABLES: Record<string, PracticeSyllable> = Object.fromEntries(seedSyllables.map((x) => [x.id, x]));

export default function PracticeScreen() {
  const { childId, missionId } = useParams<{ childId: ChildId; missionId: string }>();
  useEffect(() => setVoicePace(paceForChild(childId)), [childId]);
  useWakeLock();
  useEffect(() => {
    setCaption(null);
    return () => {
      stopVoice();
      setCaption(null);
    };
  }, []);
  const navigate = useNavigate();

  const { data, loading } = useAsync(async (): Promise<MissionData | null> => {
    if (!missionId) return null;
    const mission = await repo.getMission(missionId);
    if (!mission) return null;
    const allWords = await repo.getWords();
    const words: Record<string, PracticeWord> = {};
    for (const w of allWords) words[w.id] = w;
    const sentenceIds = mission.steps.map((s) => s.sentenceId).filter(Boolean) as string[];
    const sentences: Record<string, PracticeSentence> = {};
    for (const id of sentenceIds) {
      const s = await repo.getSentence(id);
      if (s) sentences[id] = s;
    }
    const contrasts: Record<string, ContrastItem> = {};
    const contrastIds = mission.steps.map((s) => s.contrastItemId).filter(Boolean) as string[];
    if (contrastIds.length) {
      for (const item of await repo.getContrastItems()) {
        if (contrastIds.includes(item.id)) contrasts[item.id] = item;
      }
    }
    const phrases: Record<string, PracticePhrase> = {};
    const stories: Record<string, PracticeStory> = {};
    for (const st of mission.steps) {
      if (st.phraseId) {
        const x = await repo.getPhrase(st.phraseId);
        if (x) phrases[x.id] = x;
      }
      if (st.storyId) {
        const x = await repo.getStory(st.storyId);
        if (x) stories[x.id] = x;
      }
    }
    return { mission, words, sentences, contrasts, phrases, stories };
  }, [missionId]);

  // One session id per practice run; attempts reference it.
  const sessionIdRef = useRef<string>(uid('session'));
  const startedAtRef = useRef<string>(nowIso());
  const attemptIdsRef = useRef<string[]>([]);
  const sessionCreatedRef = useRef(false);
  const [rawIndex, setStepIndex] = useState(0);
  const [halfway, setHalfway] = useState(false);
  const halfwayDone = useRef(false);

  // Persist the session as soon as the mission opens (no completedAt yet), so a
  // run abandoned mid-way still has a real session row and its attempts are
  // never orphaned. Updated incrementally as attempts are recorded.
  const huntRef = useRef<{ found: number; foilTaps: number } | null>(null);
  const persistSession = useCallback(
    async (mission: GeneratedMission, completed: boolean) => {
      await repo.saveSession({
        id: sessionIdRef.current,
        childId: mission.childId,
        sound: mission.sound,
        missionId: mission.id,
        startedAt: startedAtRef.current,
        completedAt: completed ? nowIso() : undefined,
        attemptIds: [...attemptIdsRef.current],
        rewardId: mission.rewardId,
        ...(huntRef.current ? { hunt: huntRef.current } : {}),
      });
    },
    [],
  );

  useEffect(() => {
    if (data?.mission && !sessionCreatedRef.current) {
      sessionCreatedRef.current = true;
      void persistSession(data.mission, false);
      // The world card already was the briefing: practice opens on the first
      // real step, with Lavi's "Mission start!" (the start tap unlocked audio).
      if (data.mission.childId === 'lavi' && firstStep(data.mission) > 0) void narrate('mission_start');
    }
  }, [data, persistSession]);

  const finish = useCallback(
    async (mission: GeneratedMission) => {
      await persistSession(mission, true);
      navigate(`/complete/${mission.childId}/${sessionIdRef.current}`);
    },
    [navigate, persistSession],
  );

  const advance = useCallback(
    (mission: GeneratedMission) => {
      setStepIndex((idx) => {
        const next = Math.max(idx, firstStep(mission)) + 1;
        const nextStep = mission.steps[next];
        if (!nextStep || nextStep.kind === 'completion') {
          void finish(mission);
          return idx;
        }
        return next;
      });
    },
    [finish],
  );

  // Halfway moment: a longer session needs a lift in the middle (once, forward only).
  useEffect(() => {
    const m = data?.mission;
    if (!m || halfwayDone.current) return;
    const h = halfwayStep(m, firstStep(m));
    if (h === null || Math.max(rawIndex, firstStep(m)) !== h) return;
    halfwayDone.current = true;
    setHalfway(true);
    playClip('sfx_star_collect');
    cheerCompanion();
  }, [data, rawIndex]);
  useEffect(() => {
    if (!halfway) return;
    const t = setTimeout(() => setHalfway(false), 2400);
    return () => clearTimeout(t);
  }, [halfway]);

  if (loading) return <Spinner />;
  if (!data || !childId) {
    return (
      <div dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-900 p-6 text-center text-white">
        <div>
          <p className="mb-4 text-xl">לא נמצאה משימה.</p>
          <Button onClick={() => navigate('/')}>חזרה לבית</Button>
        </div>
      </div>
    );
  }

  const { mission, words, sentences, contrasts, phrases, stories } = data;
  const start = firstStep(mission);
  const stepIndex = Math.max(rawIndex, start);
  const step = mission.steps[stepIndex];
  const theme = childId === 'lavi' ? 'arena' : 'garden';
  const half = halfwayStep(mission, start);

  const recordAttempt = async (
    result: RecordingResult,
    promptType: PromptType,
    refs: ItemRefs,
  ): Promise<RecordingAttempt> => {
    const blobId = await repo.saveAudioBlob(result.blob, result.mimeType, 'attempt');
    const attempt = await repo.saveAttempt({
      childId,
      sound: mission.sound,
      wordId: refs.wordId,
      sentenceId: refs.sentenceId,
      syllableId: refs.syllableId,
      phraseId: refs.phraseId,
      storyId: refs.storyId,
      promptType,
      recordingBlobId: blobId,
      mimeType: result.mimeType,
      durationMs: result.durationMs,
      sessionId: sessionIdRef.current,
    });
    attemptIdsRef.current.push(attempt.id);
    // Keep the (incomplete) session row in sync so attempts are never orphaned.
    await persistSession(mission, false);
    return attempt;
  };

  // A tallied production list without a per-item recording (the story level):
  // one attempt whose first rating is `rating` and the rest are quick reps.
  const saveTally = async (ratings: AttemptRating[], refs: { storyId: string }, recording?: RecordingResult) => {
    const blobId = recording ? await repo.saveAudioBlob(recording.blob, recording.mimeType, 'attempt') : '';
    const attempt = await repo.saveAttempt({
      childId,
      sound: mission.sound,
      storyId: refs.storyId,
      promptType: 'story',
      recordingBlobId: blobId,
      mimeType: recording?.mimeType ?? '',
      durationMs: recording?.durationMs ?? 0,
      sessionId: sessionIdRef.current,
      rating: ratings[0],
      extraReps: ratings.slice(1),
    });
    attemptIdsRef.current.push(attempt.id);
    await persistSession(mission, false);
  };

  return (
    <main
      dir="rtl"
      className={`mx-auto flex min-h-screen max-w-2xl flex-col gap-3 px-5 py-3 ${
        theme === 'arena' ? 'stage-arena text-white' : 'stage-garden text-slate-900'
      }`}
    >
      <div className="flex items-center gap-2">
        <h1 className="sr-only">{childId === 'lavi' ? 'תרגול עם לביא' : 'משחק עם ניב'}</h1>
        <NavButton
          theme={theme}
          testId="practice-back"
          label={stepIndex === start ? 'חזרה לעולם' : 'לשלב הקודם'}
          onClick={() => (stepIndex === start ? navigate(`/${childId}/today`) : setStepIndex(Math.max(start, stepIndex - 1)))}
        >
          →
        </NavButton>
        <NavButton theme={theme} testId="practice-home" label="הביתה" onClick={() => navigate('/')}>
          🏠
        </NavButton>
        <div className="flex-1">
          <ProgressBar steps={mission.steps.slice(start)} index={stepIndex - start} theme={theme} half={half === null ? undefined : half - start} />
        </div>
        <MuteToggle theme={theme} />
      </div>
      <Companion childId={childId} sound={mission.sound} />
      {halfway && <HalfwayBanner theme={theme} />}
      <div key={step.id} className="step-enter flex flex-1 flex-col">
      <StepView
        step={step}
        childId={childId}
        mission={mission}
        words={words}
        sentences={sentences}
        contrasts={contrasts}
        phrases={phrases}
        stories={stories}
        theme={theme}
        onRecord={recordAttempt}
        onTally={saveTally}
        onHunt={(h) => {
          huntRef.current = h;
          void persistSession(mission, false);
        }}
        onAdvance={() => advance(mission)}
      />
      </div>
    </main>
  );
}

function NavButton({
  theme,
  testId,
  label,
  onClick,
  children,
}: {
  theme: 'arena' | 'garden';
  testId: string;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      data-testid={testId}
      aria-label={label}
      title={label}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl font-black transition active:scale-95 ${
        theme === 'arena' ? 'bg-white/10 text-white ring-1 ring-white/15' : 'bg-white text-slate-700 shadow'
      }`}
    >
      {children}
    </button>
  );
}

function ProgressBar({
  steps,
  index,
  theme,
  half,
}: {
  steps: MissionStep[];
  index: number;
  theme: 'arena' | 'garden';
  /** Index (within steps) of the halfway checkpoint, if this mission has one. */
  half?: number;
}) {
  // A journey along the mission: the companion walks toward the goal. Steps,
  // never an accuracy percentage.
  const visible = steps.filter((s) => s.kind !== 'completion');
  const done = Math.min(index, visible.length);
  const pct = visible.length ? (done / visible.length) * 100 : 0;
  const arena = theme === 'arena';
  return (
    <div
      className="relative flex h-9 items-center"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={visible.length}
      aria-valuenow={done}
      aria-label="התקדמות במשימה"
      data-testid="mission-progress"
    >
      <div className={`relative h-3 w-full overflow-hidden rounded-full ${arena ? 'bg-slate-800 ring-1 ring-white/10' : 'bg-amber-100 ring-1 ring-amber-200'}`}>
        <div
          className={`absolute inset-y-0 right-0 rounded-full transition-[width] duration-700 ease-out ${
            arena ? 'bg-gradient-to-l from-indigo-500 to-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.7)]' : 'bg-gradient-to-l from-lime-400 to-emerald-500'
          }`}
          style={{ width: `${pct}%` }}
        />
        {/* step ticks */}
        {visible.slice(1).map((st, k) => (
          <span key={st.id} className={`absolute inset-y-0 w-px ${arena ? 'bg-white/15' : 'bg-white/70'}`} style={{ right: `${((k + 1) / visible.length) * 100}%` }} />
        ))}
      </div>
      <span
        className="absolute top-1/2 -translate-y-1/2 translate-x-1/2 text-xl drop-shadow transition-[right] duration-700 ease-out"
        style={{ right: `${pct}%` }}
        aria-hidden="true"
      >
        {arena ? '🦁' : '🐢'}
      </span>
      {half !== undefined && visible.length > 0 && (
        <span
          className={`absolute top-1/2 -translate-y-1/2 translate-x-1/2 text-sm transition-all duration-500 ${done >= half ? 'scale-110 opacity-100' : 'opacity-50 grayscale'}`}
          style={{ right: `${(half / visible.length) * 100}%` }}
          data-testid="halfway-flag"
          data-reached={done >= half}
          aria-hidden="true"
        >
          🚩
        </span>
      )}
      <span className="absolute -left-1 top-1/2 -translate-y-1/2 text-lg" aria-hidden="true">
        {arena ? '👑' : '⭐'}
      </span>
    </div>
  );
}

function HalfwayBanner({ theme }: { theme: 'arena' | 'garden' }) {
  const arena = theme === 'arena';
  // Portalled to <body>: the route transition's transform would otherwise pin
  // "fixed" to the page instead of the screen, and step cards stack above it.
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-[max(4.5rem,calc(env(safe-area-inset-top)+3.5rem))] z-[70] flex justify-center px-6" role="status" aria-live="polite" data-testid="halfway">
      <Confetti theme={theme} count={28} fixed />
      <div
        className={`halfway-in relative z-10 flex items-center gap-3 rounded-3xl px-5 py-3 text-lg font-black shadow-xl ${
          arena ? 'bg-gradient-to-l from-indigo-600 to-cyan-500 text-white ring-2 ring-cyan-200/60' : 'bg-white text-emerald-800 ring-2 ring-lime-300'
        }`}
      >
        <span className="text-3xl" aria-hidden="true">{arena ? '🦁' : '🐢'}</span>
        <span>
          <span className="block">חצי דרך! 🚩</span>
          <span className={`block text-sm font-bold ${arena ? 'text-white/90' : 'text-emerald-700'}`}>
            {arena ? 'עוד קצת — והכתר שלך' : 'כל הכבוד! ממשיכים לכוכב'}
          </span>
        </span>
      </div>
    </div>,
    document.body,
  );
}

interface StepViewProps {
  step: MissionStep;
  childId: ChildId;
  mission: GeneratedMission;
  words: Record<string, PracticeWord>;
  sentences: Record<string, PracticeSentence>;
  contrasts: Record<string, ContrastItem>;
  phrases: Record<string, PracticePhrase>;
  stories: Record<string, PracticeStory>;
  theme: 'arena' | 'garden';
  onRecord: (
    result: RecordingResult,
    promptType: PromptType,
    refs: ItemRefs,
  ) => Promise<RecordingAttempt>;
  onTally: (ratings: AttemptRating[], refs: { storyId: string }, recording?: RecordingResult) => Promise<void>;
  onHunt: (result: { found: number; foilTaps: number }) => void;
  onAdvance: () => void;
}

function StepView(props: StepViewProps) {
  const { step, childId } = props;
  switch (step.kind) {
    case 'briefing':
      return childId === 'lavi' ? <LaviBriefing {...props} /> : <NivGreeting {...props} />;
    case 'warmup':
      return <WarmupStep {...props} />;
    case 'focused_listening':
      return <FocusedListeningStep {...props} />;
    case 'word':
      return <WordStep {...props} />;
    case 'sentence':
      return <SentenceStep {...props} />;
    case 'listen_choose':
      return <ListenChooseStep {...props} />;
    case 'say_three':
      return <SayThreeStep {...props} />;
    case 'contrast':
      return <ContrastStep {...props} />;
    case 'syllable':
      return <SyllableStep {...props} />;
    case 'phrase':
      return <PhraseStep {...props} />;
    case 'story':
      return <StoryStep {...props} />;
    case 'sound_hunt':
      return <SoundHuntStep {...props} />;
    default:
      return null;
  }
}

// The engine still opens each mission with a briefing step (kept for stored
// missions and reports); the screen skips it, since the world card that the
// child just tapped already showed the mission.
function firstStep(mission: GeneratedMission): number {
  return mission.steps[0]?.kind === 'briefing' && mission.steps.length > 2 ? 1 : 0;
}

function LaviBriefing({ mission, words, onAdvance }: StepViewProps) {
  const meta = getMissionMeta('lavi', mission.sound);
  useEffect(() => {
    void narrate('hello_lavi');
  }, []);
  const missionWords = mission.steps
    .filter((s) => s.kind === 'word' && s.wordId)
    .map((s) => words[s.wordId!])
    .filter(Boolean);
  return (
    <section className="flex flex-1 flex-col gap-5">
      <div className="flex items-center gap-3">
        <SoundBadge sound={mission.sound} size="lg" />
        <h1 className="text-3xl font-black">{meta.title}</h1>
      </div>
      <p className="text-slate-300">
        נתרגל {missionWords.length} מילים, חימום קצר ואתגר סיום.
      </p>
      <div className="flex flex-wrap gap-2">
        {missionWords.map((w) => (
          <span key={w.id} className="rounded-2xl bg-arena-surface px-3 py-2 text-lg font-bold">
            {w.text}
          </span>
        ))}
      </div>
      <div className="mt-auto">
        <Button
          variant="arena"
          onClick={() => {
            void narrate('mission_start');
            onAdvance();
          }}
          data-testid="briefing-start"
        >
          מתחילים 🚀
        </Button>
      </div>
    </section>
  );
}

function NivGreeting({ mission, onAdvance }: StepViewProps) {
  const meta = getMissionMeta('niv', mission.sound);
  useEffect(() => {
    void narrate('hello_niv');
  }, []);
  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
      <div className="text-[7rem] leading-none" aria-hidden="true">
        {meta.animal}
      </div>
      <h1 className="text-3xl font-black">הצליל שלנו: {soundDisplayName(mission.sound)}</h1>
      <button
        onClick={() => {
          void narrate('find_animal');
          onAdvance();
        }}
        data-testid="niv-greeting-start"
        className="rounded-full bg-garden-accent px-12 py-8 text-3xl font-black text-white shadow-xl"
      >
        ▶️ קדימה
      </button>
    </section>
  );
}

// The practice turn: the avatar models → the child says it (recorded once) →
// a rating → then quick extra repetitions, each one parent-tapped, not recorded.
// Dose (productions per session) is the strongest lever in home practice.
function RecordRateBlock({
  childId,
  promptType,
  refs,
  sound,
  targetText,
  reps = 1,
  phase = 'acquisition',
  onRecord,
  onAdvance,
  ratingTheme,
  ratingOptions,
  intro,
  positions,
}: {
  intro?: LineId;
  positions?: SoundPosition[];
  childId: ChildId;
  promptType: PromptType;
  refs: ItemRefs;
  sound: GeneratedMission['sound'];
  targetText?: string;
  reps?: number;
  phase?: PracticePhase;
  onRecord: StepViewProps['onRecord'];
  onAdvance: () => void;
  ratingTheme: 'arena' | 'garden';
  ratingOptions: { value: AttemptRating; label: string }[];
}) {
  const [attempt, setAttempt] = useState<RecordingAttempt | null>(null);
  const [rating, setRating] = useState<AttemptRating | undefined>(undefined);
  const [extra, setExtra] = useState<AttemptRating[]>([]);
  const [self, setSelf] = useState<SelfRating | undefined>(undefined);
  const [mood, setMood] = useState<AvatarMood>('idle');
  const [check, setCheck] = useState<AcousticCheck | 'pending' | null>(null);
  const [take, setTake] = useState(0); // a fresh recorder for "try again"
  const coach = useRef<AvatarCoachHandle>(null);
  const [helpEl, setHelpEl] = useState<HTMLDivElement | null>(null);
  const cheerTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(cheerTimer.current), []);

  // Faded support: in consolidation the child tries first; the model is on request.
  const autoModel = phase === 'acquisition' || promptType === 'isolated_sound';

  const [burst, setBurst] = useState(0); // a small confetti burst on a good rep
  // Confetti for a real success (Lavi) or any try (Niv: always positive).
  const celebrates = (r: AttemptRating) => r !== 'skipped' && (ratingTheme === 'garden' || r === 'independent' || r === 'after_model');
  const cheer = (confetti = false) => {
    cheerCompanion();
    if (confetti) setBurst((b) => b + 1);
    setMood('happy');
    clearTimeout(cheerTimer.current);
    cheerTimer.current = setTimeout(() => setMood('idle'), 1200);
  };

  const handleSave = async (result: RecordingResult) => {
    const saved = await onRecord(result, promptType, refs);
    setAttempt(saved);
    setCheck('pending');
    const c = await checkAttempt(saved.id, result.blob, childId, sound, positions);
    setCheck(c);
    if (c?.verdict === 'good') cheer();
  };

  const handleSelf = async (r: SelfRating) => {
    setSelf(r);
    cheerCompanion();
    if (attempt) await repo.setAttemptSelfRating(attempt.id, r);
  };

  const handleRating = async (r: AttemptRating) => {
    setRating(r);
    cheer(celebrates(r));
    if (r !== 'skipped') void coach.current?.say(r === 'independent' ? 'great' : 'great_try');
    if (attempt) await repo.setAttemptRating(attempt.id, r);
  };

  const handleQuickRep = async (r: AttemptRating) => {
    if (!attempt) return;
    const next = [...extra, r];
    setExtra(next);
    cheer(celebrates(r));
    await repo.setAttemptExtraReps(attempt.id, next);
    // Acquisition: model again before the next repetition; consolidation: just cue.
    const more = next.length < reps - 1;
    if (more && autoModel) setTimeout(() => void coach.current?.model(), 700);
    else if (more) void coach.current?.say('again');
    else void coach.current?.say('reps_done');
  };

  const done = 1 + extra.length;
  const repsLeft = attempt && rating ? reps - done : 0;
  // All repetitions rated: the step is finished, so it moves on by itself after
  // the cheer (the button shows the countdown and still skips the wait).
  const allDone = !!attempt && !!rating && reps > 1 && repsLeft <= 0;
  const advanceRef = useRef(onAdvance);
  advanceRef.current = onAdvance;
  useEffect(() => {
    if (!allDone) return;
    const t = setTimeout(() => advanceRef.current(), AUTO_ADVANCE_MS);
    return () => clearTimeout(t);
  }, [allDone]);

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <AvatarCoach
        ref={coach}
        childId={childId}
        sound={sound}
        promptType={promptType}
        wordId={refs.wordId}
        sentenceId={itemIdOf(refs)}
        targetText={targetText}
        mood={mood}
        intro={intro}
        compact={!!attempt}
        helpTarget={helpEl}
      />
      {reps > 1 && (
        <RepCounter total={reps} done={attempt && rating ? done : 0} theme={ratingTheme} />
      )}
      {!attempt ? (
        <>
          <AudioRecorder key={take} promptType={promptType} onSave={handleSave} theme={ratingTheme} meterSound={sound} />
          <button
            onClick={onAdvance}
            data-testid="skip-step"
            className="text-sm font-bold underline opacity-70"
          >
            אפשר לדלג היום
          </button>
        </>
      ) : (
        <div className="flex w-full flex-col items-center gap-3">
          {!rating && (
            <SystemCheck
              check={check}
              childId={childId}
              sound={sound}
              promptType={promptType}
              onRetry={() => {
                setAttempt(null);
                setCheck(null);
                setTake((t) => t + 1);
              }}
            />
          )}
          {/* Self-monitoring: school-age children listen back to themselves next
              to the model before judging — a core articulation-carryover skill. */}
          {ratingTheme === 'arena' && !rating && (
            <SelfCompare attempt={attempt} sound={sound} promptType={promptType} refs={refs} />
          )}
          {ratingTheme === 'arena' && !rating && <SelfRate value={self} onChange={(r) => void handleSelf(r)} />}
          {!rating ? (
            <>
              <p className="font-bold">{ratingTheme === 'arena' ? '👂 להורה: איך זה נשמע לך?' : 'איך היה?'}</p>
              <RatingPicker
                options={ratingOptions}
                value={rating}
                onChange={handleRating}
                theme={ratingTheme}
              />
              <RatingLegend options={ratingOptions} />
            </>
          ) : repsLeft > 0 ? (
            <QuickReps
              index={done + 1}
              total={reps}
              options={ratingOptions}
              theme={ratingTheme}
              onRate={handleQuickRep}
            />
          ) : (
            <p className="text-xl font-black" data-testid="reps-done">
              {reps > 1 ? (ratingTheme === 'arena' ? `⚡ ${reps} חזרות — כוח!` : `🌟 ${reps} פעמים — כל הכבוד!`) : '⭐'}
            </p>
          )}
          <Button
            variant={ratingTheme}
            onClick={onAdvance}
            data-testid="continue-step"
            data-auto={allDone || undefined}
            className={allDone ? 'auto-advance' : undefined}
            style={allDone ? ({ '--auto-ms': `${AUTO_ADVANCE_MS}ms` } as React.CSSProperties) : undefined}
          >
            {ratingTheme === 'arena' ? 'עוברים לאתגר הבא' : 'הלאה'}
          </Button>
        </div>
      )}
      <div ref={setHelpEl} className="flex w-full flex-col items-center gap-2 pt-2" data-testid="coach-help" />
      {burst > 0 && <Confetti key={burst} theme={ratingTheme} count={22} fixed />}
    </div>
  );
}

const AUTO_ADVANCE_MS = 2600;

// Self-monitoring (school-age): the child judges his own production first;
// the parent's rating below stays the record.
const SELF_OPTIONS: { value: SelfRating; emoji: string; label: string }[] = [
  { value: 'right', emoji: '🎯', label: 'נשמע לי נכון' },
  { value: 'unsure', emoji: '🤔', label: 'לא בטוח' },
  { value: 'not_yet', emoji: '🔁', label: 'עוד לא' },
];
function SelfRate({ value, onChange }: { value?: SelfRating; onChange: (r: SelfRating) => void }) {
  return (
    <div className="w-full rounded-3xl bg-cyan-400/10 p-3 ring-1 ring-cyan-300/30" data-testid="self-rate" data-value={value ?? ''}>
      <p className="mb-2 text-center font-black text-cyan-100">🎧 קודם אתה: איך זה נשמע לך?</p>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="איך זה נשמע לך?">
        {SELF_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            data-testid={`self-${o.value}`}
            className={`flex min-h-[4.5rem] flex-col items-center justify-center gap-0.5 rounded-2xl text-sm font-black transition active:scale-95 ${
              value === o.value ? 'bg-cyan-300 text-slate-900 ring-2 ring-white' : 'bg-white/10 text-white ring-1 ring-white/15'
            }`}
          >
            <span className="text-2xl" aria-hidden="true">{o.emoji}</span>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function RepCounter({ total, done, theme }: { total: number; done: number; theme: 'arena' | 'garden' }) {
  return (
    <div className="flex items-center gap-1.5" aria-label={`חזרה ${Math.min(done + 1, total)} מתוך ${total}`} data-testid="rep-counter" data-done={done}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-black transition ${
            i < done
              ? theme === 'arena'
                ? 'bg-cyan-400 text-slate-950 scale-110'
                : 'bg-amber-400 text-white scale-110'
              : theme === 'arena'
                ? 'bg-slate-700 text-slate-400'
                : 'bg-amber-100 text-amber-400'
          }`}
        >
          {i < done ? '✓' : i + 1}
        </span>
      ))}
    </div>
  );
}

// One more time, said aloud with the parent listening; the parent taps how it
// sounded. No recording — fast, so the child gets many productions per minute.
function QuickReps({
  index,
  total,
  options,
  theme,
  onRate,
}: {
  index: number;
  total: number;
  options: { value: AttemptRating; label: string }[];
  theme: 'arena' | 'garden';
  onRate: (r: AttemptRating) => void;
}) {
  return (
    <div
      className={`flex w-full flex-col items-center gap-2 rounded-3xl p-4 ${theme === 'arena' ? 'bg-arena-surface' : 'bg-white shadow'}`}
      data-testid="quick-reps"
    >
      <p className="text-lg font-black">
        עוד פעם בקול! ({index}/{total})
      </p>
      <p className="text-xs opacity-70">ההורה מקשיב ומסמן — בלי הקלטה</p>
      <div className="flex w-full gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            onClick={() => onRate(o.value)}
            data-testid={`quick-rep-${o.value}`}
            className={`min-h-touch flex-1 rounded-2xl px-2 py-3 text-base font-black transition active:scale-95 ${
              theme === 'arena' ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-amber-50 text-slate-700 hover:bg-amber-100'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// Plays back the child's own just-recorded attempt, beside the model, so they
// can compare and self-evaluate before rating. Loads the attempt's own bytes.
function SelfCompare({
  attempt,
  sound,
  promptType,
  refs,
}: {
  attempt: RecordingAttempt;
  sound: GeneratedMission['sound'];
  promptType: PromptType;
  refs: ItemRefs;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    (async () => {
      const rec = await repo.getAudioBlob(attempt.recordingBlobId);
      if (!active || !rec) return;
      objectUrl = URL.createObjectURL(rec.blob);
      setUrl(objectUrl);
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt.recordingBlobId]);

  return (
    <div className="flex w-full flex-col items-center gap-2 rounded-3xl bg-arena-surface p-4" data-testid="self-compare">
      <p className="text-sm font-bold opacity-80">תקשיב לשתיהן ותשווה 👂</p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <ModelPlayback
          sound={sound}
          promptType={promptType}
          wordId={refs.wordId}
          sentenceId={itemIdOf(refs)}
          theme="arena"
        />
        <Button
          variant="secondary"
          disabled={!url}
          data-testid="self-compare-play"
          onClick={() => {
            if (url) void new Audio(url).play();
          }}
        >
          🎧 ההקלטה שלך
        </Button>
      </div>
    </div>
  );
}

function WarmupStep({ step, childId, mission, onRecord, onAdvance }: StepViewProps) {
  return (
    <section className="flex flex-1 flex-col items-center gap-3 text-center">
      <h2 className="flex items-center gap-2 text-2xl font-black">
        <SoundBadge sound={mission.sound} size="sm" /> חימום כוח: ארוך וברור
      </h2>
      <RecordRateBlock
        childId={childId}
        reps={step.reps}
        phase={mission.phase}
        promptType="isolated_sound"
        intro="power_charging"
        refs={{}}
        sound={mission.sound}
        onRecord={onRecord}
        onAdvance={onAdvance}
        ratingTheme="arena"
        ratingOptions={LAVI_RATINGS}
      />
    </section>
  );
}

function WordStep({ step, childId, words, mission, onRecord, onAdvance }: StepViewProps) {
  const word = step.wordId ? words[step.wordId] : undefined;
  if (!word) {
    onAdvance();
    return null;
  }
  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-3">
      <WordCard word={word} theme="arena" compact />
      <RecordRateBlock
        childId={childId}
        reps={step.reps}
        phase={mission.phase}
        targetText={word.textWithNikud ?? word.text}
        promptType="word"
        intro="say_word"
        positions={word.positions as SoundPosition[]}
        refs={{ wordId: word.id }}
        sound={mission.sound}
        onRecord={onRecord}
        onAdvance={onAdvance}
        ratingTheme="arena"
        ratingOptions={LAVI_RATINGS}
      />
    </section>
  );
}

// Syllable level: a nonsense syllable (sound + vowel), big and alone. No
// picture: it is a sound shape, not a word.
function SyllableStep({ step, childId, mission, onRecord, onAdvance }: StepViewProps) {
  const syl = step.syllableId ? SYLLABLES[step.syllableId] : undefined;
  if (!syl) {
    onAdvance();
    return null;
  }
  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-3" data-testid="syllable-step">
      <div className="word-pop flex items-center gap-3 rounded-3xl bg-arena-surface px-8 py-4 ring-1 ring-cyan-300/30" lang="he">
        <span className="text-6xl font-black tracking-wide" data-testid="syllable-text">
          <TargetText text={syl.text} sound={mission.sound} />
        </span>
      </div>
      <p className="text-sm font-bold text-cyan-100/80">{SHAPE_HINT[syl.shape]}</p>
      <RecordRateBlock
        childId={childId}
        reps={step.reps}
        phase={mission.phase}
        targetText={syl.text}
        promptType="syllable"
        intro="say_word"
        positions={[syl.position]}
        refs={{ syllableId: syl.id }}
        sound={mission.sound}
        onRecord={onRecord}
        onAdvance={onAdvance}
        ratingTheme="arena"
        ratingOptions={LAVI_RATINGS}
      />
    </section>
  );
}
const SHAPE_HINT: Record<PracticeSyllable['shape'], string> = {
  CV: 'הצליל בהתחלה',
  VC: 'הצליל בסוף',
  VCV: 'הצליל באמצע',
};

// Phrase level: two or three words, the target highlighted.
function PhraseStep({ step, childId, phrases, mission, onRecord, onAdvance }: StepViewProps) {
  const phrase = step.phraseId ? phrases[step.phraseId] : undefined;
  if (!phrase) {
    onAdvance();
    return null;
  }
  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-3" data-testid="phrase-step">
      <p className="word-pop rounded-3xl bg-arena-surface px-6 py-4 text-4xl font-black leading-relaxed ring-1 ring-cyan-300/30" lang="he" data-testid="phrase-text">
        <TargetText text={phrase.textWithNikud ?? phrase.text} sound={mission.sound} />
      </p>
      <RecordRateBlock
        childId={childId}
        reps={step.reps}
        phase={mission.phase}
        targetText={phrase.textWithNikud ?? phrase.text}
        promptType="phrase"
        intro="say_word"
        refs={{ phraseId: phrase.id }}
        sound={mission.sound}
        onRecord={onRecord}
        onAdvance={onAdvance}
        ratingTheme="arena"
        ratingOptions={LAVI_RATINGS}
      />
    </section>
  );
}

function SentenceStep({ step, childId, sentences, mission, onRecord, onAdvance }: StepViewProps) {
  const sentence = step.sentenceId ? sentences[step.sentenceId] : undefined;
  if (!sentence) {
    onAdvance();
    return null;
  }
  // Several sentences (sentence level): only the last one is the boss.
  const sentenceSteps = mission.steps.filter((x) => x.kind === 'sentence');
  const isBoss = sentenceSteps[sentenceSteps.length - 1]?.id === step.id;
  return (
    <section className="flex flex-1 flex-col items-center gap-3 text-center">
      <div className={`flex items-center gap-2 ${isBoss ? 'text-amber-400' : 'text-cyan-300'}`}>
        <span className="text-2xl">{isBoss ? '👑' : '💬'}</span>
        <h2 className="text-2xl font-black">
          {isBoss ? 'אתגר הבוס' : `משפט ${sentenceSteps.findIndex((x) => x.id === step.id) + 1} מתוך ${sentenceSteps.length}`}
        </h2>
      </div>
      <p className="word-pop rounded-3xl bg-arena-surface p-6 text-3xl font-black leading-relaxed ring-1 ring-amber-300/30" lang="he">
        <TargetText text={sentence.textWithNikud ?? sentence.text} sound={mission.sound} />
      </p>
      <RecordRateBlock
        childId={childId}
        reps={step.reps}
        phase={mission.phase}
        promptType="sentence"
        intro="boss"
        refs={{ sentenceId: sentence.id }}
        targetText={sentence.textWithNikud ?? sentence.text}
        sound={mission.sound}
        onRecord={onRecord}
        onAdvance={onAdvance}
        ratingTheme="arena"
        ratingOptions={LAVI_RATINGS}
      />
    </section>
  );
}

// ---- Niv steps ----

// Focused listening: the child simply LISTENS to the target sound in several
// real words before being asked to produce it. No recording, no rating — this
// is passive input, kept as a NEUTRAL default rather than a method-specific
// technique. Plays clinician-recorded model audio when it exists; the word
// cards always show so a parent can voice them if no model is recorded.
function FocusedListeningStep({ step, childId, words, mission, onAdvance }: StepViewProps) {
  const ids = step.wordIds ?? [];
  const items = ids.map((id) => words[id]).filter(Boolean) as PracticeWord[];
  const [playing, setPlaying] = useState(false);
  const [heard, setHeard] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const lip = useLipSync(mission.sound);
  const alive = useRef(true);
  const busy = useRef(false);

  // The avatar says each word in turn (human model > approved generated voice);
  // with no audio it shows the mouth and the parent says the word.
  const playSequence = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setPlaying(true);
    try {
      for (const w of items) {
        if (!alive.current) return;
        setCurrent(w.id);
        await sayWordModel(lip, mission.sound, w);
        await new Promise((r) => setTimeout(r, 350));
      }
    } finally {
      busy.current = false;
      if (alive.current) {
        setCurrent(null);
        setPlaying(false);
        setHeard(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join('|'), lip, mission.sound]);

  // Tap a picture: the coach says just that word.
  const sayOne = async (w: PracticeWord) => {
    if (busy.current) return;
    busy.current = true;
    setCurrent(w.id);
    try {
      await sayWordModel(lip, mission.sound, w);
    } finally {
      busy.current = false;
      if (alive.current) setCurrent(null);
    }
  };

  // On entry: "Let's listen, and watch my mouth" (EN → HE), then the words.
  useEffect(() => {
    alive.current = true;
    if (items.length === 0) {
      onAdvance();
      return;
    }
    void (async () => {
      await voiceIdle();
      busy.current = true;
      setPlaying(true);
      if (!isMuted()) for (const u of await lineUrls('listen_mouth')) if (alive.current) await lip.speak(u);
      busy.current = false;
      if (alive.current) await playSequence();
    })();
    return () => {
      alive.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (items.length === 0) return null;
  const garden = childId === 'niv';

  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <h2 className="text-2xl font-black">בוא נקשיב לצליל {soundDisplayName(mission.sound)}</h2>
      <TeacherPanel
        childId={childId}
        sound={mission.sound}
        viseme={lip.viseme}
        air={lip.air}
        mood={lip.speaking ? 'speaking' : heard ? 'happy' : 'idle'}
        speaking={lip.speaking}
        showFace={false}
        onLessonStart={() => lip.stop()}
      />
      <p className={`text-sm font-bold ${garden ? 'text-slate-500' : 'text-slate-300'}`}>👆 לוחצים על תמונה ושומעים אותה</p>
      <div className="grid w-full grid-cols-2 gap-3">
        {items.map((w) => (
          <button
            key={w.id}
            onClick={() => {
              unlockAudio();
              void sayOne(w);
            }}
            disabled={playing}
            data-testid={`focused-listening-word-${w.id}`}
            aria-label={`שומעים: ${w.text}`}
            className={`flex flex-col items-center gap-1 rounded-3xl bg-white p-3 text-slate-900 shadow-sm transition active:scale-95 ${
              current === w.id ? 'scale-105 ring-4 ring-amber-400' : ''
            }`}
          >
            <span className="text-4xl" aria-hidden="true">
              {wordEmoji(w)}
            </span>
            <span className="text-xl font-black">{w.text}</span>
          </button>
        ))}
      </div>
      <button
        onClick={() => {
          unlockAudio();
          void playSequence();
        }}
        disabled={playing}
        data-testid="focused-listening-play"
        className="rounded-full bg-garden-accent px-10 py-4 text-2xl font-black text-white shadow-xl disabled:opacity-60"
      >
        {playing ? '🔊 מקשיבים…' : '🔊 שוב'}
      </button>
      <Button variant={garden ? 'garden' : 'arena'} onClick={onAdvance} data-testid="focused-listening-continue">
        {heard ? '▶️ קדימה' : 'אפשר להמשיך'}
      </Button>
      {/* parent-only: under the child's path */}
      <InlineApproval
        keys={items.map((w) => voiceKey('word', mission.sound, w.id))}
        theme={garden ? 'garden' : 'arena'}
        onPlaying={(k) => setCurrent(k ? k.replace(/^word:/, '') : null)}
        onComplete={() => void playSequence()}
      />
    </section>
  );
}

// Minimal-pair / contrast task. Only ever rendered when a clinician has both
// enabled+approved the contrast item AND selected a minimal_pairs/integrated
// mode. A perception "identify the target sound" task; positive-only feedback.
function ContrastStep({ step, contrasts, mission, theme, onAdvance }: StepViewProps) {
  const item = step.contrastItemId ? contrasts[step.contrastItemId] : undefined;
  const [chosen, setChosen] = useState<string | null>(null);

  if (!item) {
    onAdvance();
    return null;
  }

  // The target word is the one that carries the practiced sound.
  const options = [
    { key: 'target', text: item.targetWithNikud ?? item.targetWord, correct: true },
    { key: 'contrast', text: item.contrastWithNikud ?? item.contrastWord, correct: false },
  ];

  const onPick = (key: string, correct: boolean) => {
    setChosen(key);
    if (correct) {
      playClip(theme === 'arena' ? 'sfx_spark' : 'sfx_star_collect');
      setTimeout(onAdvance, 900);
    }
  };

  return (
    <section className="flex flex-1 flex-col items-center gap-3 text-center" data-testid="contrast-step">
      <h2 className="text-2xl font-black">
        איפה שומעים את הצליל {soundDisplayName(mission.sound)}?
      </h2>
      <div className="grid w-full grid-cols-2 gap-3">
        {options.map((o) => {
          const picked = chosen === o.key;
          return (
            <button
              key={o.key}
              onClick={() => onPick(o.key, o.correct)}
              data-testid={`contrast-choice-${o.key}`}
              data-correct={o.correct}
              className={`rounded-3xl border-4 bg-white p-6 text-3xl font-black text-slate-900 transition ${
                picked && o.correct
                  ? 'border-emerald-400 scale-105'
                  : picked
                    ? 'border-amber-300'
                    : 'border-transparent'
              }`}
              lang="he"
            >
              {o.text}
            </button>
          );
        })}
      </div>
      {chosen === 'contrast' && (
        <p className="text-lg font-bold text-emerald-700" data-testid="contrast-try-again">
          בוא ננסה יחד 💚
        </p>
      )}
      <button onClick={onAdvance} data-testid="skip-step" className="text-sm font-bold underline opacity-70">
        אפשר לדלג היום
      </button>
    </section>
  );
}

// Say one word as a model: human recording > generated clip > the device's
// Hebrew voice (only when nothing exists for it) > the mouth alone.
async function sayWordModel(lip: ReturnType<typeof useLipSync>, sound: TargetSound, w: PracticeWord) {
  const src = await resolveModelAudio(sound, 'word', w.id);
  if (src.kind !== 'none' && !isMuted()) {
    await lip.speak(src.url);
    src.revoke();
  } else if (!isMuted() && (await deviceFallbackAllowed(sound, 'word', w.id))) {
    await lip.speakText(w.textWithNikud ?? w.text, 0.85);
  } else await lip.demonstrate(1100);
}

function ListenChooseStep({ step, words, mission, onAdvance }: StepViewProps) {
  const target = step.wordId ? words[step.wordId] : undefined;
  // "Where is it?" (EN → HE), then the word itself.
  useEffect(() => {
    let alive = true;
    void (async () => {
      await voiceIdle();
      if (!alive) return;
      await narrate('which_one');
      if (!alive || !target || isMuted()) return;
      const src = await resolveModelAudio(mission.sound, 'word', target.id);
      if (!alive) return;
      if (src.kind !== 'none') await playVoice(src.url);
      else if (await deviceFallbackAllowed(mission.sound, 'word', target.id)) await speakHebrew(target.textWithNikud ?? target.text);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [chosen, setChosen] = useState<string | null>(null);
  const choices = (step.choiceWordIds ?? [])
    .map((id) => words[id])
    .filter(Boolean) as PracticeWord[];

  if (!target) {
    onAdvance();
    return null;
  }

  const onPick = (id: string) => {
    setChosen(id);
    if (id === target.id) {
      // Positive-only: correct choice celebrates and advances.
      playClip('sfx_spark');
      setTimeout(onAdvance, 900);
    }
  };

  return (
    <section className="flex flex-1 flex-col items-center gap-3 text-center">
      <h2 className="text-2xl font-black">איפה {target.text}?</h2>
      <ModelPlayback sound={mission.sound} promptType="word" wordId={target.id} theme="garden" />
      <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
        {choices.map((w) => {
          const isTarget = w.id === target.id;
          const picked = chosen === w.id;
          return (
            <button
              key={w.id}
              onClick={() => onPick(w.id)}
              data-testid={`niv-choice-${w.id}`}
              data-correct={isTarget}
              className={`flex flex-col items-center gap-2 rounded-3xl border-4 bg-white p-5 text-slate-900 transition ${
                picked && isTarget
                  ? 'border-emerald-400 scale-105'
                  : picked
                    ? 'border-amber-300'
                    : 'border-transparent'
              }`}
            >
              <span className="text-6xl" aria-hidden="true">
                {wordEmoji(w)}
              </span>
              <span className="text-2xl font-black">{w.text}</span>
            </button>
          );
        })}
      </div>
      {chosen && chosen !== target.id && (
        <p className="text-lg font-bold text-emerald-700" data-testid="niv-try-again">
          בוא ננסה יחד 💚
        </p>
      )}
    </section>
  );
}

function SayThreeStep({ step, childId, words, mission, onRecord, onAdvance }: StepViewProps) {
  const word = step.wordId ? words[step.wordId] : undefined;
  if (!word) {
    onAdvance();
    return null;
  }
  return (
    <section className="flex flex-1 flex-col items-center gap-3 text-center">
      <h2 className="text-xl font-black">נגיד ביחד, שלוש פעמים</h2>
      <WordCard word={word} theme="garden" compact />
      <RecordRateBlock
        childId={childId}
        reps={step.reps ?? 3}
        intro="say_together"
        positions={word.positions as SoundPosition[]}
        targetText={word.textWithNikud ?? word.text}
        promptType="word"
        refs={{ wordId: word.id }}
        sound={mission.sound}
        onRecord={onRecord}
        onAdvance={onAdvance}
        ratingTheme="garden"
        ratingOptions={NIV_RATINGS}
      />
    </section>
  );
}

