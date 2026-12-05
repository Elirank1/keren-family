import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActiveRecording,
  detectRecorderSupport,
  MAX_DURATION_MS,
  RecorderError,
  RECORDER_ERROR_HE,
  startRecording,
  type RecordingResult,
} from '@/lib/recorder';
import type { PromptType, TargetSound } from '@/lib/types';
import { HissMeter } from './HissMeter';
import { Button } from './ui';

type Phase = 'idle' | 'requesting' | 'recording' | 'recorded' | 'error';

export interface AudioRecorderProps {
  promptType: PromptType;
  // Called when the user confirms (saves) a recording.
  onSave: (result: RecordingResult) => void | Promise<void>;
  theme?: 'arena' | 'garden';
  /** Optional label shown above the controls. */
  label?: string;
  saveLabel?: string;
  /** Show the live hiss meter for this target sound while recording. */
  meterSound?: TargetSound;
}

export function AudioRecorder({
  promptType,
  onSave,
  theme = 'arena',
  label,
  saveLabel = 'שמירה',
  meterSound,
}: AudioRecorderProps) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<RecordingResult | null>(null);
  const [playUrl, setPlayUrl] = useState<string | null>(null);

  const activeRef = useRef<ActiveRecording | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const maxMs = MAX_DURATION_MS[promptType];

  const support = detectRecorderSupport();

  const clearTick = () => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
  };

  const revokeUrl = useCallback(() => {
    setPlayUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  // Clean up on unmount: never leave a microphone open between screens.
  useEffect(() => {
    return () => {
      clearTick();
      activeRef.current?.cancel();
      activeRef.current = null;
      revokeUrl();
    };
  }, [revokeUrl]);

  const finalize = useCallback(
    (rec: RecordingResult) => {
      clearTick();
      setStream(null);
      activeRef.current = null;
      setResult(rec);
      revokeUrl();
      setPlayUrl(URL.createObjectURL(rec.blob));
      setPhase('recorded');
    },
    [revokeUrl],
  );

  const handleStop = useCallback(async () => {
    const active = activeRef.current;
    if (!active) return;
    try {
      const rec = await active.stop();
      finalize(rec);
    } catch {
      setError(RECORDER_ERROR_HE.unknown);
      setPhase('error');
      clearTick();
    }
  }, [finalize]);

  const handleStart = useCallback(async () => {
    setError(null);
    setPhase('requesting');
    try {
      const active = await startRecording();
      activeRef.current = active;
      setStream(active.mediaStream);
      setElapsed(0);
      setPhase('recording');
      const startedAt = Date.now();
      tickRef.current = setInterval(() => {
        setElapsed(Date.now() - startedAt);
      }, 100);
      // Auto-stop at the duration limit.
      active.armAutoStop(maxMs, () => {
        void handleStop();
      });
    } catch (err) {
      const code = err instanceof RecorderError ? err.code : 'unknown';
      setError(RECORDER_ERROR_HE[code]);
      setPhase('error');
    }
  }, [maxMs, handleStop]);

  const handleReRecord = useCallback(() => {
    revokeUrl();
    setResult(null);
    setPhase('idle');
    setElapsed(0);
  }, [revokeUrl]);

  const handleSave = useCallback(async () => {
    if (result) await onSave(result);
  }, [result, onSave]);

  if (!support.supported) {
    return (
      <div
        role="alert"
        data-testid="recorder-unsupported"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-center text-slate-900"
      >
        {RECORDER_ERROR_HE[support.reason]}
      </div>
    );
  }

  const seconds = (elapsed / 1000).toFixed(1);
  const maxSeconds = Math.round(maxMs / 1000);

  return (
    <div className="flex flex-col items-center gap-3" data-testid="audio-recorder">
      {label && <p className="text-center text-lg font-bold">{label}</p>}

      {phase === 'idle' && (
        <button
          onClick={handleStart}
          data-testid="record-start"
          aria-label="התחלת הקלטה"
          className={`record-btn relative flex h-20 w-20 flex-col items-center justify-center rounded-full text-white shadow-xl transition active:scale-90 ${
            theme === 'arena' ? 'bg-gradient-to-b from-indigo-500 to-violet-600 shadow-indigo-900/50' : 'bg-gradient-to-b from-emerald-400 to-emerald-600 shadow-emerald-900/30'
          }`}
        >
          <span className="record-ring" aria-hidden="true" />
          <span className="text-3xl leading-none" aria-hidden="true">🎙️</span>
          <span className="text-xs font-black">הקלטה</span>
        </button>
      )}

      {phase === 'requesting' && (
        <p className="text-slate-300" role="status">
          מבקש הרשאת מיקרופון…
        </p>
      )}

      {phase === 'recording' && (
        <div className="flex w-full flex-col items-center gap-3">
          {meterSound && stream && <HissMeter stream={stream} sound={meterSound} theme={theme} />}
          <button
            onClick={handleStop}
            data-testid="record-stop"
            aria-label="עצירת הקלטה"
            className="relative flex h-20 w-20 items-center justify-center rounded-full bg-rose-500 text-white shadow-xl shadow-rose-900/40 transition active:scale-90"
          >
            {/* the ring fills as the recording runs toward its limit */}
            <svg className="absolute -inset-1.5 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(244,63,94,0.25)" strokeWidth="6" />
              <circle
                cx="50"
                cy="50"
                r="46"
                fill="none"
                stroke="#fb7185"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={289}
                strokeDashoffset={289 * (1 - Math.min(1, elapsed / maxMs))}
              />
            </svg>
            <span className="h-6 w-6 rounded-md bg-white" aria-hidden="true" />
          </button>
          <div
            className={`flex items-center gap-2 text-sm font-bold ${theme === 'arena' ? 'text-rose-300' : 'text-rose-600'}`}
            role="status"
            aria-live="polite"
            data-testid="recording-indicator"
          >
            <span className="recording-dot inline-block h-3 w-3 rounded-full bg-rose-500" />
            <span aria-label="זמן הקלטה">
              מקליטים… <span dir="ltr">{seconds}</span> מתוך {maxSeconds} שניות
            </span>
          </div>
        </div>
      )}

      {phase === 'recorded' && playUrl && (
        <div className="flex w-full flex-col items-center gap-3">
          <Playback url={playUrl} theme={theme} />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button variant="secondary" onClick={handleReRecord} data-testid="record-redo">
              🔁 הקלטה מחדש
            </Button>
            <Button variant="ghost" onClick={handleReRecord} data-testid="record-delete">
              🗑️ מחיקה
            </Button>
            <Button variant={theme} onClick={handleSave} data-testid="record-save">
              ✅ {saveLabel}
            </Button>
          </div>
        </div>
      )}

      {phase === 'error' && (
        <div className="flex flex-col items-center gap-3">
          <p
            role="alert"
            data-testid="recorder-error"
            className="rounded-2xl border border-rose-300 bg-rose-50 p-3 text-center text-rose-900"
          >
            {error}
          </p>
          <Button variant="secondary" onClick={handleStart} data-testid="record-retry">
            נסה שוב
          </Button>
        </div>
      )}
    </div>
  );
}

// The child's own recording, played back on a themed bar (not the browser's
// white player): a big play button and a progress line.
function Playback({ url, theme }: { url: string; theme: 'arena' | 'garden' }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const arena = theme === 'arena';
  return (
    <div
      className={`flex w-full max-w-xs items-center gap-3 rounded-full p-1.5 pe-4 ${arena ? 'bg-white/10 ring-1 ring-white/15' : 'bg-white shadow-sm ring-1 ring-emerald-100'}`}
      data-testid="recording-playback"
    >
      <button
        onClick={() => {
          const a = audio.current;
          if (!a) return;
          if (a.paused) void a.play();
          else a.pause();
        }}
        aria-label={playing ? 'עצירה' : 'להקשיב להקלטה שלי'}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg text-white transition active:scale-90 ${arena ? 'bg-indigo-500' : 'bg-emerald-500'}`}
      >
        {playing ? '⏸' : '▶'}
      </button>
      <div className={`relative h-2 flex-1 overflow-hidden rounded-full ${arena ? 'bg-white/15' : 'bg-emerald-100'}`}>
        <div className={`absolute inset-y-0 right-0 rounded-full ${arena ? 'bg-cyan-300' : 'bg-emerald-500'}`} style={{ width: `${pos * 100}%` }} />
      </div>
      <span className={`text-sm font-bold ${arena ? 'text-slate-300' : 'text-slate-500'}`}>🗣️ אני</span>
      <audio
        ref={audio}
        src={url}
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setPos(0);
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          setPos(a.duration && Number.isFinite(a.duration) ? a.currentTime / a.duration : 0);
        }}
      />
    </div>
  );
}
