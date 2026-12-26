// Restore a backup made by buildExportZip() (or the JSON-only progress export).
//
// Flow: readBackup(file) parses and validates WITHOUT touching the DB, so the
// UI can preview it; restoreBackup(parsed, opts) then writes everything in ONE
// Dexie transaction, so any failure rolls back and leaves the DB as it was.
//
// What a backup can bring back (by export format, see lib/export.ts):
//  - format 1 and 2: children, words + sentences (incl. clinician edits),
//    sessions, attempts (ratings, extra reps, notes, acoustic checks), child
//    recordings, model-audio rows, clinician sound configs, settings (weekly
//    focus, voice approvals, retention, calibration clips + quiz history).
//  - format 2 only: clinical target plans, contrast items, missions, and the
//    sound files of model audio and calibration clips.
// What it cannot bring back:
//  - The parent PIN: every export strips it (the JSON goes to the clinician).
//    restoreBackup only restores a PIN when a file carries one AND the caller
//    opts in, which today's exports never do; the device keeps its own PIN.
//  - Format 1: model-audio and calibration sound files were never exported, so
//    their rows are restored only if the sound file still exists on the device.
//  - Per-device UI state in localStorage (mute, onboarding, "already seen"
//    world/secret markers) and the seed-only tables (sounds, rewards).
//  - Audio blob createdAt for child recordings (format 1/2 store only the
//    attempt's time); the attempt's createdAt is used instead.

import { db } from '@/db/db';
import { defaultClinicianConfig } from '@/db/seed';
import { seedChildren, seedContrastItems, seedPhrases, seedSentences, seedStories, seedWords } from '@/content';
import { blobToArrayBuffer } from './blob';
import { readZip, ZipFormatError, type ZipReadEntry } from './zip';
import { EXPORT_FORMAT_VERSION, type ExportManifest } from './export';
import { noteBackupDate } from './backupAge';
import type {
  AppSettings,
  AudioBlobRecord,
  CalibrationClip,
  ChildProfile,
  ClinicalTargetProfile,
  ClinicianSoundConfig,
  ContrastItem,
  GeneratedMission,
  ModelAudio,
  PracticePhrase,
  PracticeSentence,
  PracticeSession,
  PracticeStory,
  PracticeWord,
  RecordingAttempt,
  TargetSound,
} from './types';

export type RestoreMode = 'merge' | 'replace';

/** A refusal with a message ready to show the parent (Hebrew). */
export class RestoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RestoreError';
  }
}

const ERR_NOT_BACKUP = 'הקובץ הזה אינו גיבוי של האפליקציה. יש לבחור את קובץ ה-ZIP שנוצר בכפתור "ייצוא ZIP מלא".';
const ERR_CORRUPT = 'קובץ הגיבוי פגום או חלקי, ולא ניתן לקרוא אותו. כדאי לנסות עותק אחר של הגיבוי.';
const ERR_NEWER = 'הגיבוי נוצר בגרסה חדשה יותר של האפליקציה. יש לעדכן את האפליקציה (לרענן את הדף) ולנסות שוב.';
const ERR_DEFLATE = 'הקובץ נדחס מחדש במחשב, והמכשיר הזה לא יודע לפתוח דחיסה כזו. יש להשתמש בקובץ ה-ZIP המקורי.';

interface ProgressData {
  children?: ChildProfile[];
  words?: PracticeWord[];
  sentences?: PracticeSentence[];
  phrases?: PracticePhrase[];
  stories?: PracticeStory[];
  sessions?: PracticeSession[];
  attempts?: RecordingAttempt[];
  modelAudio?: ModelAudio[];
  clinicianConfigs?: ClinicianSoundConfig[];
  clinicalTargets?: ClinicalTargetProfile[];
  contrastItems?: ContrastItem[];
  missions?: GeneratedMission[];
  settings?: Partial<AppSettings>;
}

interface AudioFile {
  data: ArrayBuffer;
  mimeType: string;
  kind: 'model' | 'attempt';
  createdAt: string;
}

export interface ParsedBackup {
  source: 'zip' | 'json';
  formatVersion: number;
  exportedAt: string;
  data: ProgressData;
  /** Sound files in the backup, keyed by the blob id the rows reference. */
  audio: Map<string, AudioFile>;
  /** Files the manifest lists but the archive does not hold. */
  missingFiles: number;
}

export interface BackupPreview {
  source: 'zip' | 'json';
  formatVersion: number;
  exportedAt: string;
  counts: {
    children: number;
    sessions: number;
    attempts: number;
    recordings: number;
    modelAudio: number;
    clinicianConfigs: number;
    clinicalTargets: number;
    calibrationClips: number;
    words: number;
    sentences: number;
  };
  hasPin: boolean;
  /** Hebrew lines: what this file cannot bring back. */
  notes: string[];
}

export interface RestoreSummary {
  mode: RestoreMode;
  attempts: number;
  sessions: number;
  /** Child recordings written. */
  recordings: number;
  modelAudio: number;
  /** Model-audio + calibration sound files written. */
  audioFiles: number;
  clinicianConfigs: number;
  clinicalTargets: number;
  contrastItems: number;
  words: number;
  sentences: number;
  children: number;
  missions: number;
  calibrationClips: number;
  settings: boolean;
  pinRestored: boolean;
  /** Merge: backup rows not written because the device already had them (or newer). */
  keptLocal: number;
  /** Attempts restored without their recording (the file was not in the backup). */
  attemptsWithoutRecording: number;
  /** Rows dropped because their sound file exists neither in the backup nor here. */
  droppedForMissingAudio: number;
  notes: string[];
}

// ---------- Parsing + validation ----------

type Row = Record<string, unknown>;

function isObj(v: unknown): v is Row {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function rowsOf<T>(raw: Row, key: string, required: string[], strings: string[] = []): T[] | undefined {
  const v = raw[key];
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v)) throw new RestoreError(ERR_CORRUPT);
  for (const r of v) {
    if (!isObj(r)) throw new RestoreError(ERR_CORRUPT);
    for (const k of required) {
      if (typeof r[k] !== 'string' || !r[k]) throw new RestoreError(ERR_CORRUPT);
    }
    // Strings that may be empty: an attempt whose audio retention removed, or
    // one with no recording at all (a tallied story), has recordingBlobId ''.
    for (const k of strings) {
      if (typeof r[k] !== 'string') throw new RestoreError(ERR_CORRUPT);
    }
  }
  return v as T[];
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new RestoreError(ERR_CORRUPT);
  }
}

function versionOf(v: unknown): number {
  if (v === undefined) return 1;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new RestoreError(ERR_NOT_BACKUP);
  if (v > EXPORT_FORMAT_VERSION) throw new RestoreError(ERR_NEWER);
  return v;
}

function parseProgress(raw: unknown): { data: ProgressData; exportedAt: string; version: number } {
  if (!isObj(raw) || raw.app !== 'SLP-AI') throw new RestoreError(ERR_NOT_BACKUP);
  const version = versionOf(raw.schemaVersion);
  // Every progress export (from format 1 on) has these two arrays.
  if (!Array.isArray(raw.sessions) || !Array.isArray(raw.attempts)) throw new RestoreError(ERR_NOT_BACKUP);
  const exportedAt = typeof raw.exportedAt === 'string' && !Number.isNaN(Date.parse(raw.exportedAt)) ? raw.exportedAt : '';
  if (raw.settings !== undefined && raw.settings !== null && !isObj(raw.settings)) throw new RestoreError(ERR_CORRUPT);
  const data: ProgressData = {
    children: rowsOf(raw, 'children', ['id']),
    words: rowsOf(raw, 'words', ['id']),
    sentences: rowsOf(raw, 'sentences', ['id']),
    phrases: rowsOf(raw, 'phrases', ['id']),
    stories: rowsOf(raw, 'stories', ['id']),
    sessions: rowsOf(raw, 'sessions', ['id']),
    attempts: rowsOf(raw, 'attempts', ['id', 'childId'], ['recordingBlobId']),
    modelAudio: rowsOf(raw, 'modelAudio', ['id', 'blobId']),
    clinicianConfigs: rowsOf(raw, 'clinicianConfigs', ['childId', 'sound']),
    clinicalTargets: rowsOf(raw, 'clinicalTargets', ['childId', 'sound']),
    contrastItems: rowsOf(raw, 'contrastItems', ['id']),
    missions: rowsOf(raw, 'missions', ['id']),
    settings: isObj(raw.settings) ? (raw.settings as Partial<AppSettings>) : undefined,
  };
  const clips = data.settings?.calibrationClips;
  if (clips !== undefined && (!Array.isArray(clips) || clips.some((c) => !isObj(c) || typeof c.id !== 'string' || typeof c.blobId !== 'string'))) {
    throw new RestoreError(ERR_CORRUPT);
  }
  return { data, exportedAt, version };
}

function copyBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}

function fromZip(entries: ZipReadEntry[]): ParsedBackup {
  const byName = new Map(entries.filter((e) => !e.name.startsWith('__MACOSX/')).map((e) => [e.name, e.data]));
  // The export roots everything under slp-ai-export/, but a parent may have
  // re-zipped the folder under another name: find manifest + progress siblings.
  let root: string | null = null;
  for (const name of byName.keys()) {
    if (!name.endsWith('manifest.json')) continue;
    const prefix = name.slice(0, -'manifest.json'.length);
    if (prefix && !prefix.endsWith('/')) continue;
    if (byName.has(`${prefix}progress.json`)) {
      root = prefix;
      break;
    }
  }
  if (root === null) throw new RestoreError(ERR_NOT_BACKUP);

  const manifestRaw = parseJson(byName.get(`${root}manifest.json`)!);
  if (!isObj(manifestRaw) || manifestRaw.app !== 'SLP-AI') throw new RestoreError(ERR_NOT_BACKUP);
  const manifest = manifestRaw as unknown as ExportManifest;
  const formatVersion = versionOf(manifest.formatVersion);
  const { data, exportedAt, version } = parseProgress(parseJson(byName.get(`${root}progress.json`)!));

  const audio = new Map<string, AudioFile>();
  let missingFiles = 0;
  const attemptsById = new Map((data.attempts ?? []).map((a) => [a.id, a]));
  const recordings = Array.isArray(manifest.recordings) ? manifest.recordings : [];
  for (const r of recordings) {
    if (!isObj(r) || typeof r.file !== 'string' || typeof r.attemptId !== 'string') throw new RestoreError(ERR_CORRUPT);
    const attempt = attemptsById.get(r.attemptId);
    const bytes = byName.get(`${root}${r.file}`);
    if (!attempt) continue;
    if (!bytes) {
      missingFiles++;
      continue;
    }
    audio.set(attempt.recordingBlobId, {
      data: copyBuffer(bytes),
      mimeType: r.mimeType || attempt.mimeType,
      kind: 'attempt',
      createdAt: attempt.createdAt,
    });
  }
  const extra = Array.isArray(manifest.audio) ? manifest.audio : [];
  for (const a of extra) {
    if (!isObj(a) || typeof a.file !== 'string' || typeof a.blobId !== 'string') throw new RestoreError(ERR_CORRUPT);
    const bytes = byName.get(`${root}${a.file}`);
    if (!bytes) {
      missingFiles++;
      continue;
    }
    audio.set(a.blobId, {
      data: copyBuffer(bytes),
      mimeType: a.mimeType || 'application/octet-stream',
      kind: a.kind === 'attempt' ? 'attempt' : 'model',
      createdAt: a.createdAt || exportedAt,
    });
  }

  return {
    source: 'zip',
    formatVersion: Math.max(formatVersion, version),
    exportedAt: exportedAt || (typeof manifest.exportedAt === 'string' ? manifest.exportedAt : ''),
    data,
    audio,
    missingFiles,
  };
}

/** Parse and validate a backup file. Never writes. Throws RestoreError. */
export async function readBackup(file: Blob): Promise<ParsedBackup> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await blobToArrayBuffer(file));
  } catch {
    throw new RestoreError(ERR_CORRUPT);
  }
  // 'PK' — a ZIP archive.
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let entries: ZipReadEntry[];
    try {
      entries = await readZip(bytes);
    } catch (e) {
      if (e instanceof ZipFormatError && /deflate not supported/.test(e.message)) throw new RestoreError(ERR_DEFLATE);
      throw new RestoreError(ERR_CORRUPT);
    }
    return fromZip(entries);
  }
  // The JSON-only progress export (no recordings).
  let i = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3; // BOM
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x0a || bytes[i] === 0x0d || bytes[i] === 0x09)) i++;
  if (bytes[i] === 0x7b) {
    const { data, exportedAt, version } = parseProgress(parseJson(bytes.subarray(i)));
    return { source: 'json', formatVersion: version, exportedAt, data, audio: new Map(), missingFiles: 0 };
  }
  throw new RestoreError(ERR_NOT_BACKUP);
}

function filePin(parsed: ParsedBackup): string | null {
  const pin = parsed.data.settings?.parentPin;
  return typeof pin === 'string' && pin.length > 0 ? pin : null;
}

function notesFor(parsed: ParsedBackup): string[] {
  const notes: string[] = [];
  if (parsed.source === 'json') {
    notes.push('זה קובץ JSON בלי הקלטות: הדירוגים וההיסטוריה ישוחזרו, ההקלטות עצמן לא.');
  } else if (parsed.formatVersion < 2) {
    notes.push('גיבוי בפורמט ישן: תוכנית הטיפול, זוגות הניגוד וקבצי הקול של הקלטות הדוגמה וכיול האוזן לא נשמרו בו. הקלטות הילדים כן ישוחזרו.');
  }
  if (!filePin(parsed)) notes.push('קוד ההורים אינו נשמר בגיבוי: הקוד שמוגדר במכשיר הזה נשאר.');
  if (parsed.missingFiles > 0) notes.push(`${parsed.missingFiles} קבצי קול חסרים בקובץ ולא ישוחזרו.`);
  return notes;
}

/** What the file holds — shown before anything is written. */
export function previewBackup(parsed: ParsedBackup): BackupPreview {
  const d = parsed.data;
  const attempts = d.attempts ?? [];
  return {
    source: parsed.source,
    formatVersion: parsed.formatVersion,
    exportedAt: parsed.exportedAt,
    counts: {
      children: d.children?.length ?? 0,
      sessions: d.sessions?.length ?? 0,
      attempts: attempts.length,
      recordings: attempts.filter((a) => parsed.audio.has(a.recordingBlobId)).length,
      modelAudio: d.modelAudio?.length ?? 0,
      clinicianConfigs: d.clinicianConfigs?.length ?? 0,
      clinicalTargets: d.clinicalTargets?.length ?? 0,
      calibrationClips: d.settings?.calibrationClips?.length ?? 0,
      words: d.words?.length ?? 0,
      sentences: d.sentences?.length ?? 0,
    },
    hasPin: !!filePin(parsed),
    notes: notesFor(parsed),
  };
}

// ---------- Writing ----------

// Key-order-independent JSON, so "is this row still the seeded default?" does
// not depend on how a row was built.
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (isObj(v)) {
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

const SOUNDS: TargetSound[] = ['s', 'sh', 'ts', 'ch'];

function isDefaultConfig(c: ClinicianSoundConfig): boolean {
  if (!SOUNDS.includes(c.sound)) return false;
  const def = defaultClinicianConfig(c.childId, c.sound);
  return stable({ ...c, updatedAt: '' }) === stable({ ...def, updatedAt: '' });
}

function newer(a: string | undefined, b: string | undefined): boolean {
  const ta = a ? Date.parse(a) : NaN;
  const tb = b ? Date.parse(b) : NaN;
  if (Number.isNaN(ta)) return false;
  if (Number.isNaN(tb)) return true;
  return ta > tb;
}

function blobRecord(id: string, f: AudioFile): AudioBlobRecord {
  return { id, data: f.data, mimeType: f.mimeType, kind: f.kind, createdAt: f.createdAt };
}

function modelKey(m: ModelAudio): string {
  return `${m.sound}|${m.promptType}|${m.wordId ?? ''}|${m.sentenceId ?? ''}`;
}

const TABLES = () => [
  db.children,
  db.words,
  db.sentences,
  db.phrases,
  db.stories,
  db.missions,
  db.sessions,
  db.attempts,
  db.audioBlobs,
  db.modelAudio,
  db.clinicianConfigs,
  db.settings,
  db.clinicalTargets,
  db.contrastItems,
];

/**
 * Write a parsed backup into the DB in one transaction.
 *  - merge: add rows the device lacks; never overwrite a row the device changed
 *    more recently (timestamped rows) or at all (rows without a timestamp). Seed
 *    content (words, sentences, contrast items, sound configs) that the device
 *    never touched is replaced by the backup's edited version.
 *  - replace: user data tables (attempts, sessions, recordings, model audio,
 *    missions, clinical plans) are cleared and loaded from the backup. Seed
 *    content rows are overwritten by the backup's, while content the backup
 *    predates (new words in a newer app version) stays. A table the file does
 *    not contain (e.g. clinical plans in a format-1 file) is left untouched.
 */
export async function restoreBackup(
  parsed: ParsedBackup,
  opts: { mode: RestoreMode; includePin?: boolean },
): Promise<RestoreSummary> {
  const { mode } = opts;
  const d = parsed.data;
  const s: RestoreSummary = {
    mode,
    attempts: 0,
    sessions: 0,
    recordings: 0,
    modelAudio: 0,
    audioFiles: 0,
    clinicianConfigs: 0,
    clinicalTargets: 0,
    contrastItems: 0,
    words: 0,
    sentences: 0,
    children: 0,
    missions: 0,
    calibrationClips: 0,
    settings: false,
    pinRestored: false,
    keptLocal: 0,
    attemptsWithoutRecording: 0,
    droppedForMissingAudio: 0,
    notes: notesFor(parsed),
  };
  const pin = opts.includePin ? filePin(parsed) : null;

  await db.transaction('rw', TABLES(), async () => {
    const localSettings = await db.settings.get('singleton');
    const backupClips = (d.settings?.calibrationClips ?? []) as CalibrationClip[];

    // Blob ids the final DB will reference, and which of them the backup
    // cannot supply (format 1 model/calibration clips): keep those local copies.
    const attempts = d.attempts ?? [];
    const modelRows = d.modelAudio ?? [];

    if (mode === 'replace') {
      const wanted = new Set<string>([
        ...attempts.map((a) => a.recordingBlobId),
        ...modelRows.map((m) => m.blobId),
        ...backupClips.map((c) => c.blobId),
      ]);
      const keepIds = [...wanted].filter((id) => !parsed.audio.has(id));
      const kept = (await db.audioBlobs.bulkGet(keepIds)).filter((r): r is AudioBlobRecord => !!r);
      const available = new Set<string>([...parsed.audio.keys(), ...kept.map((k) => k.id)]);

      await db.audioBlobs.clear();
      await db.audioBlobs.bulkPut(kept);
      const toWrite: AudioBlobRecord[] = [];
      for (const [id, f] of parsed.audio) {
        if (!wanted.has(id)) continue;
        toWrite.push(blobRecord(id, f));
        if (f.kind === 'attempt') s.recordings++;
        else s.audioFiles++;
      }
      await db.audioBlobs.bulkPut(toWrite);

      await db.attempts.clear();
      await db.attempts.bulkPut(attempts);
      s.attempts = attempts.length;
      s.attemptsWithoutRecording = attempts.filter((a) => !available.has(a.recordingBlobId)).length;

      if (d.sessions) {
        await db.sessions.clear();
        await db.sessions.bulkPut(d.sessions);
        s.sessions = d.sessions.length;
      }
      if (d.modelAudio) {
        const ok = modelRows.filter((m) => available.has(m.blobId));
        s.droppedForMissingAudio += modelRows.length - ok.length;
        await db.modelAudio.clear();
        await db.modelAudio.bulkPut(ok);
        s.modelAudio = ok.length;
      }
      if (d.missions) {
        await db.missions.clear();
        await db.missions.bulkPut(d.missions);
        s.missions = d.missions.length;
      }
      if (d.clinicalTargets) {
        await db.clinicalTargets.clear();
        await db.clinicalTargets.bulkPut(d.clinicalTargets);
        s.clinicalTargets = d.clinicalTargets.length;
      }
      // Seed content: overwrite by key, keep rows the backup does not know.
      if (d.children) {
        await db.children.bulkPut(d.children);
        s.children = d.children.length;
      }
      if (d.words) {
        await db.words.bulkPut(d.words);
        s.words = d.words.length;
      }
      if (d.sentences) {
        await db.sentences.bulkPut(d.sentences);
        s.sentences = d.sentences.length;
      }
      if (d.phrases) await db.phrases.bulkPut(d.phrases);
      if (d.stories) await db.stories.bulkPut(d.stories);
      if (d.contrastItems) {
        await db.contrastItems.bulkPut(d.contrastItems);
        s.contrastItems = d.contrastItems.length;
      }
      if (d.clinicianConfigs) {
        await db.clinicianConfigs.bulkPut(d.clinicianConfigs);
        s.clinicianConfigs = d.clinicianConfigs.length;
      }

      if (d.settings) {
        const clips = backupClips.filter((c) => available.has(c.blobId));
        s.droppedForMissingAudio += backupClips.length - clips.length;
        s.calibrationClips = clips.length;
        const next: AppSettings = {
          ...(d.settings as AppSettings),
          id: 'singleton',
          calibrationClips: clips,
          parentPin: pin ?? localSettings?.parentPin ?? '2468',
          // Local seed rows for content newer than the backup were kept above,
          // so the device's seed version stays valid.
          seededVersion: Math.max(localSettings?.seededVersion ?? 0, Number(d.settings.seededVersion) || 0),
        };
        if (!d.settings.calibrationClips) delete next.calibrationClips;
        await db.settings.put(next);
        s.settings = true;
        s.pinRestored = !!pin;
      }
      return;
    }

    // ----- merge -----
    const has = async <K>(table: { bulkGet(keys: K[]): Promise<unknown[]> }, keys: K[]) =>
      (await table.bulkGet(keys)).map((r) => r !== undefined);

    // Attempts + sessions + missions: add the missing ones.
    const addMissing = async <T extends { id: string }>(
      table: { bulkGet(keys: string[]): Promise<(T | undefined)[]>; bulkPut(rows: T[]): Promise<unknown> },
      rows: T[] | undefined,
    ): Promise<{ added: T[]; skipped: number }> => {
      if (!rows?.length) return { added: [], skipped: 0 };
      const present = await has(table, rows.map((r) => r.id));
      const added = rows.filter((_, i) => !present[i]);
      await table.bulkPut(added);
      return { added, skipped: rows.length - added.length };
    };

    const att = await addMissing(db.attempts, d.attempts);
    s.attempts = att.added.length;
    s.keptLocal += att.skipped;
    const ses = await addMissing(db.sessions, d.sessions);
    s.sessions = ses.added.length;
    s.keptLocal += ses.skipped;
    const mis = await addMissing(db.missions, d.missions);
    s.missions = mis.added.length;
    s.keptLocal += mis.skipped;

    // Model audio: skip a row the device already has, by id or by what it is a
    // model OF (a parent who re-recorded a word keeps the newer clip).
    const localModels = await db.modelAudio.toArray();
    const localModelIds = new Set(localModels.map((m) => m.id));
    const localModelKeys = new Set(localModels.map(modelKey));
    const localBlobIdsArr = [...new Set([...modelRows.map((m) => m.blobId), ...backupClips.map((c) => c.blobId)])];
    const localBlobPresent = await has(db.audioBlobs, localBlobIdsArr);
    const localHasBlob = new Set(localBlobIdsArr.filter((_, i) => localBlobPresent[i]));
    const blobAvailable = (id: string) => parsed.audio.has(id) || localHasBlob.has(id);
    const modelsToAdd: ModelAudio[] = [];
    for (const m of modelRows) {
      if (localModelIds.has(m.id) || localModelKeys.has(modelKey(m))) {
        s.keptLocal++;
      } else if (!blobAvailable(m.blobId)) {
        s.droppedForMissingAudio++;
      } else {
        modelsToAdd.push(m);
        localModelKeys.add(modelKey(m));
      }
    }
    await db.modelAudio.bulkPut(modelsToAdd);
    s.modelAudio = modelsToAdd.length;

    // Calibration clips: union by id.
    const localClips = localSettings?.calibrationClips ?? [];
    const localClipIds = new Set(localClips.map((c) => c.id));
    const clipsToAdd: CalibrationClip[] = [];
    for (const c of backupClips) {
      if (localClipIds.has(c.id)) s.keptLocal++;
      else if (!blobAvailable(c.blobId)) s.droppedForMissingAudio++;
      else clipsToAdd.push(c);
    }
    s.calibrationClips = clipsToAdd.length;

    // Sound files: every backup file the device lacks and a kept row needs.
    // A local attempt that lost its recording gets it back too.
    const needed = new Set<string>([
      ...attempts.map((a) => a.recordingBlobId),
      ...modelsToAdd.map((m) => m.blobId),
      ...clipsToAdd.map((c) => c.blobId),
    ]);
    const candidateIds = [...parsed.audio.keys()].filter((id) => needed.has(id));
    const blobPresent = await has(db.audioBlobs, candidateIds);
    const blobsToAdd: AudioBlobRecord[] = [];
    candidateIds.forEach((id, i) => {
      if (blobPresent[i]) return;
      const f = parsed.audio.get(id)!;
      blobsToAdd.push(blobRecord(id, f));
      if (f.kind === 'attempt') s.recordings++;
      else s.audioFiles++;
    });
    await db.audioBlobs.bulkPut(blobsToAdd);
    const attemptBlobPresent = await has(db.audioBlobs, att.added.filter((a) => a.recordingBlobId).map((a) => a.recordingBlobId));
    s.attemptsWithoutRecording = attemptBlobPresent.filter((p) => !p).length;

    // Seed content: add missing rows; replace a row only while it is still the
    // untouched seed default on this device (a new phone), never a local edit.
    const mergeSeeded = async <T extends { id: string }>(
      table: { bulkGet(keys: string[]): Promise<(T | undefined)[]>; bulkPut(rows: T[]): Promise<unknown> },
      rows: T[] | undefined,
      seed: T[],
    ): Promise<number> => {
      if (!rows?.length) return 0;
      const seedById = new Map(seed.map((r) => [r.id, stable(r)]));
      const local = await table.bulkGet(rows.map((r) => r.id));
      const write: T[] = [];
      rows.forEach((r, i) => {
        const l = local[i];
        if (!l) write.push(r);
        else if (stable(l) === stable(r)) return;
        else if (seedById.get(l.id) === stable(l)) write.push(r);
        else s.keptLocal++;
      });
      await table.bulkPut(write);
      return write.length;
    };
    s.children = await mergeSeeded(db.children, d.children, seedChildren);
    s.words = await mergeSeeded(db.words, d.words, seedWords);
    s.sentences = await mergeSeeded(db.sentences, d.sentences, seedSentences);
    await mergeSeeded(db.phrases, d.phrases, seedPhrases);
    await mergeSeeded(db.stories, d.stories, seedStories);
    s.contrastItems = await mergeSeeded(db.contrastItems, d.contrastItems, seedContrastItems);

    // Sound configs: take the backup's when the device row is the untouched
    // default or older; clinical plans: when missing or older.
    if (d.clinicianConfigs?.length) {
      const local = await db.clinicianConfigs.bulkGet(d.clinicianConfigs.map((c) => [c.childId, c.sound] as [string, string]));
      const write = d.clinicianConfigs.filter((c, i) => {
        const l = local[i];
        if (!l || newer(c.updatedAt, l.updatedAt) || (isDefaultConfig(l) && !isDefaultConfig(c))) return true;
        if (stable(l) !== stable(c)) s.keptLocal++;
        return false;
      });
      await db.clinicianConfigs.bulkPut(write);
      s.clinicianConfigs = write.length;
    }
    if (d.clinicalTargets?.length) {
      const local = await db.clinicalTargets.bulkGet(d.clinicalTargets.map((c) => [c.childId, c.sound] as [string, string]));
      const write = d.clinicalTargets.filter((c, i) => {
        const l = local[i];
        if (!l || newer(c.updatedAt, l.updatedAt)) return true;
        if (stable(l) !== stable(c)) s.keptLocal++;
        return false;
      });
      await db.clinicalTargets.bulkPut(write);
      s.clinicalTargets = write.length;
    }

    // Settings: fill what the device lacks, newer weekly focus wins, quiz
    // history is a union. The device's PIN stays unless opted in.
    if (d.settings) {
      const b = d.settings;
      const base: AppSettings = localSettings ?? { id: 'singleton', parentPin: '2468', seededVersion: 0 };
      const next: AppSettings = { ...base };
      if (next.reducedMotionOverride === undefined && b.reducedMotionOverride !== undefined) next.reducedMotionOverride = b.reducedMotionOverride;
      if (next.voiceRequireApproval === undefined && b.voiceRequireApproval !== undefined) next.voiceRequireApproval = b.voiceRequireApproval;
      if (next.recordingRetentionDays === undefined && b.recordingRetentionDays !== undefined) next.recordingRetentionDays = b.recordingRetentionDays;
      if (b.voiceApprovals) next.voiceApprovals = { ...b.voiceApprovals, ...(base.voiceApprovals ?? {}) };
      if (b.weeklyFocus) {
        const wf = { ...(base.weeklyFocus ?? {}) };
        for (const [child, f] of Object.entries(b.weeklyFocus)) {
          const key = child as keyof typeof wf;
          if (f && (!wf[key] || newer(f.updatedAt, wf[key]!.updatedAt))) wf[key] = f;
        }
        next.weeklyFocus = wf;
      }
      if (clipsToAdd.length) next.calibrationClips = [...localClips, ...clipsToAdd];
      if (b.calibrationHistory?.length) {
        const seen = new Set((base.calibrationHistory ?? []).map((h) => h.at));
        next.calibrationHistory = [
          ...(base.calibrationHistory ?? []),
          ...b.calibrationHistory.filter((h) => h && !seen.has(h.at)),
        ].sort((x, y) => x.at.localeCompare(y.at));
      }
      if (pin) next.parentPin = pin;
      next.seededVersion = Math.max(base.seededVersion ?? 0, Number(b.seededVersion) || 0);
      if (stable(next) !== stable(base)) {
        await db.settings.put(next);
        s.settings = true;
      }
      s.pinRestored = !!pin;
    }
  });

  if (s.attemptsWithoutRecording > 0) s.notes.push(`${s.attemptsWithoutRecording} ניסיונות שוחזרו בלי ההקלטה (הדירוג נשמר).`);
  if (s.droppedForMissingAudio > 0) s.notes.push(`${s.droppedForMissingAudio} הקלטות דוגמה/כיול לא שוחזרו כי קובץ הקול שלהן לא נשמר בגיבוי.`);
  if (parsed.exportedAt) noteBackupDate(parsed.exportedAt);
  return s;
}

/** Convenience: read + restore in one call. */
export async function restoreFromFile(
  file: Blob,
  opts: { mode: RestoreMode; includePin?: boolean },
): Promise<RestoreSummary> {
  return restoreBackup(await readBackup(file), opts);
}
