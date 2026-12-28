export type TargetId = '5' | '7.77' | '10';

export interface TargetConfig {
  id: TargetId;
  label: string;
  shortLabel: string;
  targetMs: number;
  blindDelayMs: number;
  rulerRangeMs: number;
  subtitle: string;
}

export const TARGETS: readonly TargetConfig[] = [
  {
    id: '5',
    label: '5.00초',
    shortLabel: '5초',
    targetMs: 5000,
    blindDelayMs: 800,
    rulerRangeMs: 1200,
    subtitle: '빠른 리듬 감각',
  },
  {
    id: '7.77',
    label: '7.77초',
    shortLabel: '7.77초',
    targetMs: 7770,
    blindDelayMs: 1000,
    rulerRangeMs: 1500,
    subtitle: '행운의 정밀 승부',
  },
  {
    id: '10',
    label: '10.00초',
    shortLabel: '10초',
    targetMs: 10000,
    blindDelayMs: 1200,
    rulerRangeMs: 2000,
    subtitle: '집중력 마스터',
  },
] as const;

export const TARGET_MAP: Record<TargetId, TargetConfig> = {
  '5': TARGETS[0],
  '7.77': TARGETS[1],
  '10': TARGETS[2],
};

export type AccuracyGradeKey = 'perfect' | 'great' | 'good' | 'miss';

export interface GameRecord {
  id: string;
  playerName: string;
  normalizedName: string;
  targetId: TargetId;
  elapsedMs: number;
  errorMs: number;
  absErrorMs: number;
  isBlind: boolean;
  gradeKey: AccuracyGradeKey;
  timestamp: number;
}

export interface RankedTargetEntry extends GameRecord {
  rank: number;
}

export interface OverallLeaderboardEntry {
  rank: number;
  normalizedName: string;
  playerName: string;
  completedCount: number;
  avgAbsErrorMs: number;
  totalAbsErrorMs: number;
  bestAbsErrorMs: number;
  recordsByTarget: Partial<Record<TargetId, GameRecord>>;
  latestTimestamp: number;
}

export interface NameValidationResult {
  valid: boolean;
  trimmed: string;
  normalized: string;
  error?: string;
}

export const MAX_NAME_LENGTH = 16;

export function normalizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function cleanDisplayName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function validatePlayerName(raw: string): NameValidationResult {
  const trimmed = cleanDisplayName(raw);
  const normalized = normalizeName(raw);

  if (!trimmed) {
    return {
      valid: false,
      trimmed,
      normalized,
      error: '도전할 이름을 먼저 입력해주세요.',
    };
  }

  if (trimmed.length > MAX_NAME_LENGTH) {
    return {
      valid: false,
      trimmed,
      normalized,
      error: `이름은 ${MAX_NAME_LENGTH}자 이하로 입력해주세요.`,
    };
  }

  return {
    valid: true,
    trimmed,
    normalized,
  };
}

export function formatSeconds(ms: number): string {
  const clamped = Math.max(0, ms);
  return (clamped / 1000).toFixed(2);
}

export function formatSecondsDetailed(ms: number): string {
  const clamped = Math.max(0, ms);
  return (clamped / 1000).toFixed(3);
}

export function formatSignedDelta(errorMs: number): string {
  const sec = errorMs / 1000;
  const rounded = Math.round(sec * 100) / 100;
  if (Math.abs(rounded) < 0.005) {
    return '0.00초';
  }
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(2)}초`;
}

export function formatAbsError(absErrorMs: number): string {
  return `${(Math.abs(absErrorMs) / 1000).toFixed(2)}초`;
}

export function getAccuracyGrade(absErrorMs: number): {
  key: AccuracyGradeKey;
  label: string;
  message: string;
} {
  if (absErrorMs <= 30) {
    return {
      key: 'perfect',
      label: '정확 일치',
      message: '놀라운 감각입니다! 거의 완벽한 타이밍이에요.',
    };
  }
  if (absErrorMs <= 120) {
    return {
      key: 'great',
      label: '근접 기록',
      message: '아깝게 스쳤습니다! 상위권에 들 만한 훌륭한 기록이에요.',
    };
  }
  if (absErrorMs <= 350) {
    return {
      key: 'good',
      label: '안정 기록',
      message: '리듬감이 좋습니다. 다음 목표도 도전해보세요.',
    };
  }
  return {
    key: 'miss',
    label: '도전 완료',
    message: '아쉽지만 이 이름은 기록이 저장되었습니다. 다음 목표를 노려보세요.',
  };
}

export function computeAttemptMetrics(elapsedMs: number, targetMs: number) {
  const safeElapsed = Math.max(0, Math.round(elapsedMs));
  const errorMs = safeElapsed - targetMs;
  const absErrorMs = Math.abs(errorMs);
  const grade = getAccuracyGrade(absErrorMs);

  return {
    elapsedMs: safeElapsed,
    errorMs,
    absErrorMs,
    formattedTime: formatSeconds(safeElapsed),
    formattedDetailed: formatSecondsDetailed(safeElapsed),
    formattedDelta: formatSignedDelta(errorMs),
    formattedAbsError: formatAbsError(absErrorMs),
    directionText:
      absErrorMs < 5
        ? '목표 정중앙'
        : errorMs < 0
          ? '목표보다 빠름'
          : '목표보다 느림',
    gradeKey: grade.key,
    gradeLabel: grade.label,
    gradeMessage: grade.message,
  };
}

export function createGameRecord(params: {
  playerName: string;
  targetId: TargetId;
  elapsedMs: number;
  isBlind: boolean;
  timestamp?: number;
  id?: string;
}): GameRecord {
  const config = TARGET_MAP[params.targetId];
  const displayName = cleanDisplayName(params.playerName);
  const normalized = normalizeName(params.playerName);
  const metrics = computeAttemptMetrics(params.elapsedMs, config.targetMs);
  const ts = params.timestamp ?? Date.now();

  return {
    id: params.id ?? `${normalized}_${params.targetId}_${ts}`,
    playerName: displayName,
    normalizedName: normalized,
    targetId: params.targetId,
    elapsedMs: metrics.elapsedMs,
    errorMs: metrics.errorMs,
    absErrorMs: metrics.absErrorMs,
    isBlind: params.isBlind,
    gradeKey: metrics.gradeKey,
    timestamp: ts,
  };
}

export function findAttempt(
  records: readonly GameRecord[],
  playerName: string,
  targetId: TargetId,
): GameRecord | undefined {
  const normalized = normalizeName(playerName);
  if (!normalized) return undefined;
  return records.find(
    (record) =>
      record.normalizedName === normalized && record.targetId === targetId,
  );
}

export function hasAttempted(
  records: readonly GameRecord[],
  playerName: string,
  targetId: TargetId,
): boolean {
  return findAttempt(records, playerName, targetId) !== undefined;
}

export function getPlayerProgress(
  records: readonly GameRecord[],
  playerName: string,
): Partial<Record<TargetId, GameRecord>> {
  const normalized = normalizeName(playerName);
  if (!normalized) return {};

  const map: Partial<Record<TargetId, GameRecord>> = {};
  for (const record of records) {
    if (record.normalizedName === normalized) {
      map[record.targetId] = record;
    }
  }
  return map;
}

export function getNextAvailableTarget(
  records: readonly GameRecord[],
  playerName: string,
  preferredOrder: readonly TargetId[] = ['5', '7.77', '10'],
): TargetId | null {
  const normalized = normalizeName(playerName);
  if (!normalized) return preferredOrder[0] ?? null;

  for (const targetId of preferredOrder) {
    if (!hasAttempted(records, normalized, targetId)) {
      return targetId;
    }
  }
  return null;
}

export function buildTargetLeaderboard(
  records: readonly GameRecord[],
  targetId: TargetId,
): RankedTargetEntry[] {
  const filtered = records
    .filter((record) => record.targetId === targetId)
    .slice()
    .sort((a, b) => {
      if (a.absErrorMs !== b.absErrorMs) {
        return a.absErrorMs - b.absErrorMs;
      }
      return a.timestamp - b.timestamp;
    });

  return filtered.map((record, index) => ({
    ...record,
    rank: index + 1,
  }));
}

export function buildOverallLeaderboard(
  records: readonly GameRecord[],
): OverallLeaderboardEntry[] {
  const byPlayer = new Map<
    string,
    {
      normalizedName: string;
      playerName: string;
      recordsByTarget: Partial<Record<TargetId, GameRecord>>;
      latestTimestamp: number;
    }
  >();

  for (const record of records) {
    const existing = byPlayer.get(record.normalizedName);
    if (!existing) {
      byPlayer.set(record.normalizedName, {
        normalizedName: record.normalizedName,
        playerName: record.playerName,
        recordsByTarget: { [record.targetId]: record },
        latestTimestamp: record.timestamp,
      });
    } else {
      existing.recordsByTarget[record.targetId] = record;
      if (record.timestamp > existing.latestTimestamp) {
        existing.playerName = record.playerName;
        existing.latestTimestamp = record.timestamp;
      }
    }
  }

  const entries = Array.from(byPlayer.values()).map((player) => {
    const list = Object.values(player.recordsByTarget) as GameRecord[];
    const totalAbsErrorMs = list.reduce((sum, r) => sum + r.absErrorMs, 0);
    const completedCount = list.length;
    const avgAbsErrorMs =
      completedCount > 0 ? Math.round(totalAbsErrorMs / completedCount) : 0;
    const bestAbsErrorMs =
      completedCount > 0 ? Math.min(...list.map((r) => r.absErrorMs)) : 0;

    return {
      normalizedName: player.normalizedName,
      playerName: player.playerName,
      completedCount,
      avgAbsErrorMs,
      totalAbsErrorMs,
      bestAbsErrorMs,
      recordsByTarget: player.recordsByTarget,
      latestTimestamp: player.latestTimestamp,
    };
  });

  entries.sort((a, b) => {
    // Players who completed more modes rank higher
    if (a.completedCount !== b.completedCount) {
      return b.completedCount - a.completedCount;
    }
    if (a.avgAbsErrorMs !== b.avgAbsErrorMs) {
      return a.avgAbsErrorMs - b.avgAbsErrorMs;
    }
    return a.latestTimestamp - b.latestTimestamp;
  });

  return entries.map((entry, index) => ({
    ...entry,
    rank: index + 1,
  }));
}

export function shouldMaskDisplay(
  elapsedMs: number,
  isBlind: boolean,
  blindDelayMs: number,
): boolean {
  return isBlind && elapsedMs >= blindDelayMs;
}

export function getErrorRulerPercent(errorMs: number, rangeMs: number): number {
  if (rangeMs <= 0) return 50;
  const normalized = (errorMs / rangeMs) * 50 + 50;
  return Math.max(2, Math.min(98, normalized));
}

export function countUniquePlayers(records: readonly GameRecord[]): number {
  return new Set(records.map((r) => r.normalizedName)).size;
}
