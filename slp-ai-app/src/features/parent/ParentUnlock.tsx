import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { repo } from '@/db/repo';
import { DEFAULT_PIN } from '@/db/seed';
import { setParentUnlocked } from './parentAuth';
import { BackHome } from '@/components/BackHome';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];

// The adults' door: four dots and a big keypad (no system keyboard popping up
// on the phone), with a gentle shake on a wrong code. Auto-enters on the 4th digit.
export default function ParentUnlock({ area = 'parent' }: { area?: 'parent' | 'clinician' }) {
  const clinician = area === 'clinician';
  const navigate = useNavigate();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [shake, setShake] = useState(0);
  const [isDefault, setIsDefault] = useState(false);

  useEffect(() => {
    void repo.getSettings().then((s) => setIsDefault(!s || s.parentPin === DEFAULT_PIN));
  }, []);

  const tryPin = async (code: string) => {
    const settings = await repo.getSettings();
    if (settings && code === settings.parentPin) {
      setParentUnlocked(true);
      navigate(clinician ? '/clinician' : '/parent');
    } else {
      setError(true);
      setShake((n) => n + 1);
      setPin('');
    }
  };

  const press = (k: string) => {
    if (k === '⌫') {
      setPin((p) => p.slice(0, -1));
      return;
    }
    if (!k || pin.length >= 4) return;
    setError(false);
    const next = pin + k;
    setPin(next);
    if (next.length === 4) setTimeout(() => void tryPin(next), 120);
  };

  return (
    <main dir="rtl" className="home-sky relative mx-auto flex min-h-screen flex-col gap-6 px-5 py-6 text-white">
      <BackHome theme="arena" />
      <div className="text-center">
        <div
          className={`mx-auto flex h-20 w-20 items-center justify-center rounded-3xl text-4xl shadow-xl ring-1 ring-white/15 ${
            clinician ? 'bg-gradient-to-b from-teal-500 to-emerald-700' : 'bg-gradient-to-b from-indigo-500 to-violet-700'
          }`}
          aria-hidden="true"
        >
          {clinician ? '🩺' : '🔒'}
        </div>
        <h1 className="mt-3 text-2xl font-black">{clinician ? 'אזור הקלינאית' : 'אזור הורים'}</h1>
        <p className="text-slate-300">מקישים קוד בן 4 ספרות</p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (pin.length === 4) void tryPin(pin);
        }}
        className="flex flex-col items-center gap-5"
      >
        {/* four dots; the real input sits on top for keyboards and screen readers */}
        <div key={shake} className={`relative flex gap-4 ${shake ? 'pin-shake' : ''}`} dir="ltr">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-5 w-5 rounded-full transition ${
                i < pin.length ? (error ? 'bg-rose-400' : 'scale-110 bg-cyan-300 shadow-[0_0_12px_rgba(103,232,249,0.8)]') : 'bg-white/15 ring-1 ring-white/25'
              }`}
            />
          ))}
          <label htmlFor="pin" className="sr-only">
            קוד
          </label>
          <input
            id="pin"
            data-testid="pin-input"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            autoComplete="off"
            value={pin}
            onChange={(e) => {
              setError(false);
              setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
            }}
            className="absolute inset-0 cursor-default bg-transparent text-transparent caret-transparent opacity-0"
          />
        </div>
        <p role="alert" data-testid={error ? 'pin-error' : undefined} className={`h-5 text-sm font-bold text-rose-300 ${error ? '' : 'invisible'}`}>
          קוד שגוי. אפשר לנסות שוב.
        </p>
        <div className="grid grid-cols-3 gap-3" dir="ltr">
          {KEYS.map((k, i) =>
            k ? (
              <button
                key={i}
                type="button"
                onClick={() => press(k)}
                aria-label={k === '⌫' ? 'מחיקה' : k}
                data-testid={`pin-key-${k === '⌫' ? 'del' : k}`}
                className="flex h-16 w-16 items-center justify-center rounded-full bg-white/10 text-2xl font-black ring-1 ring-white/10 backdrop-blur transition hover:bg-white/15 active:scale-90 active:bg-white/25"
              >
                {k}
              </button>
            ) : (
              <span key={i} />
            ),
          )}
        </div>
        <button
          type="submit"
          disabled={pin.length !== 4}
          data-testid="pin-submit"
          className="rounded-2xl bg-white/10 px-8 py-2.5 text-sm font-bold ring-1 ring-white/15 disabled:opacity-40"
        >
          כניסה
        </button>
      </form>
      {isDefault && (
        <p className="mt-auto text-center text-xs text-slate-400" data-testid="pin-default-hint">
          קוד התחלתי: {DEFAULT_PIN}. כדאי להחליף אותו בהגדרות הפרטיות, כדי שהילדים לא ייכנסו.
        </p>
      )}
    </main>
  );
}
