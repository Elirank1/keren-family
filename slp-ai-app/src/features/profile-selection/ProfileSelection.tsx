import { lazy, Suspense, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { hasWebGL } from '@/world/webgl';

const HomeScene = lazy(() => import('./HomeScene'));

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The home page: a small floating island in 3D (tap the lion or the turtle),
// with large, glassy choice cards underneath and the adult entrances at the
// bottom. Without WebGL the cards alone carry the page.
export default function ProfileSelection() {
  const navigate = useNavigate();
  const webgl = useMemo(hasWebGL, []);
  const reduced = useMemo(prefersReducedMotion, []);

  return (
    <main dir="rtl" className="home-sky relative flex min-h-screen flex-col overflow-hidden text-white">
      <div className="home-stars" aria-hidden="true" />
      <header className="relative z-10 px-5 pt-7 text-center">
        <p className="text-sm font-bold tracking-[0.3em] text-cyan-200/80">SLP-AI</p>
        <h1 className="mt-1 text-4xl font-black tracking-tight drop-shadow-[0_4px_18px_rgba(34,211,238,0.35)]">מי מתרגל היום?</h1>
      </header>

      <div className="relative z-10 h-[42vh] min-h-[16rem] w-full" data-testid="home-scene">
        {webgl ? (
          <Suspense fallback={<IslandFallback />}>
            <HomeScene onLavi={() => navigate('/lavi/today')} onNiv={() => navigate('/niv/today')} reducedMotion={reduced} />
          </Suspense>
        ) : (
          <IslandFallback />
        )}
      </div>

      <div className="relative z-10 mx-auto -mt-4 grid w-full max-w-xl grid-cols-2 gap-3 px-5">
        <button
          onClick={() => navigate('/lavi/today')}
          data-testid="select-lavi"
          className="home-card group flex flex-col items-center gap-1 rounded-[2rem] bg-gradient-to-b from-indigo-500/90 to-cyan-600/90 p-4 shadow-xl shadow-cyan-900/40 ring-1 ring-cyan-200/40"
        >
          <span className="text-5xl transition group-active:scale-90" aria-hidden="true">🦁</span>
          <span className="text-3xl font-black">לביא</span>
          <span className="text-sm text-cyan-50/90">זירת הצלילים</span>
        </button>
        <button
          onClick={() => navigate('/niv/today')}
          data-testid="select-niv"
          className="home-card group flex flex-col items-center gap-1 rounded-[2rem] bg-gradient-to-b from-emerald-400/95 to-lime-500/90 p-4 text-emerald-950 shadow-xl shadow-emerald-900/40 ring-1 ring-lime-100/60"
        >
          <span className="text-5xl transition group-active:scale-90" aria-hidden="true">🐢</span>
          <span className="text-3xl font-black">ניב</span>
          <span className="text-sm text-emerald-900/80">גן החיות והצלילים</span>
        </button>
        <button
          onClick={() => navigate('/siblings/today')}
          data-testid="select-siblings"
          className="home-card col-span-2 flex items-center justify-center gap-3 rounded-[2rem] bg-gradient-to-l from-fuchsia-500/90 to-rose-400/90 p-4 shadow-xl shadow-fuchsia-900/30 ring-1 ring-rose-100/40"
        >
          <span className="text-4xl" aria-hidden="true">🦁🤝🐢</span>
          <span className="flex flex-col text-right">
            <span className="text-2xl font-black">מצב אחים</span>
            <span className="text-sm text-white/90">משחקים יחד — בלי תחרות</span>
          </span>
        </button>
      </div>

      <div className="relative z-10 mt-auto flex justify-center gap-3 px-5 pb-6 pt-6">
        <Link
          to="/parent/unlock"
          data-testid="open-parent"
          className="min-h-11 rounded-2xl bg-white/5 px-4 py-2.5 text-sm font-bold text-slate-200 ring-1 ring-white/15 backdrop-blur hover:bg-white/10"
        >
          🔒 אזור הורים
        </Link>
        <Link
          to="/clinician/unlock"
          data-testid="open-clinician"
          className="min-h-11 rounded-2xl bg-white/5 px-4 py-2.5 text-sm font-bold text-slate-200 ring-1 ring-white/15 backdrop-blur hover:bg-white/10"
        >
          🩺 אזור הקלינאית
        </Link>
      </div>
    </main>
  );
}

// A CSS-only island (no WebGL, or while the 3D scene loads).
function IslandFallback() {
  return (
    <div className="flex h-full items-center justify-center" data-testid="home-fallback">
      <div className="home-float relative flex h-40 w-72 items-end justify-around rounded-[50%] bg-gradient-to-b from-lime-600 to-emerald-800 pb-10 shadow-2xl shadow-black/50">
        <span className="text-6xl drop-shadow-lg" aria-hidden="true">🦁</span>
        <span className="text-6xl drop-shadow-lg" aria-hidden="true">🐢</span>
      </div>
    </div>
  );
}
