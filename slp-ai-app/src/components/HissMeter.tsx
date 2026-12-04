import { useEffect, useRef, useState } from 'react';
import type { TargetSound } from '@/lib/types';
import { getAudioCtx } from '@/lib/audio';
import { DEFAULT_BOUNDARY_HZ, SHARP, sharpness, spectrumFeatures } from '@/lib/sibilant';

const LETTER: Record<TargetSound, string> = { s: 'ס', sh: 'ש', ts: 'צ', ch: 'צ׳' };

// Live "hiss meter" while the child records: where the hiss sits between a
// soft hush (ש) and a sharp hiss (ס), with the target zone lit. Instant,
// visual feedback the child can steer by — no score, no failure state.
export function HissMeter({ stream, sound, theme }: { stream: MediaStream; sound: TargetSound; theme: 'arena' | 'garden' }) {
  const [pos, setPos] = useState<number | null>(null); // 0 soft … 1 sharp, null = no hiss now
  const [hits, setHits] = useState(0); // frames in the target zone (for the glow)
  const raf = useRef(0);

  useEffect(() => {
    const ctx = getAudioCtx();
    if (!ctx) return;
    let src: MediaStreamAudioSourceNode;
    try {
      src = ctx.createMediaStreamSource(stream);
    } catch {
      return;
    }
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    an.smoothingTimeConstant = 0.3;
    src.connect(an); // analysis only: not connected to the speakers
    const db = new Float32Array(an.frequencyBinCount);
    const power = new Float64Array(an.frequencyBinCount);
    let floor = Infinity;
    let smooth = 0;
    let quiet = 0;
    const tick = () => {
      an.getFloatFrequencyData(db);
      for (let i = 0; i < db.length; i++) power[i] = Math.pow(10, db[i]! / 10);
      const f = spectrumFeatures(power, ctx.sampleRate);
      floor = Math.min(floor * 1.01, f.energy || floor); // slowly rising floor estimate
      const hiss = f.hiRatio > 0.75 && f.energy > floor * 8;
      if (hiss) {
        smooth = smooth ? smooth * 0.7 + f.centroidHz * 0.3 : f.centroidHz;
        quiet = 0;
        const p = sharpness(smooth);
        setPos(p);
        const inZone = SHARP[sound] ? smooth >= DEFAULT_BOUNDARY_HZ : smooth < DEFAULT_BOUNDARY_HZ;
        if (inZone) setHits((h) => h + 1);
      } else if (++quiet > 8) {
        smooth = 0;
        setPos(null);
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf.current);
      src.disconnect();
    };
  }, [stream, sound]);

  const arena = theme === 'arena';
  const sharpTarget = SHARP[sound];
  const boundary = sharpness(DEFAULT_BOUNDARY_HZ) * 100;
  const inZone = pos !== null && (sharpTarget ? pos * 100 >= boundary : pos * 100 < boundary);

  return (
    <div className="flex w-full max-w-xs flex-col gap-1" data-testid="hiss-meter" data-in-zone={inZone} aria-hidden="true">
      <div className={`flex justify-between text-xs font-black ${arena ? 'text-slate-300' : 'text-slate-500'}`}>
        <span>🌬️ רך (ש)</span>
        <span>חד (ס) ⚡</span>
      </div>
      <div className={`relative h-7 overflow-hidden rounded-full ${arena ? 'bg-slate-800 ring-1 ring-white/10' : 'bg-white ring-1 ring-slate-200'}`}>
        {/* the target zone for this sound */}
        <div
          className={`absolute inset-y-0 transition-colors ${inZone ? (arena ? 'bg-cyan-400/50' : 'bg-emerald-400/50') : arena ? 'bg-cyan-400/15' : 'bg-emerald-300/25'}`}
          style={sharpTarget ? { right: `${boundary}%`, left: 0 } : { right: 0, width: `${boundary}%` }}
        />
        <span
          className={`absolute inset-y-0 flex items-center text-[10px] font-black opacity-70 ${sharpTarget ? 'left-2' : 'right-2'}`}
        >
          🎯 {LETTER[sound]}
        </span>
        {pos !== null && (
          <span
            className="absolute top-1/2 -translate-y-1/2 translate-x-1/2 text-xl transition-[right] duration-100"
            style={{ right: `${pos * 100}%` }}
            data-testid="hiss-marker"
          >
            {sharpTarget ? '⚡' : '🌬️'}
          </span>
        )}
      </div>
      <p className={`h-4 text-center text-xs font-bold ${inZone ? (arena ? 'text-cyan-300' : 'text-emerald-600') : 'opacity-0'}`}>
        {hits > 0 && inZone ? 'בדיוק שם! 🎯' : '·'}
      </p>
    </div>
  );
}
