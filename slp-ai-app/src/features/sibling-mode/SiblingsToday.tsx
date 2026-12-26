import type { ChildId } from '@/lib/types';
import { stickerForSession, type SessionSticker } from '@/lib/stickers';
import { StickerView } from '@/features/album/StickerView';
import { useNavigate } from 'react-router-dom';
import { useRef, useState } from 'react';
import { repo } from '@/db/repo';
import { useAsync } from '@/lib/useAsync';
import { uid, nowIso } from '@/lib/ids';
import { Button, Spinner } from '@/components/ui';
import { BackHome } from '@/components/BackHome';
import { TargetText, WordCard } from '@/components/WordCard';
import { Confetti, Medal } from '@/components/Reward';
import { AvatarFace } from '@/avatar/AvatarFace';
import { AudioRecorder } from '@/components/AudioRecorder';
import { ModelPlayback } from '@/components/ModelPlayback';
import { SoundBadge } from '@/components/SoundBadge';
import type { PracticeSentence, PracticeWord, TargetSound } from '@/lib/types';
import type { RecordingResult } from '@/lib/recorder';

type Phase = 'intro' | 'niv' | 'lavi' | 'done';

interface SiblingData {
  sound: TargetSound;
  nivWord: PracticeWord;
  laviSentence: PracticeSentence;
}

export default function SiblingsToday() {
  const navigate = useNavigate();
  const sessionIdRef = useRef(uid('session'));
  const attemptIdsRef = useRef<string[]>([]);
  const [phase, setPhase] = useState<Phase>('intro');
  const [meter, setMeter] = useState(0); // 0..2 shared turns
  // A shared practice earns each brother a sticker in his own album.
  const [stickers, setStickers] = useState<{ childId: ChildId; s: SessionSticker }[]>([]);

  const { data, loading } = useAsync(async (): Promise<SiblingData | null> => {
    const enabled = await repo.getEnabledSounds('niv');
    const sound: TargetSound = enabled[0] ?? 's';
    const words = await repo.getWordsBySound(sound);
    // A concrete word both can use; prefer one in the 3-4 band.
    const nivWord =
      words.find((w) => w.ageBands.includes('3-4') && (w.enabled ?? true)) ?? words[0];
    const sentences = await repo.getSentencesBySound(sound);
    const laviSentence = sentences[0];
    if (!nivWord || !laviSentence) return null;
    return { sound, nivWord, laviSentence };
  }, []);

  if (loading) return <Spinner />;
  if (!data) {
    return (
      <main dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-900 p-6 text-center text-white">
        <div>
          <p className="mb-4">אין כרגע צליל פעיל למצב אחים.</p>
          <Button onClick={() => navigate('/')}>חזרה לבית</Button>
        </div>
      </main>
    );
  }

  const { sound, nivWord, laviSentence } = data;

  const saveAttempt = async (
    childId: 'lavi' | 'niv',
    result: RecordingResult,
    refs: { wordId?: string; sentenceId?: string; promptType: 'word' | 'sentence' },
  ) => {
    const blobId = await repo.saveAudioBlob(result.blob, result.mimeType, 'attempt');
    const attempt = await repo.saveAttempt({
      childId,
      sound,
      wordId: refs.wordId,
      sentenceId: refs.sentenceId,
      promptType: refs.promptType,
      recordingBlobId: blobId,
      mimeType: result.mimeType,
      durationMs: result.durationMs,
      sessionId: sessionIdRef.current,
    });
    attemptIdsRef.current.push(attempt.id);
  };

  const finishSession = async () => {
    await repo.saveSession({
      id: sessionIdRef.current,
      childId: 'siblings',
      sound,
      missionId: `siblings_${sound}`,
      startedAt: nowIso(),
      completedAt: nowIso(),
      attemptIds: attemptIdsRef.current,
      participantChildIds: ['niv', 'lavi'],
    });
    const all = await repo.getAllSessions();
    setStickers(
      (['lavi', 'niv'] as ChildId[]).flatMap((c) => {
        const s = stickerForSession(c, all, sessionIdRef.current);
        return s ? [{ childId: c, s }] : [];
      }),
    );
  };

  return (
    <main
      dir="rtl"
      className="siblings-stage relative mx-auto flex min-h-screen max-w-2xl flex-col gap-4 overflow-hidden px-5 py-5 text-white"
    >
      <BackHome theme="arena" />
      <header className="text-center">
        <h1 className="text-3xl font-black">מצב אחים</h1>
        <p className="text-white/80">משחקים יחד, בלי תחרות</p>
      </header>

      {/* Both companions on one stage; whoever's turn it is steps forward. */}
      <div className="flex items-end justify-center gap-6" aria-hidden="true">
        {(['lavi', 'niv'] as const).map((c) => {
          const active = phase === c || phase === 'intro' || phase === 'done';
          return (
            <div
              key={c}
              className={`flex flex-col items-center transition duration-500 ${active ? 'scale-100 opacity-100' : 'scale-75 opacity-50'} ${phase === c ? '-translate-y-2' : ''}`}
            >
              <div className="motion-safe:animate-[companion-float_3.4s_ease-in-out_infinite]">
                <AvatarFace character={c === 'lavi' ? 'lion' : 'turtle'} viseme="rest" air={null} mood={phase === 'done' ? 'happy' : 'idle'} size={phase === c ? 120 : 96} />
              </div>
              <span className={`mt-1 rounded-full px-3 py-0.5 text-sm font-black ${c === 'lavi' ? 'bg-indigo-500/40' : 'bg-emerald-500/40'}`}>
                {c === 'lavi' ? 'לביא' : 'ניב'}
              </span>
            </div>
          );
        })}
      </div>

      {/* Shared family meter: two halves that fill together — never a comparison. */}
      <div data-testid="shared-meter" className="flex items-center gap-2">
        <span className="text-sm font-bold">🏠 מד משפחתי</span>
        <div className="flex h-4 flex-1 gap-1">
          {/* same order as the faces above: Lavi's half under Lavi, Niv's under Niv */}
          {(['lavi', 'niv'] as const).map((c) => (
            <div key={c} className="flex-1 overflow-hidden rounded-full bg-white/15">
              <div
                className={`h-full rounded-full transition-all duration-700 ${c === 'niv' ? 'bg-gradient-to-l from-lime-300 to-emerald-400' : 'bg-gradient-to-l from-cyan-300 to-indigo-400'}`}
                style={{ width: meter >= (c === 'niv' ? 1 : 2) ? '100%' : '0%' }}
              />
            </div>
          ))}
        </div>
      </div>

      {phase === 'intro' && (
        <section className="step-enter flex flex-1 flex-col items-center justify-center gap-5 text-center">
          <SoundBadge sound={sound} size="lg" showName />
          <p className="max-w-md text-lg">
            קודם ניב אומר <strong>{nivWord.text}</strong>, ואז לביא אומר משפט עם אותו צליל. ביחד ממלאים את המד המשפחתי.
          </p>
          <Button variant="primary" onClick={() => setPhase('niv')} data-testid="siblings-start">
            מתחילים יחד 🚀
          </Button>
        </section>
      )}

      {phase === 'niv' && (
        <section className="step-enter flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <p className="text-xl font-black text-emerald-300">תור של ניב 🐢</p>
          <WordCard word={nivWord} theme="garden" />
          <ModelPlayback sound={sound} promptType="word" wordId={nivWord.id} theme="garden" />
          <AudioRecorder
            promptType="word"
            theme="garden"
            onSave={async (r) => {
              await saveAttempt('niv', r, { wordId: nivWord.id, promptType: 'word' });
              setMeter(1);
              setPhase('lavi');
            }}
          />
          <button
            onClick={() => {
              setMeter(1);
              setPhase('lavi');
            }}
            className="text-sm underline opacity-70"
          >
            אפשר לדלג היום
          </button>
        </section>
      )}

      {phase === 'lavi' && (
        <section className="step-enter flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <p className="text-xl font-black text-cyan-300">תור של לביא 🦁</p>
          <p className="word-pop rounded-3xl bg-white/10 p-5 text-2xl font-black leading-relaxed ring-1 ring-white/15" lang="he">
            <TargetText text={laviSentence.textWithNikud ?? laviSentence.text} sound={sound} />
          </p>
          <ModelPlayback sound={sound} promptType="sentence" sentenceId={laviSentence.id} theme="arena" />
          <AudioRecorder
            promptType="sentence"
            theme="arena"
            onSave={async (r) => {
              await saveAttempt('lavi', r, { sentenceId: laviSentence.id, promptType: 'sentence' });
              setMeter(2);
              await finishSession();
              setPhase('done');
            }}
          />
          <button
            onClick={async () => {
              setMeter(2);
              await finishSession();
              setPhase('done');
            }}
            className="text-sm underline opacity-70"
          >
            אפשר לדלג היום
          </button>
        </section>
      )}

      {phase === 'done' && (
        <section className="step-enter flex flex-1 flex-col items-center justify-center gap-5 text-center">
          <Confetti theme="arena" />
          <div className="reward-pop">
            <Medal letter="🤝" color="#d946ef" emoji="⭐" theme="arena" size={124} />
          </div>
          <h2 className="text-3xl font-black">סיימתם יחד!</h2>
          <p className="text-white/80">המד המשפחתי מלא. כל הכבוד לשניכם.</p>
          {stickers.length > 0 && (
            <div className="flex items-stretch justify-center gap-3" data-testid="siblings-stickers">
              {stickers.map(({ childId: c, s: st }, i) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => navigate(`/${c}/album`)}
                  data-testid={`siblings-sticker-${c}`}
                  aria-label={`מדבקה חדשה ל${c === 'lavi' ? 'לביא' : 'ניב'}: ${st.sticker.label}. לאלבום`}
                  className="flex min-w-[7.5rem] flex-col items-center gap-1 rounded-3xl bg-white/10 px-3 py-3 ring-1 ring-white/20 transition active:scale-95"
                >
                  <StickerView sticker={st.sticker} size={64} tilt={i ? 6 : -6} peel delay={0.3 + i * 0.35} />
                  <span className="text-sm font-black">{c === 'lavi' ? '🦁 לביא' : '🐢 ניב'}</span>
                  <span className="text-xs font-bold text-white/80"><bdi dir="ltr">+1</bdi> לאלבום</span>
                </button>
              ))}
            </div>
          )}
          <Button variant="primary" onClick={() => navigate('/')} data-testid="siblings-home">
            סיום 🏠
          </Button>
        </section>
      )}
    </main>
  );
}
