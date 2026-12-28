import type { GameRecord, TargetId } from '../game/rules';

const RECORDS_STORAGE_KEY = 'chrono_match_records_v1';
const PREFS_STORAGE_KEY = 'chrono_match_prefs_v1';

export interface StoredPreferences {
  isBlind: boolean;
  muted: boolean;
}

const VALID_TARGETS = new Set<TargetId>(['5', '7.77', '10']);

function isValidRecord(item: unknown): item is GameRecord {
  if (!item || typeof item !== 'object') return false;
  const rec = item as Partial<GameRecord>;
  return (
    typeof rec.id === 'string' &&
    typeof rec.playerName === 'string' &&
    typeof rec.normalizedName === 'string' &&
    typeof rec.targetId === 'string' &&
    VALID_TARGETS.has(rec.targetId as TargetId) &&
    typeof rec.elapsedMs === 'number' &&
    Number.isFinite(rec.elapsedMs) &&
    typeof rec.errorMs === 'number' &&
    Number.isFinite(rec.errorMs) &&
    typeof rec.absErrorMs === 'number' &&
    Number.isFinite(rec.absErrorMs) &&
    typeof rec.isBlind === 'boolean' &&
    typeof rec.gradeKey === 'string' &&
    typeof rec.timestamp === 'number'
  );
}

export function loadRecords(): GameRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECORDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidRecord);
  } catch {
    return [];
  }
}

export function saveRecords(records: readonly GameRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearRecords(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(RECORDS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadPreferences(): StoredPreferences {
  if (typeof window === 'undefined') {
    return { isBlind: true, muted: false };
  }
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { isBlind: true, muted: false };
    const parsed = JSON.parse(raw) as Partial<StoredPreferences>;
    return {
      isBlind: typeof parsed.isBlind === 'boolean' ? parsed.isBlind : true,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
    };
  } catch {
    return { isBlind: true, muted: false };
  }
}

export function savePreferences(prefs: StoredPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}
