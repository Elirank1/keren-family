import { useState } from 'react';
import { repo } from '@/db/repo';
import { Button } from '@/components/ui';

// Change the adults' code (the same code opens the parent and clinician areas).
export function PinSettings() {
  const [pin, setPin] = useState('');
  const [done, setDone] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.length !== 4) return;
    await repo.updateSettings({ parentPin: pin });
    setDone(true);
    setPin('');
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-2 rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="font-black">🔑 שינוי קוד הכניסה</h2>
      <p className="text-sm text-slate-500">אותו קוד פותח את אזור ההורים ואת אזור הקלינאית. מומלץ קוד שהילדים לא מכירים.</p>
      <div className="flex items-center gap-2">
        <input
          inputMode="numeric"
          maxLength={4}
          value={pin}
          data-testid="change-pin-input"
          onChange={(e) => { setDone(false); setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); }}
          placeholder="קוד חדש"
          className="w-32 rounded-xl border border-slate-200 px-3 py-2 text-center text-xl tracking-widest"
        />
        <Button type="submit" variant="secondary" disabled={pin.length !== 4} data-testid="change-pin-submit">עדכון קוד</Button>
        {done && <span className="text-emerald-600" role="status">עודכן ✓</span>}
      </div>
    </form>
  );
}
