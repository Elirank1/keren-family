import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { repo } from '@/db/repo';
import { useAsync } from '@/lib/useAsync';
import { uid } from '@/lib/ids';
import { Button, Spinner } from '@/components/ui';
import { SoundBadge } from '@/components/SoundBadge';
import type { AgeBand, PracticeWord, TargetSound } from '@/lib/types';
import { BackLink, PageHero } from '@/components/PageHero';

const SOUNDS: TargetSound[] = ['s', 'sh', 'ts', 'ch'];
const AGE_BANDS: AgeBand[] = ['3-4', '7-9'];

export default function ContentEditor() {
  const navigate = useNavigate();
  const [sound, setSound] = useState<TargetSound>('s');
  const { data, loading, reload } = useAsync(() => repo.getWordsBySound(sound), [sound]);

  if (loading || !data) return <Spinner />;

  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-2xl flex-col gap-5 bg-slate-100 px-5 py-6 text-slate-900">
      <BackLink onClick={() => navigate('/parent')} />
      <PageHero
        title="עריכת תוכן"
        emoji="✏️"
        tone="violet"
        subtitle="המילים שהילדים מתרגלים. אפשר לתקן ניקוד, לכבות מילה או להוסיף מילים מהחיים שלכם."
      />

      <div className="grid grid-cols-4 gap-2" role="tablist" aria-label="בחירת צליל">
        {SOUNDS.map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={s === sound}
            onClick={() => setSound(s)}
            data-testid={`content-sound-${s}`}
            className={`grid min-h-12 place-items-center rounded-2xl py-1.5 shadow-sm transition ${
              s === sound ? 'bg-violet-700 ring-2 ring-violet-300' : 'bg-white ring-1 ring-slate-200'
            }`}
          >
            <SoundBadge sound={s} size="sm" />
          </button>
        ))}
      </div>

      <AddWordForm sound={sound} onAdded={reload} />

      <p className="px-1 text-sm font-bold text-slate-700">
        {data.filter((w) => w.enabled ?? true).length} מילים פעילות מתוך {data.length}
      </p>
      <div className="flex flex-col gap-3">
        {data.map((w: PracticeWord) => (
          <WordRow key={w.id} word={w} onChanged={reload} />
        ))}
      </div>
    </main>
  );
}

function WordRow({ word, onChanged }: { word: PracticeWord; onChanged: () => void }) {
  const [text, setText] = useState(word.text);
  const [nikud, setNikud] = useState(word.textWithNikud ?? '');
  const [difficulty, setDifficulty] = useState<1 | 2 | 3>(word.difficulty);
  const [bands, setBands] = useState<AgeBand[]>(word.ageBands);
  const enabled = word.enabled ?? true;

  const persist = async (patch: Partial<PracticeWord>) => {
    await repo.putWord({ ...word, text, textWithNikud: nikud, difficulty, ageBands: bands, ...patch });
    onChanged();
  };

  const seg = (on: boolean) =>
    `min-h-11 min-w-11 rounded-full px-3 text-sm font-bold ring-1 transition active:scale-95 ${
      on ? 'bg-violet-700 text-white ring-violet-800' : 'bg-white text-slate-700 ring-slate-200'
    }`;

  return (
    <section
      data-testid={`word-row-${word.id}`}
      className={`rounded-3xl bg-white p-3.5 shadow-sm ring-1 transition ${enabled ? 'ring-slate-200/70' : 'bg-slate-50 ring-slate-300'}`}
    >
      <div className="flex items-center gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => persist({ text })}
          aria-label="טקסט המילה"
          className="h-12 min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3 text-lg font-black focus:border-violet-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-200"
        />
        <input
          value={nikud}
          onChange={(e) => setNikud(e.target.value)}
          onBlur={() => persist({ textWithNikud: nikud })}
          aria-label="ניקוד"
          placeholder="ניקוד"
          className="h-12 min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3 text-lg focus:border-violet-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-200"
        />
        <button
          onClick={() => persist({ enabled: !enabled })}
          data-testid={`word-toggle-${word.id}`}
          role="switch"
          aria-checked={enabled}
          aria-label={enabled ? 'המילה פעילה — לכיבוי' : 'המילה כבויה — להפעלה'}
          className={`min-h-11 shrink-0 rounded-full px-3.5 text-sm font-bold ring-1 transition active:scale-95 ${
            enabled ? 'bg-emerald-100 text-emerald-800 ring-emerald-200' : 'bg-slate-200 text-slate-700 ring-slate-300'
          }`}
        >
          {enabled ? '● פעיל' : '○ כבוי'}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <div className="flex items-center gap-1.5" role="group" aria-label="רמת קושי">
          <span className="text-xs font-bold text-slate-600">קושי</span>
          {([1, 2, 3] as const).map((d) => (
            <button
              key={d}
              aria-pressed={difficulty === d}
              onClick={() => {
                setDifficulty(d);
                void persist({ difficulty: d });
              }}
              className={seg(difficulty === d)}
            >
              {d}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5" role="group" aria-label="קבוצות גיל">
          <span className="text-xs font-bold text-slate-600">גיל</span>
          {AGE_BANDS.map((b) => {
            const on = bands.includes(b);
            return (
              <button
                key={b}
                aria-pressed={on}
                onClick={() => {
                  const next = on ? bands.filter((x) => x !== b) : [...bands, b];
                  setBands(next);
                  void persist({ ageBands: next });
                }}
                className={seg(on)}
              >
                <span dir="ltr">{b}</span>
              </button>
            );
          })}
        </div>
        {!word.clinicianApproved && (
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">ממתין לאישור קלינאית</span>
        )}
      </div>
    </section>
  );
}

function AddWordForm({ sound, onAdded }: { sound: TargetSound; onAdded: () => void }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const word: PracticeWord = {
      id: uid('word'),
      text: text.trim(),
      sound,
      positions: ['initial'],
      syllables: 1,
      ageBands: ['7-9'],
      difficulty: 2,
      category: 'parent_added',
      imageAsset: null,
      modelAudioAsset: null,
      clinicianApproved: false,
      enabled: true,
    };
    await repo.putWord(word);
    setText('');
    setOpen(false);
    onAdded();
  };

  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)} data-testid="add-word-open">
        ➕ הוספת מילה
      </Button>
    );
  }

  return (
    <form onSubmit={add} className="flex items-center gap-2 rounded-3xl bg-white p-4 shadow-sm">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="מילה חדשה"
        aria-label="מילה חדשה"
        data-testid="add-word-input"
        className="h-12 min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3 text-lg font-black focus:border-violet-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-200"
      />
      <Button type="submit" variant="primary" data-testid="add-word-submit">
        הוספה
      </Button>
      <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
        ביטול
      </Button>
    </form>
  );
}
