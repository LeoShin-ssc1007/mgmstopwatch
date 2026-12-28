/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ErrorRuler } from './components/ErrorRuler';
import {
  LeaderboardPanel,
  type LeaderboardTab,
} from './components/LeaderboardPanel';
import { ResetConfirmModal } from './components/ResetConfirmModal';
import { type DialPhase, StopwatchDial } from './components/StopwatchDial';
import {
  type GameRecord,
  MAX_NAME_LENGTH,
  TARGETS,
  TARGET_MAP,
  type TargetId,
  buildTargetLeaderboard,
  computeAttemptMetrics,
  createGameRecord,
  findAttempt,
  formatAbsError,
  formatSeconds,
  getNextAvailableTarget,
  getPlayerProgress,
  validatePlayerName,
} from './game/rules';
import {
  playBlindCurtainCue,
  playErrorBump,
  playResultChime,
  playStartClick,
  playStopClick,
} from './utils/audio';
import {
  clearRecords,
  loadPreferences,
  loadRecords,
  savePreferences,
  saveRecords,
} from './utils/storage';

type AppScreen = 'title' | 'playing' | 'gameover';

function checkAutoStart(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

export default function App() {
  const initialRecords = useMemo(() => loadRecords(), []);
  const initialPrefs = useMemo(() => loadPreferences(), []);
  const isAutoStart = useMemo(() => checkAutoStart(), []);

  const [records, setRecords] = useState<GameRecord[]>(initialRecords);
  const [nameInput, setNameInput] = useState<string>(isAutoStart ? '게스트' : '');
  const [activePlayer, setActivePlayer] = useState<string>(
    isAutoStart ? '게스트' : '',
  );
  const [selectedTarget, setSelectedTarget] = useState<TargetId>('5');
  const [isBlind, setIsBlind] = useState<boolean>(initialPrefs.isBlind);
  const [muted, setMuted] = useState<boolean>(initialPrefs.muted);

  const [screen, setScreen] = useState<AppScreen>(
    isAutoStart && !findAttempt(initialRecords, '게스트', '5')
      ? 'playing'
      : 'title',
  );
  const [dialPhase, setDialPhase] = useState<DialPhase>('ready');
  const [nameError, setNameError] = useState<string | null>(null);
  const [lastRecord, setLastRecord] = useState<GameRecord | null>(null);
  const [leaderboardTab, setLeaderboardTab] = useState<LeaderboardTab>('5');
  const [resetModalOpen, setResetModalOpen] = useState<boolean>(false);

  const startPerfTimeRef = useRef<number | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Keep body data-state in sync for accessibility & automated state inspection
  useEffect(() => {
    document.body.dataset.state = screen;
  }, [screen]);

  // Persist user preferences
  useEffect(() => {
    savePreferences({ isBlind, muted });
  }, [isBlind, muted]);

  const currentDisplayName = screen === 'title' ? nameInput : activePlayer;
  const targetConfig = TARGET_MAP[selectedTarget];

  const playerProgress = useMemo(
    () => getPlayerProgress(records, currentDisplayName),
    [records, currentDisplayName],
  );

  const existingAttemptForSelected = useMemo(
    () => findAttempt(records, nameInput, selectedTarget),
    [records, nameInput, selectedTarget],
  );

  const nextAvailableTarget = useMemo(
    () => getNextAvailableTarget(records, activePlayer || nameInput),
    [records, activePlayer, nameInput],
  );

  const lastAttemptMetrics = useMemo(() => {
    if (!lastRecord) return null;
    return computeAttemptMetrics(
      lastRecord.elapsedMs,
      TARGET_MAP[lastRecord.targetId].targetMs,
    );
  }, [lastRecord]);

  const lastAttemptRankInfo = useMemo(() => {
    if (!lastRecord) return null;
    const board = buildTargetLeaderboard(records, lastRecord.targetId);
    const entry = board.find((item) => item.id === lastRecord.id);
    return {
      rank: entry?.rank ?? board.length,
      total: board.length,
    };
  }, [records, lastRecord]);

  const playerAllCompletedSummary = useMemo(() => {
    const done = TARGETS.map((t) => playerProgress[t.id]).filter(
      (r): r is GameRecord => Boolean(r),
    );
    if (done.length < TARGETS.length) return null;
    const avgMs = Math.round(
      done.reduce((sum, r) => sum + r.absErrorMs, 0) / done.length,
    );
    return { records: done, avgMs };
  }, [playerProgress]);

  const enterPlayingStage = useCallback(
    (playerRawName?: string, targetOverride?: TargetId) => {
      const candidateName = playerRawName ?? nameInput;
      const targetId = targetOverride ?? selectedTarget;
      const validation = validatePlayerName(candidateName);

      if (!validation.valid) {
        setNameError(validation.error ?? '도전할 이름을 먼저 입력해주세요.');
        playErrorBump(muted);
        nameInputRef.current?.focus();
        return;
      }

      const duplicate = findAttempt(records, validation.trimmed, targetId);
      if (duplicate) {
        setNameError(null);
        playErrorBump(muted);
        return;
      }

      setNameError(null);
      setActivePlayer(validation.trimmed);
      setNameInput(validation.trimmed);
      setSelectedTarget(targetId);
      setLeaderboardTab(targetId);
      setLastRecord(null);
      setDialPhase('ready');
      startPerfTimeRef.current = null;
      setScreen('playing');
    },
    [nameInput, selectedTarget, records, muted],
  );

  const startStopwatch = useCallback(() => {
    if (screen !== 'playing' || dialPhase !== 'ready') return;

    // Extra safety guard against duplicate play
    const duplicate = findAttempt(records, activePlayer, selectedTarget);
    if (duplicate) {
      setScreen('title');
      setNameError(
        `이미 '${activePlayer}'님은 ${TARGET_MAP[selectedTarget].label}에 도전했습니다.`,
      );
      return;
    }

    startPerfTimeRef.current = performance.now();
    setDialPhase('running');
    playStartClick(muted);
  }, [screen, dialPhase, records, activePlayer, selectedTarget, muted]);

  const stopStopwatch = useCallback(() => {
    if (screen !== 'playing' || dialPhase !== 'running') return;
    const startedAt = startPerfTimeRef.current;
    if (startedAt === null) return;

    const elapsedMs = Math.max(0, Math.round(performance.now() - startedAt));
    startPerfTimeRef.current = null;

    const newRecord = createGameRecord({
      playerName: activePlayer,
      targetId: selectedTarget,
      elapsedMs,
      isBlind,
    });

    const nextRecords = [...records, newRecord];
    setRecords(nextRecords);
    saveRecords(nextRecords);

    setLastRecord(newRecord);
    setLeaderboardTab(selectedTarget);
    setDialPhase('stopped');
    setScreen('gameover');

    playStopClick(muted);
    playResultChime(newRecord.gradeKey, muted);
  }, [
    screen,
    dialPhase,
    activePlayer,
    selectedTarget,
    isBlind,
    records,
    muted,
  ]);

  const handleReturnToLobby = useCallback(
    (clearPlayerName: boolean) => {
      startPerfTimeRef.current = null;
      setDialPhase('ready');
      setNameError(null);
      setScreen('title');

      if (clearPlayerName) {
        setNameInput('');
        setActivePlayer('');
        setSelectedTarget('5');
        window.setTimeout(() => nameInputRef.current?.focus(), 40);
      } else {
        const nextUnplayed = getNextAvailableTarget(records, activePlayer);
        if (nextUnplayed) {
          setSelectedTarget(nextUnplayed);
        }
      }
    },
    [records, activePlayer],
  );

  const handleConfirmReset = useCallback(() => {
    clearRecords();
    setRecords([]);
    setLastRecord(null);
    setNameError(null);
    setResetModalOpen(false);
    startPerfTimeRef.current = null;
    setDialPhase('ready');
    setScreen('title');
  }, []);

  const handleToggleMute = useCallback(
    (e?: React.MouseEvent<HTMLButtonElement>) => {
      e?.currentTarget.blur();
      setMuted((prev) => !prev);
    },
    [],
  );

  const handleBlindCurtain = useCallback(() => {
    playBlindCurtainCue(muted);
  }, [muted]);

  // Global keyboard shortcuts (Space/Enter for stopwatch, M for mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const isTyping =
        targetEl?.tagName === 'INPUT' ||
        targetEl?.tagName === 'TEXTAREA' ||
        targetEl?.isContentEditable;

      if (resetModalOpen) return;

      if (!isTyping && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        setMuted((prev) => !prev);
        return;
      }

      if (e.repeat) return;

      if (screen === 'playing' && !isTyping) {
        if (e.code === 'Space' || e.key === 'Enter') {
          e.preventDefault();
          if (dialPhase === 'ready') {
            startStopwatch();
          } else if (dialPhase === 'running') {
            stopStopwatch();
          }
        }
        return;
      }

      if (screen === 'gameover' && !isTyping && e.key === 'Enter') {
        e.preventDefault();
        if (nextAvailableTarget) {
          enterPlayingStage(activePlayer, nextAvailableTarget);
        } else {
          handleReturnToLobby(true);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    screen,
    dialPhase,
    resetModalOpen,
    startStopwatch,
    stopStopwatch,
    nextAvailableTarget,
    activePlayer,
    enterPlayingStage,
    handleReturnToLobby,
  ]);

  const handleLobbyFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    enterPlayingStage();
  };

  return (
    <div className="min-h-screen bg-[#0B0D0E] text-[#F4F6F5]">
      {/* Compact Game Shell Bar */}
      <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <button
          type="button"
          onClick={() => {
            if (dialPhase === 'running') return;
            handleReturnToLobby(false);
          }}
          disabled={dialPhase === 'running'}
          className="text-left disabled:cursor-default whitespace-nowrap shrink-0"
          aria-label="MGM Stop Watch 홈으로 이동"
        >
          <span
            className="text-xl font-extrabold tracking-tight text-[#F4F6F5]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <span className="text-[#00CD3C]">MGM</span> Stop Watch
          </span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            tabIndex={-1}
            onClick={handleToggleMute}
            aria-label={muted ? '소리 켜기' : '소리 끄기'}
            aria-pressed={muted}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#272D32] bg-[#14171A] text-[#F4F6F5] hover:bg-[#1E2327] transition-colors"
          >
            {muted ? (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Main Two-Column Desktop Studio Layout */}
      <main className="mx-auto grid max-w-[1160px] grid-cols-1 gap-6 px-5 pb-10 sm:px-8 lg:grid-cols-[minmax(0,1.28fr)_minmax(340px,0.72fr)] lg:items-stretch lg:gap-8">
        {/* Dominant Stage Panel */}
        <section
          className="rounded-xl border border-[#272D32] bg-[#14171A] p-6 sm:p-8"
          aria-label="게임 무대"
        >
          {screen === 'title' && (
            <div className="animate-settle-pop">
              <div className="max-w-xl">
                <h1
                  className="break-keep text-[clamp(1.75rem,3.6vw,2.5rem)] font-extrabold leading-[1.15] tracking-tight text-[#F4F6F5]"
                  style={{
                    fontFamily: 'var(--font-display)',
                    textWrap: 'balance',
                  }}
                >
                  5초 · 7.77초 · 10초 정밀 도전
                </h1>
                <p className="mt-2.5 break-keep text-[15px] leading-relaxed text-[#9AA3A0]">
                  이름당 각 목표 시간에 딱 한 번씩만 도전할 수 있습니다. 가장
                  가까운 기록이 1위가 됩니다.
                </p>
              </div>

              <form
                onSubmit={handleLobbyFormSubmit}
                className="mt-7 space-y-6"
                noValidate
              >
                {/* Name input */}
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <label
                      htmlFor="player-name-input"
                      className="text-sm font-semibold text-[#F4F6F5]"
                    >
                      도전자 이름
                    </label>
                    <span className="text-xs text-[#9AA3A0] tabular-nums">
                      {nameInput.trim().length}/{MAX_NAME_LENGTH}자
                    </span>
                  </div>
                  <input
                    ref={nameInputRef}
                    id="player-name-input"
                    type="text"
                    value={nameInput}
                    maxLength={MAX_NAME_LENGTH}
                    autoComplete="off"
                    placeholder="예: 김민수"
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      if (nameError) setNameError(null);
                    }}
                    aria-invalid={Boolean(nameError)}
                    aria-describedby={
                      nameError ? 'player-name-error' : 'player-name-hint'
                    }
                    className={`mt-2 w-full min-h-[48px] rounded-lg border bg-[#0E1113] px-4 text-base font-medium text-[#F4F6F5] placeholder:text-[#66706D] transition-colors ${
                      nameError
                        ? 'border-[#FF6B6B] bg-[#FF6B6B]/[0.06]'
                        : 'border-[#272D32] focus:border-[#00CD3C] focus:bg-[#0B0D0E]'
                    }`}
                  />
                  {nameError ? (
                    <p
                      id="player-name-error"
                      role="alert"
                      className="mt-2 text-xs font-medium text-[#FF7878]"
                    >
                      {nameError}
                    </p>
                  ) : (
                    <p
                      id="player-name-hint"
                      className="mt-2 text-xs text-[#9AA3A0]"
                    >
                      동일한 이름(대소문자·공백 무시)은 각 종목당 1회만 기록됩니다.
                    </p>
                  )}
                </div>

                {/* Target time selector */}
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-[#F4F6F5]">
                      목표 시간 선택
                    </span>
                    <span className="text-xs text-[#9AA3A0]">
                      종목별 1회 한정
                    </span>
                  </div>
                  <div
                    className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
                    role="radiogroup"
                    aria-label="목표 시간 선택"
                  >
                    {TARGETS.map((target) => {
                      const attempted = playerProgress[target.id];
                      const isSelected = selectedTarget === target.id;
                      return (
                        <button
                          key={target.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => {
                            setSelectedTarget(target.id);
                            setLeaderboardTab(target.id);
                            if (nameError) setNameError(null);
                          }}
                          className={`flex min-h-[92px] flex-col items-start justify-between rounded-lg border p-4 text-left transition-colors ${
                            isSelected
                              ? attempted
                                ? 'border-[#3B444A] bg-[#1A1F23] text-[#9AA3A0]'
                                : 'border-[#00CD3C] bg-[#00CD3C]/[0.12] text-[#F4F6F5]'
                              : attempted
                                ? 'border-[#22282D] bg-[#0F1214] text-[#7D8784] hover:border-[#343D43]'
                                : 'border-[#272D32] bg-[#0E1113] text-[#F4F6F5] hover:border-[#3B444A]'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="flex items-baseline gap-0.5 whitespace-nowrap">
                              <span
                                className={`font-mono text-2xl font-bold tracking-tight tabular-nums ${
                                  isSelected && !attempted
                                    ? 'text-[#00CD3C]'
                                    : ''
                                }`}
                              >
                                {target.id === '5'
                                  ? '5.00'
                                  : target.id === '7.77'
                                    ? '7.77'
                                    : '10.00'}
                              </span>
                              <span
                                className={`text-sm font-semibold ${
                                  attempted
                                    ? 'text-[#7D8784]'
                                    : isSelected
                                      ? 'text-[#00CD3C]/85'
                                      : 'text-[#9AA3A0]'
                                }`}
                              >
                                초
                              </span>
                            </span>
                            {attempted && (
                              <Lock
                                className="h-3.5 w-3.5 shrink-0 text-[#7D8784]"
                                aria-label="도전 완료"
                              />
                            )}
                          </div>
                          <span
                            className={`mt-2 text-xs tabular-nums ${
                              attempted
                                ? 'text-[#7D8784]'
                                : isSelected
                                  ? 'text-[#D6E8DC]'
                                  : 'text-[#9AA3A0]'
                            }`}
                          >
                            {attempted
                              ? `완료 · ${formatSeconds(attempted.elapsedMs)}초`
                              : target.subtitle}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Display Mode Toggle (Blind vs Visible) */}
                <div className="flex flex-col gap-3 border-t border-[#22282D] pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-sm font-semibold text-[#F4F6F5]">
                      측정 방식
                    </div>
                    <div className="mt-0.5 text-xs text-[#9AA3A0]">
                      {isBlind
                        ? `시작 후 ${(targetConfig.blindDelayMs / 1000).toFixed(1)}초 뒤 숫자가 숨겨집니다.`
                        : '측정 중에도 현재 초가 계속 보입니다.'}
                    </div>
                  </div>
                  <div
                    className="inline-flex rounded-lg bg-[#0E1113] p-1 border border-[#22282D] self-start sm:self-auto"
                    role="group"
                    aria-label="측정 방식 선택"
                  >
                    <button
                      type="button"
                      aria-pressed={isBlind}
                      onClick={() => setIsBlind(true)}
                      className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        isBlind
                          ? 'bg-[#00CD3C] text-[#07110A]'
                          : 'text-[#9AA3A0] hover:text-[#F4F6F5]'
                      }`}
                    >
                      블라인드
                    </button>
                    <button
                      type="button"
                      aria-pressed={!isBlind}
                      onClick={() => setIsBlind(false)}
                      className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        !isBlind
                          ? 'bg-[#00CD3C] text-[#07110A]'
                          : 'text-[#9AA3A0] hover:text-[#F4F6F5]'
                      }`}
                    >
                      숫자 공개
                    </button>
                  </div>
                </div>

                {/* Already completed notice */}
                {existingAttemptForSelected && (
                  <div
                    role="status"
                    className="rounded-lg border border-[#2F373D] bg-[#0E1113] px-4 py-3 text-sm text-[#F4F6F5]"
                  >
                    <span className="font-semibold text-[#E5BC5B]">
                      {existingAttemptForSelected.playerName}
                    </span>
                    님은 이미{' '}
                    <span className="font-semibold">
                      {targetConfig.label}
                    </span>
                    에 도전했습니다 (기록{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatSeconds(existingAttemptForSelected.elapsedMs)}초
                    </span>
                    ).
                    {nextAvailableTarget && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTarget(nextAvailableTarget);
                          setLeaderboardTab(nextAvailableTarget);
                          setNameError(null);
                        }}
                        className="ml-2 font-semibold text-[#00CD3C] underline underline-offset-2"
                      >
                        {TARGET_MAP[nextAvailableTarget].label} 선택
                      </button>
                    )}
                  </div>
                )}

                {/* Primary Start CTA */}
                <div className="pt-1">
                  <button
                    type="submit"
                    data-start="true"
                    className={`flex min-h-[54px] w-full items-center justify-center gap-2 rounded-lg px-6 text-base font-bold transition-colors ${
                      existingAttemptForSelected
                        ? 'bg-[#252C31] text-[#8A9491] hover:bg-[#2C343A]'
                        : 'bg-[#00CD3C] text-[#07110A] hover:bg-[#00E043]'
                    }`}
                  >
                    <span>
                      {existingAttemptForSelected
                        ? '이미 완료한 종목입니다'
                        : `${targetConfig.label} 도전하기`}
                    </span>
                    {!existingAttemptForSelected && (
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {screen === 'playing' && (
            <div className="animate-settle-pop flex flex-col items-center">
              {/* Top stage context strip */}
              <div className="flex w-full items-center justify-between gap-4 border-b border-[#22282D] pb-4">
                <div className="min-w-0">
                  <div className="truncate text-base font-bold text-[#F4F6F5]">
                    {activePlayer}
                  </div>
                  <div className="mt-0.5 text-xs text-[#9AA3A0]">
                    <span>{targetConfig.label} 도전</span>
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span>{isBlind ? '블라인드' : '숫자 공개'}</span>
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span>단 1회 측정</span>
                  </div>
                </div>

                {dialPhase === 'ready' && (
                  <button
                    type="button"
                    onClick={() => handleReturnToLobby(false)}
                    className="flex min-h-[38px] items-center gap-1 rounded-lg px-3 text-xs font-medium text-[#9AA3A0] hover:bg-[#1E2327] hover:text-[#F4F6F5] transition-colors whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    돌아가기
                  </button>
                )}
              </div>

              {/* Center Precision Dial */}
              <div className="my-6 w-full sm:my-8">
                <StopwatchDial
                  phase={dialPhase}
                  targetLabel={targetConfig.label}
                  targetMs={targetConfig.targetMs}
                  isBlind={isBlind}
                  blindDelayMs={targetConfig.blindDelayMs}
                  startPerfTimeRef={startPerfTimeRef}
                  stoppedElapsedMs={null}
                  stoppedGradeKey={null}
                  stoppedDeltaText={null}
                  stoppedDirectionText={null}
                  onBlindCurtain={handleBlindCurtain}
                />
              </div>

              {/* Single Dominant Action Button */}
              <button
                type="button"
                onClick={dialPhase === 'ready' ? startStopwatch : stopStopwatch}
                className={`min-h-[60px] w-full max-w-[340px] rounded-xl text-lg font-extrabold tracking-tight transition-transform active:scale-[0.98] ${
                  dialPhase === 'ready'
                    ? 'bg-[#00CD3C] text-[#07110A] hover:bg-[#00E043]'
                    : 'bg-[#E5BC5B] text-[#171206] hover:bg-[#F0C86B]'
                }`}
              >
                {dialPhase === 'ready' ? '시작' : '정지'}
              </button>

              <p className="mt-4 text-center text-xs text-[#9AA3A0]">
                버튼을 누르거나 키보드 Space / Enter로{' '}
                {dialPhase === 'ready' ? '시작' : '정지'}하세요 · M 소리 켜기/끄기
              </p>
            </div>
          )}

          {screen === 'gameover' && lastRecord && lastAttemptMetrics && (
            <div className="animate-settle-pop flex flex-col items-center">
              <div className="flex w-full items-baseline justify-between gap-4 border-b border-[#22282D] pb-4">
                <div className="min-w-0">
                  <div className="truncate text-base font-bold text-[#F4F6F5]">
                    {lastRecord.playerName} · {targetConfig.label} 결과
                  </div>
                  <div className="mt-0.5 text-xs text-[#9AA3A0]">
                    <span>{lastAttemptMetrics.gradeLabel}</span>
                    {lastAttemptRankInfo && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span className="tabular-nums">
                          {lastRecord.targetId === '5'
                            ? '5초'
                            : lastRecord.targetId === '7.77'
                              ? '7.77초'
                              : '10초'}{' '}
                          순위 {lastAttemptRankInfo.rank}위 /{' '}
                          {lastAttemptRankInfo.total}명
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <span className="text-xs font-medium text-[#00CD3C] whitespace-nowrap shrink-0">
                  기록 저장됨
                </span>
              </div>

              <div className="my-5 w-full">
                <StopwatchDial
                  phase="stopped"
                  targetLabel={targetConfig.label}
                  targetMs={targetConfig.targetMs}
                  isBlind={lastRecord.isBlind}
                  blindDelayMs={targetConfig.blindDelayMs}
                  startPerfTimeRef={startPerfTimeRef}
                  stoppedElapsedMs={lastRecord.elapsedMs}
                  stoppedGradeKey={lastRecord.gradeKey}
                  stoppedDeltaText={lastAttemptMetrics.formattedDelta}
                  stoppedDirectionText={lastAttemptMetrics.directionText}
                />
              </div>

              {/* Result Feedback Message */}
              <p className="text-center text-sm font-medium text-[#F4F6F5]">
                {lastAttemptMetrics.gradeMessage}
              </p>

              {/* Key Precision Metrics Strip */}
              <div className="mt-5 grid w-full grid-cols-3 divide-x divide-[#22282D] border-y border-[#22282D] py-4 text-center">
                <div className="px-2">
                  <div className="text-xs text-[#9AA3A0]">측정 기록</div>
                  <div className="mt-1 font-mono text-lg font-bold text-[#F4F6F5] tabular-nums">
                    {lastAttemptMetrics.formattedDetailed}초
                  </div>
                </div>
                <div className="px-2">
                  <div className="text-xs text-[#9AA3A0]">오차</div>
                  <div
                    className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                      lastRecord.gradeKey === 'perfect'
                        ? 'text-[#00CD3C]'
                        : lastRecord.gradeKey === 'great'
                          ? 'text-[#E5BC5B]'
                          : 'text-[#FF7878]'
                    }`}
                  >
                    {lastAttemptMetrics.formattedDelta}
                  </div>
                </div>
                <div className="px-2">
                  <div className="text-xs text-[#9AA3A0]">종목 순위</div>
                  <div
                    className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                      lastAttemptRankInfo?.rank === 1
                        ? 'text-[#E5BC5B]'
                        : 'text-[#F4F6F5]'
                    }`}
                  >
                    {lastAttemptRankInfo ? `${lastAttemptRankInfo.rank}위` : '-'}
                  </div>
                </div>
              </div>

              {/* Visual Error Scale */}
              <div className="mt-5 w-full">
                <ErrorRuler
                  errorMs={lastRecord.errorMs}
                  rangeMs={targetConfig.rulerRangeMs}
                  targetLabel={targetConfig.label}
                  gradeKey={lastRecord.gradeKey}
                />
              </div>

              {/* All 3 completed summary */}
              {playerAllCompletedSummary && (
                <div className="mt-5 w-full rounded-lg border border-[#00CD3C]/30 bg-[#00CD3C]/[0.08] px-4 py-3 text-sm text-[#F4F6F5]">
                  <span className="font-semibold text-[#00CD3C]">
                    {activePlayer}님의 3종목 도전이 모두 완료되었습니다.
                  </span>{' '}
                  <span className="text-[#C8D4CC] tabular-nums">
                    평균 오차 {formatAbsError(playerAllCompletedSummary.avgMs)}
                  </span>
                </div>
              )}

              {/* Next Actions */}
              <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row">
                {nextAvailableTarget ? (
                  <>
                    <button
                      type="button"
                      data-start="true"
                      onClick={() =>
                        enterPlayingStage(activePlayer, nextAvailableTarget)
                      }
                      className="flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#00CD3C] px-5 text-sm font-bold text-[#07110A] hover:bg-[#00E043] transition-colors whitespace-nowrap"
                    >
                      <span>
                        다음 목표 도전 ({TARGET_MAP[nextAvailableTarget].label})
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReturnToLobby(true)}
                      className="min-h-[50px] rounded-lg border border-[#2F373D] bg-[#0E1113] px-5 text-sm font-semibold text-[#F4F6F5] hover:bg-[#1E2327] transition-colors whitespace-nowrap shrink-0"
                    >
                      다른 이름으로 시작
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-start="true"
                    onClick={() => handleReturnToLobby(true)}
                    className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-lg bg-[#00CD3C] px-5 text-sm font-bold text-[#07110A] hover:bg-[#00E043] transition-colors"
                  >
                    <span>다음 참가자 이름 입력</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Live Leaderboard Panel */}
        <LeaderboardPanel
          records={records}
          activeTab={leaderboardTab}
          onTabChange={setLeaderboardTab}
          currentPlayerName={currentDisplayName}
          onResetClick={() => setResetModalOpen(true)}
          isRunning={dialPhase === 'running'}
        />
      </main>

      <ResetConfirmModal
        open={resetModalOpen}
        recordCount={records.length}
        onCancel={() => setResetModalOpen(false)}
        onConfirm={handleConfirmReset}
      />
    </div>
  );
}
