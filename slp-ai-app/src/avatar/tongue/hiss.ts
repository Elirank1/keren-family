// A real friction sound for the "air" step, synthesised on-device: shaped
// noise, high and narrow for ס, lower and wider for ש. No files, works offline.
import { isMuted } from '@/lib/media';

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  return ctx;
}

// Call from a tap handler. iOS Safari keeps an AudioContext silent until it is
// created/resumed inside a user gesture; a one-sample silent buffer seals it.
export function unlockAudio(): void {
  const c = getCtx();
  if (!c) return;
  if (c.state !== 'running') void c.resume();
  const b = c.createBuffer(1, 1, 22050);
  const src = c.createBufferSource();
  src.buffer = b;
  src.connect(c.destination);
  src.start(0);
}

export function playHiss(kind: 's' | 'sh', ms = 1400, onset = false): void {
  if (isMuted()) return;
  const c = getCtx();
  if (!c) return;
  if (c.state !== 'running') void c.resume();
  const len = Math.floor((c.sampleRate * ms) / 1000);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = kind === 's' ? 4200 : 1800;
  const peak = c.createBiquadFilter();
  peak.type = 'peaking';
  peak.frequency.value = kind === 's' ? 7000 : 3000;
  peak.Q.value = kind === 's' ? 1.6 : 0.9;
  peak.gain.value = 14;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = kind === 's' ? 11000 : 6500;
  const g = c.createGain();
  const t = c.currentTime;
  const end = t + ms / 1000;
  g.gain.setValueAtTime(0, t);
  // An affricate starts with a burst (the tongue's "tick"), then the hiss.
  g.gain.linearRampToValueAtTime(onset ? 0.5 : 0.22, t + (onset ? 0.01 : 0.09));
  if (onset) g.gain.linearRampToValueAtTime(0.2, t + 0.06);
  g.gain.setValueAtTime(0.22, end - 0.18);
  g.gain.linearRampToValueAtTime(0, end);
  src.connect(hp).connect(peak).connect(lp).connect(g).connect(c.destination);
  src.start(t);
  src.stop(end);
}
