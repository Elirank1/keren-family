// The app's "ear" for the four target sounds. It does not recognise words; it
// measures the hiss itself, which is what separates the sounds:
//   ס / צ  → a sharp, high hiss (energy centred high, ~7–10 kHz in children)
//   ש / צ׳ → a soft, lower hush (~3.5–6.5 kHz)
//   no clear hiss → the air did not make a sound (often the tongue between the
//   teeth, or the sound was skipped)
// Defaults are population ranges; once the parent has rated a few attempts the
// app learns this child's own correct and typical-error productions (childEar).
import type { TargetSound } from './types';

export interface SibilantAnalysis {
  found: boolean; // a hiss segment was detected
  durationMs: number; // longest hiss
  centroidHz: number; // median spectral centroid of the hiss (2 kHz – 11 kHz)
  peakHz: number; // median spectral peak of the hiss
  flatness: number; // 0 (peaky, a clear whistle-like hiss) … 1 (flat noise)
  levelDb: number; // hiss loudness relative to the loudest moment (≤ 0)
}

export type Verdict = 'good' | 'like_sh' | 'like_s' | 'no_hiss' | 'unclear';

export const SHARP: Record<TargetSound, boolean> = { s: true, ts: true, sh: false, ch: false };

const N = 1024;
const HOP = 256;

// In-place iterative radix-2 FFT (re, im of length N).
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b]! * cr - im[b]! * ci;
        const ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

const HANN = (() => {
  const w = new Float64Array(N);
  for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  return w;
})();

export interface FrameFeatures {
  energy: number; // above 300 Hz
  hiRatio: number; // share of energy above 2 kHz
  centroidHz: number;
  peakHz: number;
  flatness: number;
}

// Features of one power spectrum (bins 0..N/2) at the given sample rate.
export function spectrumFeatures(power: ArrayLike<number>, sampleRate: number): FrameFeatures {
  const bins = power.length;
  const hz = sampleRate / 2 / (bins - 1);
  const lo = Math.max(1, Math.round(300 / hz));
  const b2k = Math.round(2000 / hz);
  const b11k = Math.min(bins - 1, Math.round(11000 / hz));
  let total = 0;
  let hi = 0;
  let wsum = 0;
  let peak = 0;
  let peakBin = b2k;
  let logSum = 0;
  let count = 0;
  for (let i = lo; i < bins; i++) {
    const p = power[i]!;
    total += p;
    if (i >= b2k) hi += p;
    if (i >= b2k && i <= b11k) {
      wsum += p * i * hz;
      logSum += Math.log(p + 1e-12);
      count++;
    }
  }
  // Peak of a lightly smoothed spectrum in the hiss band.
  for (let i = b2k + 2; i <= b11k - 2; i++) {
    const s = power[i - 2]! + power[i - 1]! + power[i]! + power[i + 1]! + power[i + 2]!;
    if (s > peak) {
      peak = s;
      peakBin = i;
    }
  }
  let bandSum = 0;
  for (let i = b2k; i <= b11k; i++) bandSum += power[i]!;
  const centroidHz = bandSum > 0 ? wsum / bandSum : 0;
  const arith = count ? bandSum / count : 0;
  const geo = count ? Math.exp(logSum / count) : 0;
  return {
    energy: total,
    hiRatio: total > 0 ? hi / total : 0,
    centroidHz,
    peakHz: peakBin * hz,
    flatness: arith > 0 ? geo / arith : 0,
  };
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export interface HissSegment {
  startMs: number;
  durationMs: number;
  centroidHz: number;
  peakHz: number;
  flatness: number;
  levelDb: number;
}

// Analyse a mono recording: find every hiss segment. A word can hold more than
// one (צ׳יפס ends with ס); the judgement uses the one that matters for the
// target (see pickSegment).
export function hissSegments(samples: Float32Array, sampleRate: number): HissSegment[] {
  const frames: FrameFeatures[] = [];
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const power = new Float64Array(N / 2 + 1);
  for (let start = 0; start + N <= samples.length; start += HOP) {
    for (let i = 0; i < N; i++) {
      re[i] = samples[start + i]! * HANN[i]!;
      im[i] = 0;
    }
    fft(re, im);
    for (let i = 0; i <= N / 2; i++) power[i] = re[i]! * re[i]! + im[i]! * im[i]!;
    frames.push(spectrumFeatures(power, sampleRate));
  }
  if (!frames.length) return [];
  const energies = frames.map((f) => f.energy);
  const maxE = Math.max(...energies);
  if (maxE <= 0) return [];
  // Background: the quietest tenth of the frames.
  const floor = [...energies].sort((a, b) => a - b)[Math.floor(energies.length * 0.1)]!;
  // A hiss is far quieter than a vowel (often 15–25 dB) but almost all of its
  // energy is high. Room noise is mostly low (fans, voices) or very quiet.
  const isHiss = frames.map(
    (f) =>
      f.energy > maxE * 1e-3 &&
      ((f.hiRatio > 0.85 && (f.energy > floor * 2 || f.energy > maxE * 0.003)) || (f.hiRatio > 0.6 && f.energy > floor * 6)),
  );

  const segs: HissSegment[] = [];
  const msPerFrame = (HOP * 1000) / sampleRate;
  let runStart = -1;
  let gap = 0;
  const close = (end: number) => {
    const seg = frames.slice(runStart, end + 1).filter((_, k) => isHiss[runStart + k]);
    const durationMs = (end - runStart + 1) * msPerFrame;
    if (durationMs >= 45 && seg.length >= 3) {
      const segE = median(seg.map((f) => f.energy));
      segs.push({
        startMs: Math.round(runStart * msPerFrame),
        durationMs: Math.round(durationMs),
        centroidHz: Math.round(median(seg.map((f) => f.centroidHz))),
        peakHz: Math.round(median(seg.map((f) => f.peakHz))),
        flatness: Math.round(median(seg.map((f) => f.flatness)) * 1000) / 1000,
        levelDb: Math.round(10 * Math.log10(segE / maxE) * 10) / 10,
      });
    }
  };
  for (let i = 0; i < isHiss.length; i++) {
    if (isHiss[i]) {
      if (runStart < 0) runStart = i;
      gap = 0;
    } else if (runStart >= 0) {
      gap++;
      if (gap > 2) {
        close(i - gap);
        runStart = -1;
        gap = 0;
      }
    }
  }
  if (runStart >= 0) close(isHiss.length - 1 - gap);
  return segs;
}

export type SoundPosition = 'initial' | 'medial' | 'final';

// The segment that tells us about the target. When the word says where the
// target sits (initial / medial / final), look there: other consonants (ח, ק,
// a second sibilant) make hiss-like noise too. Among the candidates, take the
// one most like the target (sharpest for ס/צ, softest for ש/צ׳).
export function pickSegment(segs: HissSegment[], sound: TargetSound, positions?: SoundPosition[]): HissSegment | null {
  const real = segs.filter((s) => s.durationMs >= 60);
  let pool = real.length ? real : segs;
  if (!pool.length) return null;
  if (positions?.length && pool.length > 1) {
    const cand = new Set<HissSegment>();
    for (const p of positions) {
      if (p === 'initial') cand.add(pool[0]!);
      else if (p === 'final') cand.add(pool[pool.length - 1]!);
      else {
        // Medial: inside the word. Sibilants are the loudest hisses, so among
        // the non-final ones take the loudest (a ק release or ח is weaker).
        const inner = pool.slice(0, -1);
        cand.add(inner.reduce((b, x) => (x.levelDb > b.levelDb ? x : b)));
      }
    }
    pool = [...cand];
  }
  return pool.reduce((best, s) => (SHARP[sound] ? s.centroidHz > best.centroidHz : s.centroidHz < best.centroidHz) ? s : best);
}

export function analyzeSibilant(
  samples: Float32Array,
  sampleRate: number,
  sound: TargetSound,
  positions?: SoundPosition[],
): SibilantAnalysis {
  const seg = pickSegment(hissSegments(samples, sampleRate), sound, positions);
  if (!seg) return { found: false, durationMs: 0, centroidHz: 0, peakHz: 0, flatness: 0, levelDb: -99 };
  return { found: true, durationMs: seg.durationMs, centroidHz: seg.centroidHz, peakHz: seg.peakHz, flatness: seg.flatness, levelDb: seg.levelDb };
}

// Population defaults (overridden per child once there are rated examples).
export const DEFAULT_BOUNDARY_HZ = 6700;

export function defaultVerdict(a: SibilantAnalysis, sound: TargetSound): Verdict {
  if (!a.found) return 'no_hiss';
  const c = a.centroidHz;
  if (SHARP[sound]) {
    if (c >= DEFAULT_BOUNDARY_HZ + 200) return 'good';
    if (c < DEFAULT_BOUNDARY_HZ - 400) return 'like_sh';
    return 'unclear';
  }
  if (c <= DEFAULT_BOUNDARY_HZ - 100) return 'good';
  if (c > DEFAULT_BOUNDARY_HZ + 500) return 'like_s';
  return 'unclear';
}

// Where the hiss sits on the soft↔sharp scale, 0..1 (for the meter).
export function sharpness(centroidHz: number): number {
  return Math.min(1, Math.max(0, (centroidHz - 3000) / (10000 - 3000)));
}

// Decode a recorded blob to mono samples (browser).
export async function decodeToMono(blob: Blob, ctx: BaseAudioContext): Promise<{ samples: Float32Array; sampleRate: number }> {
  const buf = await new Promise<AudioBuffer>((resolve, reject) => {
    void blob.arrayBuffer().then((ab) => ctx.decodeAudioData(ab, resolve, reject));
  });
  const ch0 = buf.getChannelData(0);
  if (buf.numberOfChannels === 1) return { samples: ch0, sampleRate: buf.sampleRate };
  const mono = new Float32Array(ch0.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) mono[i] = mono[i]! + d[i]! / buf.numberOfChannels;
  }
  return { samples: mono, sampleRate: buf.sampleRate };
}
