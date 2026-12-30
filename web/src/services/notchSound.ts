import type { NotchAlarmSound } from '../types/aurastage';

export const ALARM_SOUNDS: Array<{ id: NotchAlarmSound; label: string }> = [
  { id: 'chime', label: 'Chime' },
  { id: 'bell', label: 'Bell' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'marimba', label: 'Marimba' },
  { id: 'radar', label: 'Radar' },
  { id: 'gentle', label: 'Gentle' },
];

let activeCtx: AudioContext | null = null;
let stopTimer: number | null = null;
let repeatInterval: number | null = null;

function getCtx(): AudioContext | null {
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!activeCtx || activeCtx.state === 'closed') {
      activeCtx = new Ctor();
    }
    if (activeCtx.state === 'suspended') {
      void activeCtx.resume().catch(() => {});
    }
    return activeCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function triggerPattern(sound: NotchAlarmSound, volumePct: number): void {
  const ctx = getCtx();
  if (!ctx) return;
  const v = Math.max(0.02, Math.min(1, volumePct / 100)) * 0.35;
  switch (sound) {
    case 'bell':
      playTone(ctx, 880, 0, 0.9, v, 'triangle');
      playTone(ctx, 1318.5, 0.02, 0.7, v * 0.5, 'sine');
      break;
    case 'pulse':
      for (let i = 0; i < 3; i++) playTone(ctx, 740, i * 0.22, 0.14, v, 'square');
      break;
    case 'marimba':
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(ctx, f, i * 0.11, 0.35, v, 'triangle'));
      break;
    case 'radar':
      for (let i = 0; i < 4; i++) playTone(ctx, 1020, i * 0.18, 0.12, v * 0.9, 'sine');
      break;
    case 'gentle':
      playTone(ctx, 392, 0, 0.85, v * 0.65, 'sine');
      playTone(ctx, 493.88, 0.32, 0.95, v * 0.65, 'sine');
      break;
    case 'chime':
    default:
      playTone(ctx, 659.25, 0, 0.55, v, 'sine');
      playTone(ctx, 880, 0.18, 0.65, v * 0.9, 'sine');
      playTone(ctx, 1174.66, 0.38, 0.85, v * 0.75, 'sine');
      break;
  }
}

export function stopNotchAlarm(): void {
  if (repeatInterval !== null) {
    window.clearInterval(repeatInterval);
    repeatInterval = null;
  }
  if (stopTimer !== null) {
    window.clearTimeout(stopTimer);
    stopTimer = null;
  }
}

export function playNotchAlarm(sound: NotchAlarmSound = 'chime', volumePct = 75, previewOnly = false): void {
  stopNotchAlarm();
  triggerPattern(sound, volumePct);
  if (previewOnly) return;
  repeatInterval = window.setInterval(() => triggerPattern(sound, volumePct), 1800);
  stopTimer = window.setTimeout(stopNotchAlarm, 18000);
}
