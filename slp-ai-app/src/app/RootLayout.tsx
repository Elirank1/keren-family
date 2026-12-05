import { useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ensureSeeded } from '@/db/seed';
import { enforceRetention } from '@/lib/retention';

// Root loader runs once before any route renders: seed the local DB and
// (best-effort) request persistent storage. Failures here are non-fatal — the
// app should still load with whatever data exists.
export async function rootLoader() {
  await ensureSeeded();
  try {
    await enforceRetention();
  } catch {
    // Retention is best-effort; never block app start.
  }
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    try {
      await navigator.storage.persist();
    } catch {
      // Persistent storage denied — continue anyway.
    }
  }
  return null;
}

export function RootLayout() {
  const { pathname } = useLocation();
  // Transition between screens only: the first screen paints at once (an
  // entrance fade on app start only delays the first paint).
  const first = useRef(pathname);
  const animate = pathname !== first.current;
  if (animate) first.current = '';
  return (
    <div className="min-h-full" dir="rtl" lang="he">
      <div key={pathname} className={animate ? 'route-enter' : undefined}>
        <Outlet />
      </div>
    </div>
  );
}
