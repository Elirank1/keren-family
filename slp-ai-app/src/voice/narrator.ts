// One voice channel for everything the avatar says. A new utterance stops the
// previous one, so lines never talk over each other, and a screen can wait for
// the narration before it starts its own (e.g. after "Mission start!").
//
// Guidance lines are bilingual: English first, Hebrew right after it. The boys
// hear the English phrase and immediately get its meaning in Hebrew.
import { getAudioCtx, playUrl, type Playing } from '@/lib/audio';
import { assetUrl, isMuted, loadMediaManifest } from '@/lib/media';
import { getVoiceClip, lineClipUrl } from './voice';
import { cancelDeviceSpeech } from './deviceSpeech';
import LINES from './lines.json';

export type LineId = keyof typeof LINES;

interface Line {
  text: string; // Hebrew, shown in the bubble
  speak: string; // Hebrew with niqqud, for the generator
  en?: string; // English, said first
  legacy?: string; // older English narration clip (generated-assets manifest), used until the new one exists
}

export function lineInfo(id: LineId): Line {
  return LINES[id] as Line;
}

// The clips for a line, in play order: English (if any), then Hebrew.
// heOnly: just the Hebrew (right after a word model, so the word is followed
// directly by "עכשיו אתה" with no English in between).
export async function lineUrls(id: LineId, heOnly = false): Promise<string[]> {
  const l = lineInfo(id);
  const urls: string[] = [];
  if (l.en && !heOnly) {
    const en = await getVoiceClip(`line:${id}@en`);
    if (en) urls.push(lineClipUrl(en));
    else if (l.legacy) {
      await loadMediaManifest();
      const u = assetUrl(l.legacy);
      if (u) urls.push(u);
    }
  }
  const he = await getVoiceClip(`line:${id}`);
  if (he) urls.push(lineClipUrl(he));
  return urls;
}

let current: Playing | null = null;
let gen = 0;
let sequence: Promise<void> = Promise.resolve();

// ---- What the companion sees: the live voice, and the caption ----
let voiceAnalyser: AnalyserNode | null = null;
export function getVoiceAnalyser(): AnalyserNode | null {
  const c = getAudioCtx();
  if (!c) return null;
  if (!voiceAnalyser || voiceAnalyser.context !== c) {
    voiceAnalyser = c.createAnalyser();
    voiceAnalyser.fftSize = 1024;
  }
  return voiceAnalyser;
}

export interface Caption {
  he: string;
  en?: string;
}
let caption: Caption | null = null;
const listeners = new Set<() => void>();
export function setCaption(c: Caption | null): void {
  caption = c;
  listeners.forEach((l) => l());
}
export function getCaption(): Caption | null {
  return caption;
}
export function subscribeCaption(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function isVoicePlaying(): boolean {
  return current !== null;
}

// Play one clip on the shared channel (stops whatever was playing). Every
// clip also feeds the companion's analyser, so its mouth follows any voice.
export async function playVoice(url: string, analyser?: AnalyserNode): Promise<Playing | null> {
  const my = ++gen;
  current?.stop();
  current = null;
  cancelDeviceSpeech();
  const shared = getVoiceAnalyser();
  const taps = [analyser, shared].filter(Boolean) as AnalyserNode[];
  const p = await playUrl(url, taps);
  if (my !== gen) {
    p?.stop();
    return null;
  }
  current = p;
  void p?.done.then(() => {
    if (current === p) current = null;
  });
  return p;
}

export function stopVoice(): void {
  gen++;
  cancelDeviceSpeech();
  current?.stop();
  current = null;
}

// Say a guidance line (EN → HE) without a face. Resolves when it has finished
// or was interrupted.
export function narrate(id: LineId): Promise<void> {
  const l = lineInfo(id);
  setCaption({ he: l.text, en: l.en });
  const run = (async () => {
    if (isMuted()) return;
    const urls = await lineUrls(id);
    for (const url of urls) {
      const p = await playVoice(url);
      if (!p) return; // interrupted or audio unavailable
      const myGen = gen;
      await p.done;
      if (gen !== myGen) return; // something else took the channel
    }
  })();
  sequence = run;
  return run;
}

// Wait for a narration in progress (capped, so nothing can hang on it).
export function voiceIdle(maxMs = 6000): Promise<void> {
  return Promise.race([sequence, new Promise<void>((r) => setTimeout(r, maxMs))]);
}
