// When did this device last save a full backup (ZIP)? Kept in localStorage, not
// in the DB, so it is never exported/restored with the data and a cleared
// browser (the very case backups exist for) correctly reads as "never".

const KEY = 'slp-last-backup-at';

/** After this many days the export screen (and later the dashboard) nudges. */
export const BACKUP_REMINDER_DAYS = 14;

export function lastBackupAt(): string | null {
  try {
    const v = localStorage.getItem(KEY);
    return v && !Number.isNaN(Date.parse(v)) ? v : null;
  } catch {
    return null;
  }
}

export function markBackupDone(at: string = new Date().toISOString()): void {
  try {
    localStorage.setItem(KEY, at);
  } catch {
    // Private mode / quota: the reminder just keeps showing.
  }
}

/**
 * A restored backup is the newest copy that exists outside the device, so the
 * clock moves forward to its date (never backwards).
 */
export function noteBackupDate(at: string): void {
  const current = lastBackupAt();
  if (!current || Date.parse(at) > Date.parse(current)) markBackupDone(at);
}

/** Whole days since the last full backup, or null if there never was one. */
export function lastBackupAgeDays(now: Date = new Date()): number | null {
  const at = lastBackupAt();
  if (!at) return null;
  return Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / 86_400_000));
}

export function backupIsDue(now: Date = new Date()): boolean {
  const age = lastBackupAgeDays(now);
  return age === null || age > BACKUP_REMINDER_DAYS;
}

/** "היום" / "אתמול" / "לפני 5 ימים". */
export function backupAgeLabel(days: number): string {
  if (days <= 0) return 'היום';
  if (days === 1) return 'אתמול';
  if (days === 2) return 'לפני יומיים';
  return `לפני ${days} ימים`;
}
