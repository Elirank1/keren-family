// One shared WebAudio context for every voice in the app (avatar, coach lines,
// sound-secret narration, synthesised hiss).
//
// Why: iOS Safari only lets audio start from inside a tap. An <audio> element
// played after a timer or a route change is silently blocked. A WebAudio
// context, once resumed inside any tap, stays running — so we unlock it on the
// first touch anywhere and play everything as decoded buffers through it.

let ctx: AudioContext | null = null;

export function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    return ctx;
  } catch {
    return null;
  }
}

// Call inside a user gesture. Resumes the context and plays one silent sample,
// which is what finally unmutes WebAudio on iOS.
export function unlockAudio(): void {
  const c = getAudioCtx();
  if (!c) return;
  if (c.state !== 'running') void c.resume().catch(() => {});
  try {
    const src = c.createBufferSource();
    src.buffer = c.createBuffer(1, 1, 22050);
    src.connect(c.destination);
    src.start(0);
  } catch {
    // ignore
  }
}

let installed = false;
export function installAudioUnlock(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const opts = { capture: true, passive: true } as const;
  for (const ev of ['pointerdown', 'touchend', 'keydown'] as const) window.addEventListener(ev, unlockAudio, opts);
}

// Is the context able to make sound right now? Gives a suspended context a
// short chance to resume (it may have been unlocked a moment ago).
export async function audioReady(c: AudioContext): Promise<boolean> {
  if (c.state === 'running') return true;
  try {
    await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 250))]);
  } catch {
    // ignore
  }
  return (c.state as AudioContextState) === 'running';
}

const buffers = new Map<string, Promise<AudioBuffer>>();
export function loadBuffer(url: string): Promise<AudioBuffer> {
  const c = getAudioCtx();
  if (!c) return Promise.reject(new Error('no audio'));
  let p = buffers.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`audio ${r.status}`);
        return r.arrayBuffer();
      })
      // Safari's decodeAudioData is callback-based on older versions.
      .then((ab) => new Promise<AudioBuffer>((res, rej) => c.decodeAudioData(ab, res, rej)));
    p.catch(() => buffers.delete(url));
    buffers.set(url, p);
  }
  return p;
}

export interface Playing {
  stop: () => void;
  done: Promise<void>;
}

// Play a URL through the shared context, optionally via an analyser (lip-sync).
export async function playUrl(url: string, analyser?: AnalyserNode): Promise<Playing | null> {
  const c = getAudioCtx();
  if (!c || !(await audioReady(c))) return null;
  let buf: AudioBuffer;
  try {
    buf = await loadBuffer(url);
  } catch {
    return null;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  if (analyser) {
    src.connect(analyser);
    analyser.connect(c.destination);
  } else src.connect(c.destination);
  let resolveDone: () => void = () => {};
  const done = new Promise<void>((r) => (resolveDone = r));
  src.onended = () => resolveDone();
  src.start();
  return {
    stop: () => {
      try {
        src.stop();
      } catch {
        // already stopped
      }
      resolveDone();
    },
    done,
  };
}
