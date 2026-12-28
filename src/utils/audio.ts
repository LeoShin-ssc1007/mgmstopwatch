import type { AccuracyGradeKey } from '../game/rules';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextClass) return null;

  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {
      // Ignore autoplay restrictions before user gesture
    });
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'triangle',
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, ctx.currentTime + startOffset);

  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(
    volume,
    ctx.currentTime + startOffset + 0.008,
  );
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    ctx.currentTime + startOffset + duration,
  );

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

export function playStartClick(muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  playTone(ctx, 1080, 0, 0.045, 0.14, 'sine');
  playTone(ctx, 1620, 0, 0.028, 0.06, 'triangle');
}

export function playBlindCurtainCue(muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  playTone(ctx, 420, 0, 0.09, 0.045, 'sine');
}

export function playStopClick(muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  playTone(ctx, 640, 0, 0.045, 0.13, 'triangle');
  playTone(ctx, 320, 0.005, 0.06, 0.08, 'sine');
}

export function playResultChime(
  gradeKey: AccuracyGradeKey,
  muted: boolean,
): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (gradeKey === 'perfect') {
    playTone(ctx, 523.25, 0.08, 0.22, 0.12, 'triangle');
    playTone(ctx, 659.25, 0.16, 0.24, 0.12, 'triangle');
    playTone(ctx, 783.99, 0.24, 0.34, 0.13, 'triangle');
    playTone(ctx, 1046.5, 0.32, 0.45, 0.11, 'sine');
  } else if (gradeKey === 'great') {
    playTone(ctx, 523.25, 0.08, 0.2, 0.1, 'triangle');
    playTone(ctx, 659.25, 0.17, 0.28, 0.1, 'triangle');
  } else if (gradeKey === 'good') {
    playTone(ctx, 440, 0.09, 0.2, 0.08, 'sine');
    playTone(ctx, 523.25, 0.18, 0.22, 0.07, 'sine');
  } else {
    playTone(ctx, 293.66, 0.1, 0.22, 0.07, 'sine');
    playTone(ctx, 246.94, 0.22, 0.26, 0.06, 'sine');
  }
}

export function playErrorBump(muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  playTone(ctx, 180, 0, 0.09, 0.08, 'sawtooth');
}
