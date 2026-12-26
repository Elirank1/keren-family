import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { repo } from '@/db/repo';
import { Spinner } from '@/components/ui';
import { SoundBadge } from '@/components/SoundBadge';
import { BackLink, PageHero } from '@/components/PageHero';
import type {
  ModelAudio,
  PracticePhrase,
  PracticeSentence,
  PracticeStory,
  PracticeWord,
  TargetSound,
} from '@/lib/types';

const SOUNDS: TargetSound[] = ['s', 'sh', 'ts', 'ch'];

type Kind = 'story' | 'sentence' | 'phrase' | 'word' | 'model';
interface Item {
  kind: Kind;
  id: string;
  sound: TargetSound;
  text: string;
  nikud?: string;
  ages?: string[];
  approved: boolean;
  enabled: boolean;
  blobId?: string;
}

const toItems = (
  s: PracticeSentence[],
  w: PracticeWord[],
  m: ModelAudio[],
  ph: PracticePhrase[],
  st: PracticeStory[],
): Item[] => [
  ...st.map((x) => ({
    kind: 'story' as const,
    id: x.id,
    sound: x.sound,
    text: `${x.title}\n${x.sentences.map((l) => l.textWithNikud ?? l.text).join(' ')}`,
    ages: x.ageBands,
    approved: x.clinicianApproved,
    enabled: x.enabled ?? true,
  })),
  ...ph.map((x) => ({
    kind: 'phrase' as const,
    id: x.id,
    sound: x.sound,
    text: x.text,
    nikud: x.textWithNikud,
    ages: x.ageBands,
    approved: x.clinicianApproved,
    enabled: x.enabled ?? true,
  })),
  ...s.map((x) => ({
    kind: 'sentence' as const,
    id: x.id,
    sound: x.sound,
    text: x.text,
    nikud: x.textWithNikud,
    ages: x.ageBands,
    approved: x.clinicianApproved,
    enabled: x.enabled ?? true,
  })),
  ...w.map((x) => ({
    kind: 'word' as const,
    id: x.id,
    sound: x.sound,
    text: x.text,
    nikud: x.textWithNikud,
    ages: x.ageBands,
    approved: x.clinicianApproved,
    enabled: x.enabled ?? true,
  })),
  ...m.map((x) => ({
    kind: 'model' as const,
    id: x.id,
    sound: x.sound,
    text: x.label ?? '',
    approved: x.clinicianApproved,
    enabled: true,
    blobId: x.blobId,
  })),
];

const GROUPS: { kind: Kind; title: string; hint: string }[] = [
  {
    kind: 'story',
    title: 'סיפורים (שלב השיחה)',
    hint: 'קריאה רציפה: האם הסיפור טבעי, ומכיל את צליל היעד בלי צלילים מתחרים?',
  },
  {
    kind: 'phrase',
    title: 'צירופים',
    hint: '2–3 מילים: בדקו ניקוד ושאין צליל שורקני מתחרה בצירוף.',
  },
  {
    kind: 'sentence',
    title: 'משפטים',
    hint: 'בדקו ניקוד, טבעיות, ושצליל היעד מופיע בפוזיציות הנכונות.',
  },
  { kind: 'word', title: 'מילים', hint: 'בדקו ניקוד ושהמילה מוכרת בגיל הילד.' },
  {
    kind: 'model',
    title: 'הקלטות דוגמה של ההורים',
    hint: 'האזינו: האם זו דוגמה נכונה של הצליל?',
  },
];

// One place for the clinician to review everything the app practises with.
// Approval is the clinician's record; hiding takes an item out of practice.
export default function ClinicianReview() {
  const navigate = useNavigate();
  const [items, setItems] = useState<Item[] | null>(null);
  const [pendingAtOpen, setPendingAtOpen] = useState<Set<string>>(new Set());
  const [sound, setSound] = useState<TargetSound>('s');
  const [onlyPending, setOnlyPending] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const [s, w, m, ph, st] = await Promise.all([
        repo.getAllSentences(),
        repo.getWords(),
        repo.getModelAudioList(),
        repo.getAllPhrases(),
        repo.getAllStories(),
      ]);
      const all = toItems(s, w, m, ph, st);
      // Items stay on screen after approval until the page is reopened, so the
      // list does not jump under the clinician's finger.
      setPendingAtOpen(new Set(all.filter((i) => !i.approved).map((i) => `${i.kind}:${i.id}`)));
      setItems(all);
      const firstPending = SOUNDS.find((x) => all.some((i) => i.sound === x && !i.approved));
      if (firstPending) setSound(firstPending);
    })();
  }, []);

  if (!items) return <Spinner />;

  const patch = async (item: Item, p: { approved?: boolean; enabled?: boolean; nikud?: string }) => {
    setItems((prev) => prev!.map((i) => (i.kind === item.kind && i.id === item.id ? { ...i, ...p } : i)));
    const dbPatch = {
      ...(p.approved !== undefined ? { clinicianApproved: p.approved } : {}),
      ...(p.enabled !== undefined ? { enabled: p.enabled } : {}),
      ...(p.nikud !== undefined ? { textWithNikud: p.nikud } : {}),
    };
    if (item.kind === 'sentence') await repo.updateSentence(item.id, dbPatch);
    else if (item.kind === 'phrase') await repo.updatePhrase(item.id, dbPatch);
    else if (item.kind === 'story')
      await repo.updateStory(item.id, {
        ...(p.approved !== undefined ? { clinicianApproved: p.approved } : {}),
        ...(p.enabled !== undefined ? { enabled: p.enabled } : {}),
      });
    else if (item.kind === 'word') await repo.updateWord(item.id, dbPatch);
    else if (p.approved !== undefined) await repo.setModelAudioApproved(item.id, p.approved);
  };

  const approveAll = async (list: Item[]) => {
    setBusy(true);
    try {
      await Promise.all(list.map((i) => patch(i, { approved: true })));
    } finally {
      setBusy(false);
    }
  };

  const approvedTotal = items.filter((i) => i.approved).length;
  const visible = items.filter((i) => i.sound === sound && (!onlyPending || pendingAtOpen.has(`${i.kind}:${i.id}`)));

  return (
    <main
      dir="rtl"
      className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 bg-slate-100 px-5 py-6 text-slate-900"
    >
      <BackLink onClick={() => navigate('/clinician')} label="חזרה לאזור הקלינאית" />
      <PageHero
        title="אישור תוכן"
        emoji="🩺"
        tone="teal"
        subtitle="כל המשפטים, המילים והקלטות הדוגמה שהאפליקציה מתרגלת איתם, במקום אחד. פריט שמסתירים יוצא מהתרגול מיד."
        progress={{
          done: approvedTotal,
          total: items.length,
          caption: 'אושרו',
          testId: 'review-progress',
        }}
      />

      <div className="sticky top-0 z-10 -mx-5 flex flex-col gap-2 bg-slate-100/95 px-5 py-2 backdrop-blur">
        <div className="grid grid-cols-4 gap-2" role="tablist" aria-label="בחירת צליל">
          {SOUNDS.map((s) => {
            const left = items.filter((i) => i.sound === s && !i.approved).length;
            return (
              <button
                key={s}
                role="tab"
                aria-selected={s === sound}
                onClick={() => setSound(s)}
                data-testid={`review-sound-${s}`}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 font-bold shadow-sm transition ${
                  s === sound
                    ? 'bg-teal-700 text-white ring-2 ring-teal-300'
                    : 'bg-white text-slate-700 ring-1 ring-slate-200'
                }`}
              >
                <SoundBadge sound={s} size="sm" />
                <span className="text-[11px]">{left ? `${left} ממתינים` : '✓ הכל אושר'}</span>
              </button>
            );
          })}
        </div>
        <div className="flex gap-2 text-sm font-bold" role="group" aria-label="תצוגה">
          {[
            [true, 'מה שחיכה לאישור'],
            [false, 'הכל'],
          ].map(([v, label]) => (
            <button
              key={String(v)}
              aria-pressed={onlyPending === v}
              onClick={() => setOnlyPending(v as boolean)}
              className={`min-h-11 rounded-full px-4 ring-1 transition ${
                onlyPending === v ? 'bg-slate-800 text-white ring-slate-900' : 'bg-white text-slate-700 ring-slate-200'
              }`}
            >
              {label as string}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 && (
        <p
          className="rounded-3xl bg-white p-6 text-center font-bold text-emerald-800 shadow-sm"
          data-testid="review-empty"
        >
          ✓ אין כאן מה לאשר. כל הכבוד!
        </p>
      )}

      {GROUPS.map((g) => {
        const list = visible.filter((i) => i.kind === g.kind);
        if (!list.length) return null;
        const pending = list.filter((i) => !i.approved);
        return (
          <section
            key={g.kind}
            className="flex flex-col gap-2"
            aria-label={g.title}
            data-testid={`review-group-${g.kind}`}
          >
            <div className="flex items-end gap-2 px-1">
              <div className="min-w-0 flex-1">
                <h2 className="font-black">
                  {g.title} <span className="text-sm font-bold text-slate-600">· {list.length}</span>
                </h2>
                <p className="text-xs text-slate-600">{g.hint}</p>
              </div>
              {pending.length > 1 && g.kind !== 'model' && (
                <button
                  onClick={() => void approveAll(pending)}
                  disabled={busy}
                  data-testid={`review-approve-all-${g.kind}`}
                  className="min-h-11 shrink-0 rounded-full bg-emerald-700 px-3.5 text-sm font-bold text-white shadow-sm active:scale-95 disabled:opacity-60"
                >
                  ✓ אישור כל {pending.length}
                </button>
              )}
            </div>
            {list.map((i) => (
              <ReviewRow key={`${i.kind}:${i.id}`} item={i} onPatch={(p) => void patch(i, p)} />
            ))}
          </section>
        );
      })}
    </main>
  );
}

function ReviewRow({
  item,
  onPatch,
}: {
  item: Item;
  onPatch: (p: { approved?: boolean; enabled?: boolean; nikud?: string }) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [nikud, setNikud] = useState(item.nikud ?? item.text);
  const [playing, setPlaying] = useState(false);

  const play = async () => {
    if (!item.blobId) return;
    const rec = await repo.getAudioBlob(item.blobId);
    if (!rec) return;
    const url = URL.createObjectURL(rec.blob);
    const a = new Audio(url);
    setPlaying(true);
    a.onended = () => {
      setPlaying(false);
      URL.revokeObjectURL(url);
    };
    void a.play().catch(() => setPlaying(false));
  };

  const shown = item.nikud || item.text;
  return (
    <article
      data-testid={`review-${item.kind}-${item.id}`}
      data-approved={item.approved}
      className={`rounded-3xl bg-white p-3.5 shadow-sm ring-1 transition ${
        item.approved ? 'ring-emerald-300' : !item.enabled ? 'bg-slate-50 ring-slate-300' : 'ring-slate-200/70'
      }`}
    >
      <div className="flex items-start gap-3">
        {item.kind === 'model' && (
          <button
            onClick={play}
            aria-label={`השמעת הדוגמה: ${item.text}`}
            className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-xl shadow-sm ring-1 active:scale-95 ${
              playing ? 'bg-teal-700 text-white ring-teal-800' : 'bg-teal-50 ring-teal-100'
            }`}
          >
            {playing ? '🔊' : '▶️'}
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p
            className={`font-black leading-snug ${item.kind === 'story' ? 'whitespace-pre-line text-base' : item.kind === 'sentence' || item.kind === 'phrase' ? 'text-xl' : 'text-2xl'} ${!item.enabled ? 'text-slate-600 line-through' : ''}`}
            lang="he"
          >
            {shown}
          </p>
          <p className="mt-1 flex flex-wrap gap-1.5 text-xs font-bold">
            {item.ages && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                גיל <span dir="ltr">{item.ages.join(' · ')}</span>
              </span>
            )}
            {item.approved ? (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">✓ מאושר</span>
            ) : (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">ממתין</span>
            )}
            {!item.enabled && (
              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-slate-700">מוסתר מהתרגול</span>
            )}
          </p>
        </div>
        <button
          onClick={() => onPatch({ approved: !item.approved })}
          aria-pressed={item.approved}
          aria-label={item.approved ? 'ביטול אישור' : 'אישור'}
          data-testid={`review-approve-${item.id}`}
          className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-xl font-black ring-1 transition active:scale-95 ${
            item.approved
              ? 'bg-emerald-700 text-white ring-emerald-800'
              : 'bg-emerald-50 text-emerald-800 ring-emerald-200'
          }`}
        >
          ✓
        </button>
      </div>

      {item.kind !== 'model' && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
          {editing ? (
            <form
              className="flex w-full items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                onPatch({ nikud: nikud.trim() });
                setEditing(false);
              }}
            >
              <input
                value={nikud}
                onChange={(e) => setNikud(e.target.value)}
                aria-label="תיקון ניקוד"
                data-testid={`review-nikud-input-${item.id}`}
                autoFocus
                className="h-12 min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3 text-lg focus:border-teal-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-200"
              />
              <button type="submit" className="min-h-11 rounded-full bg-teal-700 px-4 text-sm font-bold text-white">
                שמירה
              </button>
            </form>
          ) : (
            <>
              {item.kind !== 'story' && (
                <button
                  onClick={() => setEditing(true)}
                  data-testid={`review-nikud-${item.id}`}
                  className="min-h-11 rounded-full bg-white px-3.5 text-sm font-bold text-slate-700 ring-1 ring-slate-200 active:scale-95"
                >
                  ✏️ תיקון ניקוד
                </button>
              )}
              <button
                onClick={() => onPatch({ enabled: !item.enabled })}
                aria-pressed={!item.enabled}
                data-testid={`review-hide-${item.id}`}
                className={`mr-auto min-h-11 rounded-full px-3.5 text-sm font-bold ring-1 active:scale-95 ${
                  item.enabled ? 'bg-white text-rose-700 ring-rose-100' : 'bg-slate-800 text-white ring-slate-900'
                }`}
              >
                {item.enabled ? '🚫 להסתיר מהתרגול' : '↩️ להחזיר לתרגול'}
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
