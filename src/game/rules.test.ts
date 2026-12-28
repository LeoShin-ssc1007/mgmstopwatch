import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOverallLeaderboard,
  buildTargetLeaderboard,
  computeAttemptMetrics,
  countUniquePlayers,
  createGameRecord,
  formatSignedDelta,
  getErrorRulerPercent,
  getNextAvailableTarget,
  getPlayerProgress,
  hasAttempted,
  normalizeName,
  shouldMaskDisplay,
  validatePlayerName,
} from './rules';

test('normalizeName trims whitespace, collapses inner spaces, and lowercases', () => {
  assert.equal(normalizeName('  Kim   MinSu  '), 'kim minsu');
  assert.equal(normalizeName('홍길동'), '홍길동');
  assert.equal(normalizeName('  홍   길동 '), '홍 길동');
});

test('validatePlayerName rejects empty and overly long names', () => {
  assert.equal(validatePlayerName('   ').valid, false);
  assert.ok(validatePlayerName('').error);

  const tooLong = '가'.repeat(17);
  assert.equal(validatePlayerName(tooLong).valid, false);
  assert.ok(validatePlayerName(tooLong).error);

  const valid = validatePlayerName('  박지민  ');
  assert.equal(valid.valid, true);
  assert.equal(valid.trimmed, '박지민');
  assert.equal(valid.normalized, '박지민');
});

test('computeAttemptMetrics computes exact, early, and late deltas accurately', () => {
  const exact = computeAttemptMetrics(7770, 7770);
  assert.equal(exact.errorMs, 0);
  assert.equal(exact.absErrorMs, 0);
  assert.equal(exact.formattedTime, '7.77');
  assert.equal(exact.formattedDelta, '0.00초');
  assert.equal(exact.gradeKey, 'perfect');

  const early = computeAttemptMetrics(4910, 5000);
  assert.equal(early.errorMs, -90);
  assert.equal(early.absErrorMs, 90);
  assert.equal(early.formattedDelta, '-0.09초');
  assert.equal(early.directionText, '목표보다 빠름');
  assert.equal(early.gradeKey, 'great');

  const late = computeAttemptMetrics(10240, 10000);
  assert.equal(late.errorMs, 240);
  assert.equal(late.absErrorMs, 240);
  assert.equal(late.formattedDelta, '+0.24초');
  assert.equal(late.directionText, '목표보다 느림');
  assert.equal(late.gradeKey, 'good');

  const miss = computeAttemptMetrics(6100, 5000);
  assert.equal(miss.gradeKey, 'miss');
});

test('formatSignedDelta handles tiny near-zero rounding cleanly', () => {
  assert.equal(formatSignedDelta(2), '0.00초');
  assert.equal(formatSignedDelta(-3), '0.00초');
  assert.equal(formatSignedDelta(40), '+0.04초');
  assert.equal(formatSignedDelta(-150), '-0.15초');
});

test('hasAttempted enforces case-insensitive and whitespace-normalized single play per target', () => {
  const records = [
    createGameRecord({
      playerName: 'Alex Kim',
      targetId: '5',
      elapsedMs: 5050,
      isBlind: true,
      timestamp: 100,
    }),
  ];

  assert.equal(hasAttempted(records, 'alex   kim', '5'), true);
  assert.equal(hasAttempted(records, 'ALEX KIM', '7.77'), false);
  assert.equal(hasAttempted(records, 'other user', '5'), false);

  assert.equal(getNextAvailableTarget(records, 'alex kim'), '7.77');

  const moreRecords = [
    ...records,
    createGameRecord({
      playerName: 'Alex Kim',
      targetId: '7.77',
      elapsedMs: 7780,
      isBlind: true,
      timestamp: 200,
    }),
    createGameRecord({
      playerName: 'Alex Kim',
      targetId: '10',
      elapsedMs: 9950,
      isBlind: true,
      timestamp: 300,
    }),
  ];

  assert.equal(getNextAvailableTarget(moreRecords, 'alex kim'), null);
  const progress = getPlayerProgress(moreRecords, '  Alex  Kim ');
  assert.ok(progress['5']);
  assert.ok(progress['7.77']);
  assert.ok(progress['10']);
});

test('buildTargetLeaderboard sorts by smallest absolute error then earlier timestamp', () => {
  const records = [
    createGameRecord({
      playerName: '김민수',
      targetId: '7.77',
      elapsedMs: 7900, // +130ms
      isBlind: true,
      timestamp: 100,
    }),
    createGameRecord({
      playerName: '이영희',
      targetId: '7.77',
      elapsedMs: 7740, // -30ms
      isBlind: true,
      timestamp: 200,
    }),
    createGameRecord({
      playerName: '박철수',
      targetId: '7.77',
      elapsedMs: 7800, // +30ms (tie with 이영희, later timestamp)
      isBlind: true,
      timestamp: 300,
    }),
    createGameRecord({
      playerName: '최유리',
      targetId: '5',
      elapsedMs: 5000,
      isBlind: true,
      timestamp: 50,
    }),
  ];

  const board = buildTargetLeaderboard(records, '7.77');
  assert.equal(board.length, 3);
  assert.equal(board[0].playerName, '이영희');
  assert.equal(board[0].rank, 1);
  assert.equal(board[1].playerName, '박철수');
  assert.equal(board[1].rank, 2);
  assert.equal(board[2].playerName, '김민수');
  assert.equal(board[2].rank, 3);
});

test('buildOverallLeaderboard prioritizes completed target count then lowest average error', () => {
  const records = [
    createGameRecord({ playerName: '완주자B', targetId: '5', elapsedMs: 5200, isBlind: true, timestamp: 1 }),
    createGameRecord({ playerName: '완주자B', targetId: '7.77', elapsedMs: 7970, isBlind: true, timestamp: 2 }),
    createGameRecord({ playerName: '완주자B', targetId: '10', elapsedMs: 10200, isBlind: true, timestamp: 3 }),

    createGameRecord({ playerName: '단일초고수', targetId: '5', elapsedMs: 5000, isBlind: true, timestamp: 4 }),

    createGameRecord({ playerName: '완주자A', targetId: '5', elapsedMs: 5050, isBlind: true, timestamp: 5 }),
    createGameRecord({ playerName: '완주자A', targetId: '7.77', elapsedMs: 7750, isBlind: true, timestamp: 6 }),
    createGameRecord({ playerName: '완주자A', targetId: '10', elapsedMs: 10020, isBlind: true, timestamp: 7 }),
  ];

  const overall = buildOverallLeaderboard(records);
  assert.equal(countUniquePlayers(records), 3);
  assert.equal(overall[0].playerName, '완주자A');
  assert.equal(overall[0].completedCount, 3);
  assert.equal(overall[0].avgAbsErrorMs, 30);
  assert.equal(overall[1].playerName, '완주자B');
  assert.equal(overall[1].avgAbsErrorMs, 200);
  assert.equal(overall[2].playerName, '단일초고수');
  assert.equal(overall[2].completedCount, 1);
});

test('shouldMaskDisplay and getErrorRulerPercent respect boundaries', () => {
  assert.equal(shouldMaskDisplay(500, true, 800), false);
  assert.equal(shouldMaskDisplay(800, true, 800), true);
  assert.equal(shouldMaskDisplay(2000, false, 800), false);

  assert.equal(getErrorRulerPercent(0, 1200), 50);
  assert.equal(getErrorRulerPercent(-600, 1200), 25);
  assert.equal(getErrorRulerPercent(600, 1200), 75);
  assert.equal(getErrorRulerPercent(-5000, 1200), 2);
  assert.equal(getErrorRulerPercent(5000, 1200), 98);
});
