import { useEffect, useRef } from 'react';
import {
  type AccuracyGradeKey,
  formatSeconds,
  shouldMaskDisplay,
} from '../game/rules';

export type DialPhase = 'ready' | 'running' | 'stopped';

interface StopwatchDialProps {
  phase: DialPhase;
  targetLabel: string;
  targetMs: number;
  isBlind: boolean;
  blindDelayMs: number;
  startPerfTimeRef: React.MutableRefObject<number | null>;
  stoppedElapsedMs: number | null;
  stoppedGradeKey: AccuracyGradeKey | null;
  stoppedDeltaText: string | null;
  stoppedDirectionText: string | null;
  onBlindCurtain?: () => void;
}

const TICK_INDICES = Array.from({ length: 60 }, (_, i) => i);

export function StopwatchDial({
  phase,
  targetLabel,
  targetMs,
  isBlind,
  blindDelayMs,
  startPerfTimeRef,
  stoppedElapsedMs,
  stoppedGradeKey,
  stoppedDeltaText,
  stoppedDirectionText,
  onBlindCurtain,
}: StopwatchDialProps) {
  const digitsRef = useRef<HTMLSpanElement>(null);
  const subLabelRef = useRef<HTMLSpanElement>(null);
  const blindCurtainFiredRef = useRef(false);
  const onBlindCurtainRef = useRef(onBlindCurtain);
  onBlindCurtainRef.current = onBlindCurtain;

  useEffect(() => {
    if (phase !== 'running') {
      blindCurtainFiredRef.current = false;
      return;
    }

    let rafId = 0;

    const updateFrame = () => {
      const startedAt = startPerfTimeRef.current;
      if (startedAt !== null && digitsRef.current && subLabelRef.current) {
        const elapsed = Math.max(0, performance.now() - startedAt);
        const masked = shouldMaskDisplay(elapsed, isBlind, blindDelayMs);

        if (masked) {
          if (!blindCurtainFiredRef.current) {
            blindCurtainFiredRef.current = true;
            onBlindCurtainRef.current?.();
          }
          if (digitsRef.current.textContent !== '?.??') {
            digitsRef.current.textContent = '?.??';
            digitsRef.current.dataset.masked = 'true';
            subLabelRef.current.textContent = '감각으로 정지하세요';
          }
        } else {
          digitsRef.current.textContent = formatSeconds(elapsed);
          digitsRef.current.dataset.masked = 'false';
          subLabelRef.current.textContent = isBlind
            ? `${(blindDelayMs / 1000).toFixed(1)}초 후 숨김`
            : '측정 중';
        }
      }
      rafId = window.requestAnimationFrame(updateFrame);
    };

    rafId = window.requestAnimationFrame(updateFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [phase, isBlind, blindDelayMs, startPerfTimeRef]);

  const displayDigits =
    phase === 'stopped' && stoppedElapsedMs !== null
      ? formatSeconds(stoppedElapsedMs)
      : phase === 'ready'
        ? formatSeconds(0)
        : '0.00';

  const ringColor =
    phase === 'stopped'
      ? stoppedGradeKey === 'perfect'
        ? '#00CD3C'
        : stoppedGradeKey === 'great'
          ? '#E5BC5B'
          : '#FF6B6B'
      : phase === 'running'
        ? '#00CD3C'
        : '#F4F6F5';

  return (
    <div
      className="relative mx-auto flex aspect-square w-full max-w-[340px] sm:max-w-[376px] items-center justify-center select-none"
      data-testid="stopwatch-dial"
      data-phase={phase}
      data-target-ms={targetMs}
    >
      {/* Subtle outer dial plate */}
      <svg
        viewBox="0 0 360 360"
        className="h-full w-full"
        aria-hidden="true"
      >
        {/* Top crown stem suggestion */}
        <rect x="166" y="6" width="28" height="12" rx="3" fill="#2F373D" />
        <rect x="174" y="18" width="12" height="10" fill="#465058" />

        {/* Outer bevel ring */}
        <circle
          cx="180"
          cy="190"
          r="160"
          fill="#0E1113"
          stroke="#2A3137"
          strokeWidth="1.5"
        />

        {/* Secondary fine calibration ring */}
        <circle
          cx="180"
          cy="190"
          r="146"
          fill="none"
          stroke={phase === 'running' ? ringColor : '#22282D'}
          strokeWidth={phase === 'running' ? '2.5' : '1.25'}
          className={
            phase === 'running' && isBlind ? 'animate-blind-breathe' : ''
          }
          style={{ transformOrigin: '180px 190px' }}
        />

        {/* Result precision border */}
        {phase === 'stopped' && (
          <circle
            cx="180"
            cy="190"
            r="146"
            fill="none"
            stroke={ringColor}
            strokeWidth="3"
          />
        )}

        {/* 60-tick mechanical bezel */}
        {TICK_INDICES.map((i) => {
          const isMajor = i % 5 === 0;
          const isCardinal = i % 15 === 0;
          const angleDeg = i * 6 - 90;
          const angleRad = (angleDeg * Math.PI) / 180;
          const rOuter = 138;
          const rInner = isCardinal ? 120 : isMajor ? 125 : 131;
          const x1 = 180 + Math.cos(angleRad) * rInner;
          const y1 = 190 + Math.sin(angleRad) * rInner;
          const x2 = 180 + Math.cos(angleRad) * rOuter;
          const y2 = 190 + Math.sin(angleRad) * rOuter;

          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={
                isCardinal
                  ? phase === 'stopped'
                    ? ringColor
                    : '#F4F6F5'
                  : isMajor
                    ? '#6B7673'
                    : '#2F373D'
              }
              strokeWidth={isCardinal ? 2.5 : isMajor ? 1.75 : 1}
              strokeLinecap="round"
            />
          );
        })}

        {/* Signature Melon Green index triangle at 12 o'clock */}
        <polygon points="180,58 174,47 186,47" fill="#00CD3C" />
      </svg>

      {/* Center Readout Overlay */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-[22px] text-center">
        <span className="text-xs font-medium tracking-wide text-[#9AA3A0]">
          목표 {targetLabel}
        </span>

        <div className="mt-1 flex items-baseline justify-center gap-1">
          <span
            ref={digitsRef}
            data-testid="stopwatch-readout"
            className={`font-mono text-[clamp(3.3rem,9vw,4.6rem)] font-bold leading-none tracking-tight tabular-nums ${
              phase === 'stopped'
                ? stoppedGradeKey === 'perfect'
                  ? 'text-[#00CD3C]'
                  : stoppedGradeKey === 'great'
                    ? 'text-[#E5BC5B]'
                    : 'text-[#F4F6F5]'
                : 'text-[#F4F6F5]'
            }`}
          >
            {displayDigits}
          </span>
          <span className="text-lg font-medium text-[#9AA3A0]">초</span>
        </div>

        <span
          ref={subLabelRef}
          className={`mt-2.5 text-sm font-medium ${
            phase === 'stopped'
              ? stoppedGradeKey === 'perfect'
                ? 'text-[#00CD3C]'
                : stoppedGradeKey === 'great'
                  ? 'text-[#E5BC5B]'
                  : 'text-[#FF7878]'
              : phase === 'running'
                ? 'text-[#00CD3C]'
                : 'text-[#9AA3A0]'
          }`}
        >
          {phase === 'ready'
            ? isBlind
              ? `시작 후 ${(blindDelayMs / 1000).toFixed(1)}초 뒤 숫자 숨김`
              : '숫자 공개 모드 · 준비 완료'
            : phase === 'running'
              ? isBlind
                ? `${(blindDelayMs / 1000).toFixed(1)}초 후 숨김`
                : '측정 중'
              : `${stoppedDeltaText ?? ''} · ${stoppedDirectionText ?? ''}`}
        </span>
      </div>
    </div>
  );
}
