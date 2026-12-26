import { db } from '@/db/db';
import { repo } from '@/db/repo';
import { createZip, safeName, type ZipEntry } from './zip';
import { nowIso } from './ids';
import { blobToArrayBuffer } from './blob';

// Export format history (old files must always restore — see lib/restore.ts):
//  1 — progress.json (children, words, sentences, sessions, attempts, modelAudio
//      rows, clinicianConfigs, settings without the PIN) + recordings/ for child
//      attempts. Model-audio and calibration clips were NOT included.
//  2 — adds clinicalTargets, contrastItems and missions to progress.json, and an
//      audio/ folder with the model-audio and calibration-clip sound files
//      (listed in manifest.audio). Everything in v1 is unchanged.
export const EXPORT_FORMAT_VERSION = 2;

export function extForMime(mime: string): string {
  if (mime.includes('mp4')) return 'm4a';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  return 'bin';
}

// The progress JSON — everything except binary audio. This is the JSON-only
// export and is also embedded in the ZIP.
export async function buildProgressJson() {
  const [children, words, sentences, sessions, attempts, modelAudio, settings] =
    await Promise.all([
      repo.getChildren(),
      repo.getWords(),
      db.sentences.toArray(),
      repo.getAllSessions(),
      repo.getAllAttempts(),
      repo.getModelAudioList(),
      repo.getSettings(),
    ]);
  const [clinicianConfigs, clinicalTargets, contrastItems, missions, phrases, stories] = await Promise.all([
    db.clinicianConfigs.toArray(),
    db.clinicalTargets.toArray(),
    db.contrastItems.toArray(),
    db.missions.toArray(),
    db.phrases.toArray(),
    db.stories.toArray(),
  ]);

  return {
    app: 'SLP-AI',
    schemaVersion: EXPORT_FORMAT_VERSION,
    exportedAt: nowIso(),
    children,
    words,
    sentences,
    phrases,
    stories,
    sessions,
    attempts,
    modelAudio,
    clinicianConfigs,
    clinicalTargets,
    contrastItems,
    missions,
    // The parent PIN is deliberately left out: the JSON goes to the clinician.
    settings: settings ? { ...settings, parentPin: undefined } : undefined,
  };
}

export async function buildClinicianConfigJson() {
  const clinicianConfigs = await db.clinicianConfigs.toArray();
  return { app: 'SLP-AI', exportedAt: nowIso(), clinicianConfigs };
}

export interface ExportManifest {
  app: string;
  /** Absent in format 1 files. */
  formatVersion?: number;
  exportedAt: string;
  counts: {
    children: number;
    sessions: number;
    attempts: number;
    recordings: number;
    /** Format 2+: model-audio + calibration sound files in audio/. */
    audio?: number;
  };
  recordings: Array<{
    file: string;
    attemptId: string;
    childId: string;
    sound: string;
    promptType: string;
    mimeType: string;
    durationMs: number;
    createdAt: string;
    baseline: boolean;
  }>;
  /** Format 2+: sound files that are not child attempts, keyed by blob id. */
  audio?: Array<{
    file: string;
    blobId: string;
    kind: 'model' | 'attempt';
    mimeType: string;
    createdAt: string;
  }>;
}

// Build the full ZIP export: manifest, progress, clinician config, recordings/.
export async function buildExportZip(): Promise<Blob> {
  const progress = await buildProgressJson();
  const clinician = await buildClinicianConfigJson();
  const attempts = await repo.getAllAttempts();

  const entries: ZipEntry[] = [];
  const recordings: ExportManifest['recordings'] = [];
  const usedNames = new Set<string>();

  for (const attempt of attempts) {
    const blobRec = await repo.getAudioBlob(attempt.recordingBlobId);
    if (!blobRec) continue;
    const ext = extForMime(attempt.mimeType || blobRec.mimeType);
    let base = `${safeName(attempt.childId)}_${safeName(attempt.sound)}_${safeName(
      attempt.promptType,
    )}_${safeName(attempt.id, 'attempt')}`;
    if (attempt.baseline) base = `baseline_${base}`;
    let file = `recordings/${base}.${ext}`;
    let i = 1;
    while (usedNames.has(file)) {
      file = `recordings/${base}_${i++}.${ext}`;
    }
    usedNames.add(file);

    const buf = new Uint8Array(await blobToArrayBuffer(blobRec.blob));
    entries.push({ name: file, data: buf });
    recordings.push({
      file,
      attemptId: attempt.id,
      childId: attempt.childId,
      sound: attempt.sound,
      promptType: attempt.promptType,
      mimeType: attempt.mimeType || blobRec.mimeType,
      durationMs: attempt.durationMs,
      createdAt: attempt.createdAt,
      baseline: !!attempt.baseline,
    });
  }

  // Format 2: the parent/clinician model clips and the ear-calibration clips.
  const audio: NonNullable<ExportManifest['audio']> = [];
  const audioBlobIds = new Set<string>([
    ...progress.modelAudio.map((m) => m.blobId),
    ...(progress.settings?.calibrationClips ?? []).map((c) => c.blobId),
  ]);
  for (const blobId of audioBlobIds) {
    const blobRec = await repo.getAudioBlob(blobId);
    if (!blobRec) continue;
    const base = `audio/${safeName(blobId, 'clip')}`;
    let file = `${base}.${extForMime(blobRec.mimeType)}`;
    let i = 1;
    while (usedNames.has(file)) file = `${base}_${i++}.${extForMime(blobRec.mimeType)}`;
    usedNames.add(file);
    entries.push({ name: file, data: new Uint8Array(await blobToArrayBuffer(blobRec.blob)) });
    audio.push({ file, blobId, kind: blobRec.kind, mimeType: blobRec.mimeType, createdAt: blobRec.createdAt });
  }

  const manifest: ExportManifest = {
    app: 'SLP-AI',
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: nowIso(),
    counts: {
      children: progress.children.length,
      sessions: progress.sessions.length,
      attempts: attempts.length,
      recordings: recordings.length,
      audio: audio.length,
    },
    recordings,
    audio,
  };

  const enc = (obj: unknown) => new TextEncoder().encode(JSON.stringify(obj, null, 2));
  entries.unshift(
    { name: 'slp-ai-export/manifest.json', data: enc(manifest) },
    { name: 'slp-ai-export/progress.json', data: enc(progress) },
    { name: 'slp-ai-export/clinician-config.json', data: enc(clinician) },
  );
  // Re-root recording/audio paths under slp-ai-export/. Manifest `file` paths
  // stay relative to that root (as in format 1).
  for (const e of entries) {
    if (e.name.startsWith('recordings/') || e.name.startsWith('audio/')) e.name = `slp-ai-export/${e.name}`;
  }

  return createZip(entries);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
