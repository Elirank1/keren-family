import type { AcousticCheck, ChildId, PromptType, TargetSound } from '@/lib/types';
import { SHARP } from '@/lib/sibilant';

const LETTER: Record<TargetSound, string> = { s: 'ס', sh: 'ש', ts: 'צ', ch: 'צ׳' };

// What the app heard, said to the child in his own register. Lavi gets a
// concrete tip when it did not sound right; Niv only ever hears the positive.
export function SystemCheck({
  check,
  childId,
  sound,
  promptType,
  onRetry,
}: {
  check: AcousticCheck | 'pending' | null;
  childId: ChildId;
  sound: TargetSound;
  promptType: PromptType;
  onRetry?: () => void;
}) {
  if (check === null) return null;
  const arena = childId === 'lavi';
  if (check === 'pending') {
    return (
      <p className="text-sm font-bold opacity-70" data-testid="system-check-pending">
        👂 מקשיב…
      </p>
    );
  }
  const L = LETTER[sound];
  const sharp = SHARP[sound];
  const short = promptType === 'isolated_sound' && check.found && check.durationMs < 450;
  let icon = '👂';
  let msg = '';
  let good = false;
  switch (check.verdict) {
    case 'good':
      good = true;
      icon = sharp ? '⚡' : '🌬️';
      msg = short ? `יופי של ${L}! עכשיו יותר ארוך` : sharp ? `שריקה חדה — בדיוק ${L}!` : `רשרוש רך — בדיוק ${L}!`;
      break;
    case 'like_sh':
      msg = `נשמע קצת כמו ש. חיוך גדול, לשון בבית, ועוד פעם 😁`;
      break;
    case 'like_s':
      msg = `נשמע קצת כמו ס. שפתיים קדימה כמו נשיקה, ועוד פעם 😘`;
      break;
    case 'no_hiss':
      msg = `לא שמעתי שריקה. שיניים סגורות ונושפים חזק 💨`;
      break;
    case 'different':
      msg = `נשמע שונה מהפעמים שהצלחת. עוד ניסיון?`;
      break;
    default:
      msg = 'לא הייתי בטוח — ההורה יחליט 🙂';
  }
  // Niv (3.5): positive-only feedback.
  if (!arena && !good) {
    return (
      <p className="text-lg font-black" data-testid="system-check" data-verdict={check.verdict}>
        👏 ניסית! בוא נגיד שוב ביחד
      </p>
    );
  }
  return (
    <div
      className={`flex w-full max-w-sm flex-col items-center gap-1.5 rounded-3xl px-4 py-3 text-center ${
        good
          ? arena
            ? 'bg-cyan-400/15 ring-2 ring-cyan-300/60'
            : 'bg-emerald-50 ring-2 ring-emerald-300'
          : arena
            ? 'bg-white/10 ring-1 ring-white/15'
            : 'bg-white shadow'
      }`}
      data-testid="system-check"
      data-verdict={check.verdict}
    >
      <p className="text-lg font-black">
        <span aria-hidden="true">{icon}</span> {msg}
      </p>
      {arena && !good && check.verdict !== 'unclear' && onRetry && (
        <button onClick={onRetry} data-testid="system-check-retry" className="rounded-full bg-white/15 px-4 py-1.5 text-sm font-black">
          🎙️ עוד ניסיון
        </button>
      )}
      <p className="text-[11px] opacity-60">
        הבדיקה של האפליקציה{check.basis === 'child' ? ' · לפי ההקלטות הקודמות שלך' : ''} · ההורה מחליט
      </p>
    </div>
  );
}
