import { useCallback, useEffect, useRef, useState } from 'react';
import type { TargetSound } from '@/lib/types';
import { SOUND_POSE, type Viseme } from './visemes';
import { getAudioCtx, type Playing } from '@/lib/audio';
import { playVoice } from '@/voice/narrator';
import { cancelDeviceSpeech, speakHebrew } from '@/voice/deviceSpeech';

// Drives the avatar mouth from real audio: loudness opens the mouth, and when
// the energy shifts to high frequencies (a hiss) the mouth snaps to the target
// sound's articulation pose. With no audio it plays a demonstration of the pose.
export function useLipSync(sound: TargetSound) {
  const [viseme, setViseme] = useState<Viseme>('rest');
  const [air, setAir] = useState<'stream' | 'puff' | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const raf = useRef<number>(0);
  const playing = useRef<Playing | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const token = useRef(0);
  const pose = SOUND_POSE[sound];

  const stop = useCallback(() => {
    token.current++;
    cancelAnimationFrame(raf.current);
    timers.current.forEach(clearTimeout);
    timers.current = [];
    playing.current?.stop();
    playing.current = null;
    cancelDeviceSpeech();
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
    async (url: string): Promise<void> => {
      stop();
      const mine = token.current;
      setSpeaking(true);
      const ac = getAudioCtx();
      const analyser = ac?.createAnalyser() ?? null;
      if (analyser) analyser.fftSize = 1024;
      const p = ac ? await playVoice(url, analyser ?? undefined) : null;
      if (mine !== token.current) {
        p?.stop(); // stopped while loading
        return;
      }
      if (!p || !analyser || !ac) {
        // No audio possible right now (not unlocked yet, decode failure):
        // still show the mouth.
        return demonstrate();
      }
      playing.current = p;
      const bins = new Uint8Array(analyser.frequencyBinCount);
      const hiStart = Math.floor((3500 / (ac.sampleRate / 2)) * analyser.frequencyBinCount);
      const tick = () => {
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
        raf.current = requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
      await p.done;
      cancelAnimationFrame(raf.current);
      if (playing.current === p) playing.current = null;
      setViseme('rest');
      setAir(null);
      setSpeaking(false);
    },
    [demonstrate, pose, stop],
  );

  // Device speech (no audio to analyse): the mouth runs a speech-like cycle,
  // with the target pose on the hiss, for as long as the device is speaking.
  // Falls back to the silent demonstration when the device has no Hebrew voice.
  const speakText = useCallback(
    async (text: string, rate = 0.9): Promise<void> => {
      stop();
      const mine = token.current;
      setSpeaking(true);
      const cycle: Viseme[] = ['open', 'tap', pose.viseme, 'open', 'rest', 'tap'];
      let i = 0;
      const iv = setInterval(() => {
        const v = cycle[i++ % cycle.length]!;
        setViseme(v);
        setAir(v === pose.viseme ? pose.air : null);
      }, 140);
      const ok = await speakHebrew(text, rate);
      clearInterval(iv);
      if (mine !== token.current) return;
      setViseme('rest');
      setAir(null);
      setSpeaking(false);
      if (!ok) await demonstrate(1400);
    },
    [demonstrate, pose, stop],
  );

  return { viseme, air, speaking, speak, speakText, demonstrate, stop };
}
