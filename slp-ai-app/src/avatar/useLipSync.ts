import { useCallback, useEffect, useRef, useState } from 'react';
import type { TargetSound } from '@/lib/types';
import { SOUND_POSE, type Viseme } from './visemes';

// Drives the avatar mouth from real audio: loudness opens the mouth, and when
// the energy shifts to high frequencies (a hiss) the mouth snaps to the target
// sound's articulation pose. With no audio it plays a demonstration of the pose.
let ctx: AudioContext | null = null;
function audioCtx(): AudioContext | null {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    return ctx;
  } catch {
    return null;
  }
}

export function useLipSync(sound: TargetSound) {
  const [viseme, setViseme] = useState<Viseme>('rest');
  const [air, setAir] = useState<'stream' | 'puff' | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const raf = useRef<number>(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pose = SOUND_POSE[sound];

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    timers.current.forEach(clearTimeout);
    timers.current = [];
    audio.current?.pause();
    audio.current = null;
    setViseme('rest');
    setAir(null);
    setSpeaking(false);
  }, []);

  useEffect(() => stop, [stop]);

  // Show the articulation pose without audio (or when audio cannot play).
  const demonstrate = useCallback(
    (holdMs = 1600): Promise<void> =>
      new Promise((resolve) => {
        stop();
        setSpeaking(true);
        let t = 0;
        if (pose.onset) {
          setViseme(pose.onset);
          t = 220;
        }
        timers.current.push(
          setTimeout(() => {
            setViseme(pose.viseme);
            setAir(pose.air);
          }, t),
          setTimeout(() => {
            setViseme('rest');
            setAir(null);
            setSpeaking(false);
            resolve();
          }, t + holdMs),
        );
      }),
    [pose, stop],
  );

  const speak = useCallback(
    (url: string): Promise<void> =>
      new Promise((resolve) => {
        stop();
        const el = new Audio(url);
        el.crossOrigin = 'anonymous';
        audio.current = el;
        const ac = audioCtx();
        let analyser: AnalyserNode | null = null;
        if (ac) {
          try {
            void ac.resume();
            const src = ac.createMediaElementSource(el);
            analyser = ac.createAnalyser();
            analyser.fftSize = 1024;
            src.connect(analyser);
            analyser.connect(ac.destination);
          } catch {
            analyser = null;
          }
        }
        const bins = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
        const nyquist = (ac?.sampleRate ?? 44100) / 2;
        const hiStart = analyser ? Math.floor((3500 / nyquist) * analyser.frequencyBinCount) : 0;
        let flip = 0;

        const tick = () => {
          if (analyser && bins) {
            analyser.getByteFrequencyData(bins);
            let total = 0;
            let hi = 0;
            for (let i = 2; i < bins.length; i++) {
              total += bins[i]!;
              if (i >= hiStart) hi += bins[i]!;
            }
            const level = total / bins.length / 255;
            const hiRatio = total > 0 ? hi / total : 0;
            if (level < 0.04) {
              setViseme('rest');
              setAir(null);
            } else if (hiRatio > 0.42) {
              setViseme(pose.viseme);
              setAir(pose.air);
            } else {
              setViseme(level > 0.12 ? 'open' : 'tap');
              setAir(null);
            }
          } else {
            // No analyser (old Safari): a gentle talking cycle.
            flip = (flip + 1) % 16;
            setViseme(flip < 8 ? 'open' : 'rest');
          }
          raf.current = requestAnimationFrame(tick);
        };

        const done = () => {
          cancelAnimationFrame(raf.current);
          setViseme('rest');
          setAir(null);
          setSpeaking(false);
          resolve();
        };
        el.onended = done;
        el.onerror = () => {
          done();
        };
        setSpeaking(true);
        el.play()
          .then(() => {
            raf.current = requestAnimationFrame(tick);
          })
          .catch(() => {
            // Autoplay blocked or decode failure: fall back to the visual model.
            void demonstrate().then(resolve);
          });
      }),
    [demonstrate, pose, stop],
  );

  return { viseme, air, speaking, speak, demonstrate, stop };
}
