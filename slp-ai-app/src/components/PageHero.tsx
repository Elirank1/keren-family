import type { ReactNode } from 'react';

const TONES = {
  indigo: 'from-indigo-600 to-violet-600',
  teal: 'from-teal-700 to-cyan-600',
  emerald: 'from-emerald-700 to-teal-600',
  violet: 'from-violet-700 to-fuchsia-600',
  slate: 'from-slate-700 to-slate-600',
  rose: 'from-rose-700 to-pink-600',
} as const;

export interface PageHeroProps {
  title: string;
  subtitle?: ReactNode;
  emoji?: string;
  tone?: keyof typeof TONES;
  /** Optional progress ring (e.g. recorded / total). */
  progress?: { done: number; total: number; caption: string; testId?: string };
  children?: ReactNode;
}

// Shared header for the parent/clinician tool pages: one look across all of them.
export function PageHero({ title, subtitle, emoji, tone = 'indigo', progress, children }: PageHeroProps) {
  const pct = progress && progress.total > 0 ? Math.min(1, progress.done / progress.total) : 0;
  return (
    <header className={`relative overflow-hidden rounded-3xl bg-gradient-to-l ${TONES[tone]} p-5 text-white shadow-md`}>
      <div className="pointer-events-none absolute -left-10 -top-10 h-36 w-36 rounded-full bg-white/10" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-12 left-16 h-28 w-28 rounded-full bg-white/5" aria-hidden="true" />
      <div className="relative flex items-center gap-4">
        {/* With a progress ring the ring is the anchor; the emoji moves into the title. */}
        {emoji && !progress && (
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15 text-3xl" aria-hidden="true">
            {emoji}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-[1.375rem] font-black leading-tight sm:text-2xl">
            {emoji && progress && <span aria-hidden="true">{emoji} </span>}
            {title}
          </h1>
          {subtitle && <p className="mt-1 text-sm leading-relaxed text-white/90">{subtitle}</p>}
        </div>
        {progress && (
          <div
            className="relative grid h-[4.5rem] w-[4.5rem] shrink-0 place-items-center"
            data-testid={progress.testId}
            role="img"
            aria-label={`${progress.done} מתוך ${progress.total} ${progress.caption}`}
          >
            <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden="true">
              <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="3.5" />
              <circle
                cx="18"
                cy="18"
                r="15.5"
                fill="none"
                stroke="#fff"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={`${pct * 97.4} 97.4`}
                className="transition-[stroke-dasharray] duration-500"
              />
            </svg>
            <span className="text-center text-xs font-black leading-tight" aria-hidden="true">
              <span className="block text-lg">
                {progress.done}/{progress.total}
              </span>
              {progress.caption}
            </span>
          </div>
        )}
      </div>
      {children && <div className="relative mt-4">{children}</div>}
    </header>
  );
}

// Back link shared by the tool pages (44px target, readable contrast).
export function BackLink({ onClick, label = 'חזרה לאזור הורים' }: { onClick: () => void; label?: string }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full px-2 text-base font-bold text-slate-700 hover:bg-white/70"
    >
      <span aria-hidden="true">→</span> {label}
    </button>
  );
}
