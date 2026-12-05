import { useEffect } from 'react';

// Keep the screen on while the child practises (a phone that dims and locks
// mid-mission breaks the flow). Re-acquired when the page becomes visible
// again; silently does nothing where the Screen Wake Lock API is missing.
export function useWakeLock(active = true): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let alive = true;
    const acquire = async () => {
      try {
        if (document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen');
        if (!alive) void lock?.release();
      } catch {
        // denied (low battery, not allowed): fine
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    void acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
