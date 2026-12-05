// Last-resort voice for a word or sentence that has no recorded or generated
// clip yet: the device's own Hebrew speech (iOS ships one). The avatar must
// always say the word before "your turn"; a silent mouth is not a model.
//
// Never used for the isolated target sound, never when the parent rejected the
// clip for this item, and never in strict mode (synthetic voice only after
// approval) — those cases stay with the parent saying the word.

let primed = false;

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

function hebrewVoiceNow(): SpeechSynthesisVoice | undefined {
  const voices = synth()?.getVoices() ?? [];
  return voices.find((v) => /^he|^iw/i.test(v.lang));
}

// Voices load asynchronously (Chrome, sometimes iOS): wait briefly for them.
export async function hebrewVoice(maxWaitMs = 700): Promise<SpeechSynthesisVoice | undefined> {
  const s = synth();
  if (!s) return undefined;
  const now = hebrewVoiceNow();
  if (now || s.getVoices().length) return now;
  await new Promise<void>((resolve) => {
    const t = setTimeout(resolve, maxWaitMs);
    s.addEventListener?.(
      'voiceschanged',
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });
  return hebrewVoiceNow();
}

// iOS only allows speech that a tap started; one empty utterance inside the
// first tap unlocks it for the rest of the session.
export function primeDeviceSpeech(): void {
  const s = synth();
  if (primed || !s) return;
  primed = true;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    s.speak(u);
  } catch {
    // ignore
  }
}

export function cancelDeviceSpeech(): void {
  try {
    synth()?.cancel();
  } catch {
    // ignore
  }
}

const strip = (t: string) => t.replace(/[\p{Extended_Pictographic}️]/gu, '').trim();

/** Speak Hebrew text. Resolves true when it was spoken, false if this device cannot. */
export async function speakHebrew(text: string, rate = 0.9): Promise<boolean> {
  const s = synth();
  const voice = await hebrewVoice();
  if (!s || !voice) return false;
  cancelDeviceSpeech();
  const say = strip(text);
  return new Promise<boolean>((resolve) => {
    const u = new SpeechSynthesisUtterance(say);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = rate;
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(cap);
      resolve(ok);
    };
    // Some engines never fire onend: cap by a generous estimate of the length.
    const cap = setTimeout(() => done(true), 1500 + say.length * 160);
    u.onend = () => done(true);
    u.onerror = (e) => done(e.error === 'interrupted' || e.error === 'canceled');
    try {
      s.speak(u);
    } catch {
      done(false);
    }
  });
}
