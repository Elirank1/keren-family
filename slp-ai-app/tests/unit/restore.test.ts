import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/db';
import { repo } from '@/db/repo';
import { ensureSeeded } from '@/db/seed';
import { buildExportZip, buildProgressJson } from '@/lib/export';
import { createZip, readZip } from '@/lib/zip';
import { previewBackup, readBackup, restoreBackup, restoreFromFile, RestoreError } from '@/lib/restore';
import { lastBackupAgeDays, backupIsDue, markBackupDone } from '@/lib/backupAge';
import { blobToArrayBuffer } from '@/lib/blob';
import type { CalibrationClip, ClinicalTargetProfile } from '@/lib/types';

const REC_BYTES = new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 255, 128]);
const MODEL_BYTES = new Uint8Array([42, 42, 1, 2, 3]);
const CAL_BYTES = new Uint8Array([7, 7, 7]);

async function wipe() {
  await db.delete();
  await db.open();
  await ensureSeeded();
}

async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blobToArrayBuffer(blob));
}

// A realistic device: practice history with a recording, a parent model clip, a
// calibration clip, a clinician plan + weekly focus, and edited content.
async function seedFamilyData() {
  const recId = await repo.saveAudioBlob(new Blob([REC_BYTES], { type: 'audio/mp4' }), 'audio/mp4', 'attempt');
  await repo.saveAttempt({
    id: 'attempt_known',
    childId: 'lavi',
    sound: 's',
    promptType: 'word',
    wordId: 's_sus',
    recordingBlobId: recId,
    mimeType: 'audio/mp4',
    durationMs: 1200,
    rating: 'independent',
    extraReps: ['independent', 'not_yet'],
    parentNote: 'יפה מאוד',
    sessionId: 'session_known',
    createdAt: '2026-12-01T10:00:00.000Z',
  });
  await repo.saveSession({
    id: 'session_known',
    childId: 'lavi',
    sound: 's',
    missionId: 'mission_known',
    startedAt: '2026-12-01T09:55:00.000Z',
    completedAt: '2026-12-01T10:05:00.000Z',
    attemptIds: ['attempt_known'],
  });
  await repo.saveMission({ id: 'mission_known', childId: 'lavi', sound: 's', title: 'משימה', estimatedMinutes: 5, steps: [] } as never);
  const modelBlob = await repo.saveAudioBlob(new Blob([MODEL_BYTES], { type: 'audio/webm' }), 'audio/webm', 'model');
  await repo.saveModelAudio({
    id: 'model_known',
    sound: 's',
    promptType: 'word',
    wordId: 's_sus',
    blobId: modelBlob,
    mimeType: 'audio/webm',
    durationMs: 800,
    clinicianApproved: true,
    label: 'סוס',
  });
  const calBlob = await repo.saveAudioBlob(new Blob([CAL_BYTES], { type: 'audio/webm' }), 'audio/webm', 'model');
  const clip: CalibrationClip = { id: 'cal_known', sound: 's', kind: 'correct', label: 'סוס — נכון', blobId: calBlob, mimeType: 'audio/webm', createdAt: '2026-12-02T00:00:00.000Z' };
  await repo.updateSettings({
    calibrationClips: [clip],
    calibrationHistory: [{ at: '2026-12-03T00:00:00.000Z', correct: 4, total: 5 }],
    voiceApprovals: { 'clip-a': 'rejected' },
    recordingRetentionDays: 90,
  });
  await repo.setWeeklyFocus('lavi', { sound: 's', position: 'initial', note: 'בתחילת מילה', updatedAt: '2026-12-04T00:00:00.000Z' });
  const target: ClinicalTargetProfile = {
    childId: 'lavi',
    sound: 's',
    interventionMode: 'motor_articulation',
    suspectedErrorType: 'distortion',
    stimulability: 'after_model',
    perceptionStatus: 'not_checked',
    targetWordPositions: ['initial'],
    currentPracticeLevel: 'word',
    weeklyFocusRatio: 0.7,
    cueText: 'לשון מאחורי השיניים',
    notes: '',
    clinicianApproved: true,
    updatedAt: '2026-12-05T00:00:00.000Z',
  };
  await db.clinicalTargets.put(target);
  await repo.updateWord('s_sus', { clinicianApproved: true, textWithNikud: 'סוּס!' });
  const cfg = (await repo.getClinicianConfig('lavi', 's'))!;
  await db.clinicianConfigs.put({ ...cfg, maxRepetitions: 8, notes: 'אושר', updatedAt: '2026-12-06T00:00:00.000Z' });
  return { recId, modelBlob, calBlob };
}

const ROW_TABLES = [
  'children',
  'words',
  'sentences',
  'missions',
  'sessions',
  'attempts',
  'modelAudio',
  'clinicianConfigs',
  'clinicalTargets',
  'contrastItems',
  'settings',
] as const;

async function snapshot() {
  const out: Record<string, unknown> = {};
  for (const t of ROW_TABLES) out[t] = await db.table(t).toArray();
  // Blob records compared by content (a recording's blob createdAt is not in
  // the export; the attempt's time is used on restore).
  const blobs = await db.audioBlobs.toArray();
  out.audioBlobs = blobs
    .map((b) => ({ id: b.id, kind: b.kind, mimeType: b.mimeType, bytes: Array.from(new Uint8Array(b.data)) }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return out;
}

// The exact shape the format-1 exporter wrote (before restore existed): no
// formatVersion, schemaVersion 1, recordings only, no clinical plans.
async function buildFormat1Zip(): Promise<Blob> {
  const p = await buildProgressJson();
  const progress = {
    app: 'SLP-AI',
    schemaVersion: 1,
    exportedAt: '2026-11-20T08:00:00.000Z',
    children: p.children,
    words: p.words,
    sentences: p.sentences,
    sessions: p.sessions,
    attempts: p.attempts,
    modelAudio: p.modelAudio,
    clinicianConfigs: p.clinicianConfigs,
    settings: p.settings,
  };
  const enc = (o: unknown) => new TextEncoder().encode(JSON.stringify(o, null, 2));
  const entries = [];
  const recordings = [];
  for (const a of p.attempts) {
    const rec = await repo.getAudioBlob(a.recordingBlobId);
    if (!rec) continue;
    const file = `recordings/${a.childId}_${a.sound}_${a.promptType}_${a.id}.m4a`;
    entries.push({ name: `slp-ai-export/${file}`, data: await bytesOf(rec.blob) });
    recordings.push({ file, attemptId: a.id, childId: a.childId, sound: a.sound, promptType: a.promptType, mimeType: a.mimeType, durationMs: a.durationMs, createdAt: a.createdAt, baseline: false });
  }
  const manifest = {
    app: 'SLP-AI',
    exportedAt: '2026-11-20T08:00:00.000Z',
    counts: { children: p.children.length, sessions: p.sessions.length, attempts: p.attempts.length, recordings: recordings.length },
    recordings,
  };
  return createZip([
    { name: 'slp-ai-export/manifest.json', data: enc(manifest) },
    { name: 'slp-ai-export/progress.json', data: enc(progress) },
    { name: 'slp-ai-export/clinician-config.json', data: enc({ app: 'SLP-AI', exportedAt: progress.exportedAt, clinicianConfigs: p.clinicianConfigs }) },
    ...entries,
  ]);
}

beforeEach(async () => {
  localStorage.clear();
  await wipe();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('zip reader', () => {
  it('reads back what the writer wrote and rejects a damaged archive', async () => {
    const blob = createZip([
      { name: 'a/b.txt', data: new TextEncoder().encode('שלום') },
      { name: 'c.bin', data: REC_BYTES },
    ]);
    const bytes = await bytesOf(blob);
    const entries = await readZip(bytes);
    expect(entries.map((e) => e.name)).toEqual(['a/b.txt', 'c.bin']);
    expect(new TextDecoder().decode(entries[0].data)).toBe('שלום');
    expect(Array.from(entries[1].data)).toEqual(Array.from(REC_BYTES));

    const broken = bytes.slice();
    broken[40] ^= 0xff; // inside the first entry's data
    await expect(readZip(broken)).rejects.toThrow(/checksum/);
  });
});

// A backup a parent unzipped and re-zipped on a computer is deflated (method 8).
async function deflatedZip(name: string, data: Uint8Array): Promise<Uint8Array> {
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(data);
      c.close();
    },
  }).pipeThrough(new CompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>);
  const parts: number[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(...value);
  }
  const comp = new Uint8Array(parts);
  // Borrow the CRC-32 from a store-method archive of the same data.
  const crcSource = await bytesOf(createZip([{ name, data }]));
  const crc = new DataView(crcSource.buffer).getUint32(14, true);
  const nameBytes = new TextEncoder().encode(name);
  const out = new Uint8Array(30 + nameBytes.length + comp.length + 46 + nameBytes.length + 22);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x04034b50, true);
  v.setUint16(4, 20, true);
  v.setUint16(8, 8, true);
  v.setUint32(14, crc, true);
  v.setUint32(18, comp.length, true);
  v.setUint32(22, data.length, true);
  v.setUint16(26, nameBytes.length, true);
  out.set(nameBytes, 30);
  out.set(comp, 30 + nameBytes.length);
  const cd = 30 + nameBytes.length + comp.length;
  v.setUint32(cd, 0x02014b50, true);
  v.setUint16(cd + 10, 8, true);
  v.setUint32(cd + 16, crc, true);
  v.setUint32(cd + 20, comp.length, true);
  v.setUint32(cd + 24, data.length, true);
  v.setUint16(cd + 28, nameBytes.length, true);
  v.setUint32(cd + 42, 0, true);
  out.set(nameBytes, cd + 46);
  const eocd = cd + 46 + nameBytes.length;
  v.setUint32(eocd, 0x06054b50, true);
  v.setUint16(eocd + 8, 1, true);
  v.setUint16(eocd + 10, 1, true);
  v.setUint32(eocd + 12, 46 + nameBytes.length, true);
  v.setUint32(eocd + 16, cd, true);
  return out;
}

describe('zip reader (deflate)', () => {
  it('inflates a re-zipped (deflated) archive', async () => {
    const text = new TextEncoder().encode('ססס '.repeat(200));
    const zip = await deflatedZip('x/progress.json', text);
    const [entry] = await readZip(zip);
    expect(entry.name).toBe('x/progress.json');
    expect(new TextDecoder().decode(entry.data)).toBe('ססס '.repeat(200));
  });
});

describe('backup restore', () => {
  it('round trip: export → wipe → replace restores identical rows, including recordings', async () => {
    await seedFamilyData();
    const before = await snapshot();
    const zip = await buildExportZip();

    await wipe();
    expect(await db.attempts.count()).toBe(0);

    const parsed = await readBackup(zip);
    const preview = previewBackup(parsed);
    expect(preview.formatVersion).toBe(2);
    expect(preview.counts).toMatchObject({ attempts: 1, sessions: 1, recordings: 1, modelAudio: 1, calibrationClips: 1, clinicalTargets: 1 });
    expect(preview.hasPin).toBe(false);

    const summary = await restoreBackup(parsed, { mode: 'replace' });
    expect(summary).toMatchObject({ attempts: 1, sessions: 1, recordings: 1, modelAudio: 1, audioFiles: 2, clinicalTargets: 1, calibrationClips: 1, settings: true });
    expect(summary.attemptsWithoutRecording).toBe(0);
    expect(summary.droppedForMissingAudio).toBe(0);

    expect(await snapshot()).toEqual(before);
    const attempt = await repo.getAttempt('attempt_known');
    const audio = await repo.getAudioBlob(attempt!.recordingBlobId);
    expect(Array.from(await bytesOf(audio!.blob))).toEqual(Array.from(REC_BYTES));
    // The device keeps its own PIN (exports never carry one).
    expect((await repo.getSettings())!.parentPin).toBe('2468');
    // The backup date now counts as the last backup.
    expect(lastBackupAgeDays()).toBe(0);
  });

  it('restores attempts without audio (retention, tallied story) and edited phrases/stories', async () => {
    await seedFamilyData();
    await repo.saveAttempt({ id: 'attempt_story', childId: 'lavi', sound: 's', promptType: 'story', storyId: 's_story_1', recordingBlobId: '', mimeType: '', durationMs: 0, rating: 'independent', extraReps: ['not_yet'] });
    await db.phrases.update('s_phrase_1', { clinicianApproved: true, textWithNikud: 'סוּס גָּדוֹל!' });
    await db.stories.update('s_story_2', { enabled: false });
    const zip = await buildExportZip();
    await wipe();
    await db.phrases.update('s_phrase_1', { clinicianApproved: false });
    await restoreFromFile(zip, { mode: 'replace' });
    expect((await repo.getAttempt('attempt_story'))?.extraReps).toEqual(['not_yet']);
    expect((await db.phrases.get('s_phrase_1'))?.clinicianApproved).toBe(true);
    expect((await db.stories.get('s_story_2'))?.enabled).toBe(false);
  });

  it('replace clears practice done after the backup', async () => {
    await seedFamilyData();
    const zip = await buildExportZip();
    const extra = await repo.saveAudioBlob(new Blob([new Uint8Array([1])]), 'audio/mp4', 'attempt');
    await repo.saveAttempt({ id: 'attempt_later', childId: 'niv', sound: 'sh', promptType: 'word', recordingBlobId: extra, mimeType: 'audio/mp4', durationMs: 1 });
    await restoreFromFile(zip, { mode: 'replace' });
    expect(await repo.getAttempt('attempt_later')).toBeUndefined();
    expect(await db.audioBlobs.get(extra)).toBeUndefined();
    expect(await repo.getAttempt('attempt_known')).toBeTruthy();
  });

  it('merge adds what is missing but never overwrites newer local rows', async () => {
    await seedFamilyData();
    const zip = await buildExportZip();

    // The device moves on after the backup: a newer plan, a re-rated attempt,
    // a new word edit and a newer weekly focus.
    const plan = (await repo.getClinicalTarget('lavi', 's'))!;
    await db.clinicalTargets.put({ ...plan, cueText: 'חדש יותר', updatedAt: '2026-12-20T00:00:00.000Z' });
    await repo.setAttemptRating('attempt_known', 'not_yet');
    await repo.updateWord('s_sus', { textWithNikud: 'עריכה מקומית' });
    await repo.setWeeklyFocus('lavi', { sound: 'sh', note: 'חדש', updatedAt: '2026-12-21T00:00:00.000Z' });
    // ...and something from the backup is missing here.
    await db.sessions.delete('session_known');
    await db.modelAudio.delete('model_known');

    const summary = await restoreFromFile(zip, { mode: 'merge' });
    expect(summary.sessions).toBe(1);
    expect(summary.modelAudio).toBe(1);
    expect(summary.keptLocal).toBeGreaterThanOrEqual(3);

    expect((await repo.getClinicalTarget('lavi', 's'))!.cueText).toBe('חדש יותר');
    expect((await repo.getAttempt('attempt_known'))!.rating).toBe('not_yet');
    expect((await repo.getWord('s_sus'))!.textWithNikud).toBe('עריכה מקומית');
    expect((await repo.getWeeklyFocus('lavi'))!.sound).toBe('sh');
    expect(await repo.getSession('session_known')).toBeTruthy();
    expect(await db.modelAudio.get('model_known')).toBeTruthy();
    expect((await db.attempts.count())).toBe(1);
  });

  it('merge onto a new phone brings back clinician edits over untouched seed defaults', async () => {
    await seedFamilyData();
    const zip = await buildExportZip();
    await wipe(); // new phone: only seed content

    const summary = await restoreFromFile(zip, { mode: 'merge' });
    expect(summary.attempts).toBe(1);
    expect(summary.recordings).toBe(1);
    expect((await repo.getWord('s_sus'))!.textWithNikud).toBe('סוּס!');
    const cfg = (await repo.getClinicianConfig('lavi', 's'))!;
    expect(cfg.maxRepetitions).toBe(8);
    expect((await repo.getClinicalTarget('lavi', 's'))!.cueText).toBe('לשון מאחורי השיניים');
    const s = (await repo.getSettings())!;
    expect(s.calibrationClips?.map((c) => c.id)).toEqual(['cal_known']);
    expect(s.weeklyFocus?.lavi?.note).toBe('בתחילת מילה');
    expect(s.recordingRetentionDays).toBe(90);
    const cal = await repo.getAudioBlob(s.calibrationClips![0].blobId);
    expect(Array.from(await bytesOf(cal!.blob))).toEqual(Array.from(CAL_BYTES));
  });

  it('refuses a foreign or corrupted file and leaves the DB unchanged', async () => {
    await seedFamilyData();
    const zip = await buildExportZip();
    const before = await snapshot();

    const foreign = createZip([{ name: 'photos/cat.jpg', data: new Uint8Array([1, 2, 3]) }]);
    await expect(readBackup(foreign)).rejects.toBeInstanceOf(RestoreError);
    await expect(readBackup(foreign)).rejects.toThrow(/אינו גיבוי/);

    await expect(readBackup(new Blob(['hello world']))).rejects.toThrow(/אינו גיבוי/);
    await expect(readBackup(new Blob([JSON.stringify({ app: 'Other', sessions: [], attempts: [] })]))).rejects.toThrow(/אינו גיבוי/);

    const bytes = await bytesOf(zip);
    const damaged = bytes.slice();
    damaged[Math.floor(damaged.length / 2)] ^= 0xff;
    await expect(restoreFromFile(new Blob([damaged]), { mode: 'replace' })).rejects.toThrow(/פגום/);

    const truncated = bytes.slice(0, bytes.length - 100);
    await expect(restoreFromFile(new Blob([truncated]), { mode: 'replace' })).rejects.toBeInstanceOf(RestoreError);

    // A backup from a newer app version is refused, not half-restored.
    const enc = (o: unknown) => new TextEncoder().encode(JSON.stringify(o));
    const future = createZip([
      { name: 'slp-ai-export/manifest.json', data: enc({ app: 'SLP-AI', formatVersion: 99, exportedAt: '2027-01-01T00:00:00Z', recordings: [] }) },
      { name: 'slp-ai-export/progress.json', data: enc({ app: 'SLP-AI', schemaVersion: 99, sessions: [], attempts: [] }) },
    ]);
    await expect(readBackup(future)).rejects.toThrow(/גרסה חדשה/);

    expect(await snapshot()).toEqual(before);
  });

  it('a failure in the middle of the write rolls everything back', async () => {
    await seedFamilyData();
    const zip = await buildExportZip();
    const parsed = await readBackup(zip);
    const extra = await repo.saveAudioBlob(new Blob([new Uint8Array([5])]), 'audio/mp4', 'attempt');
    await repo.saveAttempt({ id: 'attempt_later', childId: 'niv', sound: 'sh', promptType: 'word', recordingBlobId: extra, mimeType: 'audio/mp4', durationMs: 1 });
    const before = await snapshot();

    // Attempts + blobs are already cleared when sessions fail to load.
    vi.spyOn(db.sessions, 'bulkPut').mockImplementation(() => {
      throw new Error('disk full');
    });
    await expect(restoreBackup(parsed, { mode: 'replace' })).rejects.toThrow('disk full');
    vi.restoreAllMocks();

    expect(await snapshot()).toEqual(before);
    expect(await repo.getAttempt('attempt_later')).toBeTruthy();
  });

  it('an older-format (format 1) export still restores', async () => {
    await seedFamilyData();
    const zip = await buildFormat1Zip();
    const plan = await repo.getClinicalTarget('lavi', 's');
    await wipe();
    // A plan set on the new phone survives: format-1 files carry no plans.
    await db.clinicalTargets.put({ ...plan!, cueText: 'על הטלפון החדש' });

    const parsed = await readBackup(zip);
    const preview = previewBackup(parsed);
    expect(preview.formatVersion).toBe(1);
    expect(preview.counts.recordings).toBe(1);
    expect(preview.notes.join(' ')).toMatch(/פורמט ישן/);

    const summary = await restoreBackup(parsed, { mode: 'replace' });
    expect(summary.attempts).toBe(1);
    expect(summary.recordings).toBe(1);
    // Model and calibration sound files were never in format 1: their rows are
    // dropped (and reported) instead of pointing at missing audio.
    expect(summary.modelAudio).toBe(0);
    expect(summary.droppedForMissingAudio).toBe(2);
    expect(summary.notes.length).toBeGreaterThan(0);

    const attempt = (await repo.getAttempt('attempt_known'))!;
    expect(attempt.rating).toBe('independent');
    expect(attempt.extraReps).toEqual(['independent', 'not_yet']);
    const audio = await repo.getAudioBlob(attempt.recordingBlobId);
    expect(Array.from(await bytesOf(audio!.blob))).toEqual(Array.from(REC_BYTES));
    expect(await repo.getSession('session_known')).toBeTruthy();
    expect((await repo.getWord('s_sus'))!.textWithNikud).toBe('סוּס!');
    expect((await repo.getClinicianConfig('lavi', 's'))!.maxRepetitions).toBe(8);
    expect((await repo.getClinicalTarget('lavi', 's'))!.cueText).toBe('על הטלפון החדש');
    expect((await repo.getWeeklyFocus('lavi'))!.note).toBe('בתחילת מילה');
  });

  it('restores the JSON-only export (history without recordings)', async () => {
    await seedFamilyData();
    const json = new Blob([JSON.stringify(await buildProgressJson())], { type: 'application/json' });
    await wipe();
    const summary = await restoreFromFile(json, { mode: 'merge' });
    expect(summary.attempts).toBe(1);
    expect(summary.recordings).toBe(0);
    expect(summary.attemptsWithoutRecording).toBe(1);
    expect((await repo.getAttempt('attempt_known'))!.rating).toBe('independent');
  });

  it('restores the PIN only when the file has one and the parent opts in', async () => {
    await seedFamilyData();
    const p = await buildProgressJson();
    const withPin = new Blob([JSON.stringify({ ...p, settings: { ...p.settings, parentPin: '1357' } })]);
    await restoreFromFile(withPin, { mode: 'replace' });
    expect((await repo.getSettings())!.parentPin).toBe('2468');
    const parsed = await readBackup(withPin);
    expect(previewBackup(parsed).hasPin).toBe(true);
    const s = await restoreBackup(parsed, { mode: 'replace', includePin: true });
    expect(s.pinRestored).toBe(true);
    expect((await repo.getSettings())!.parentPin).toBe('1357');
  });
});

describe('last backup age', () => {
  it('is null before any backup, then counts whole days', () => {
    expect(lastBackupAgeDays()).toBeNull();
    expect(backupIsDue()).toBe(true);
    markBackupDone('2026-12-01T12:00:00.000Z');
    expect(lastBackupAgeDays(new Date('2026-12-01T20:00:00.000Z'))).toBe(0);
    expect(lastBackupAgeDays(new Date('2026-12-04T13:00:00.000Z'))).toBe(3);
    expect(backupIsDue(new Date('2026-12-10T00:00:00.000Z'))).toBe(false);
    expect(backupIsDue(new Date('2026-12-20T00:00:00.000Z'))).toBe(true);
  });
});
