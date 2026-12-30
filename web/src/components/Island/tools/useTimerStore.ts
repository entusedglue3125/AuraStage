import { useEffect, useState } from 'react';
import { notchApi } from '../../../services/notchApi';
import { playNotchAlarm, stopNotchAlarm } from '../../../services/notchSound';
import type { NotchAlarmSound } from '../../../types/aurastage';

export type TimerMode = 'focus' | 'break';

export interface TimerState {
  mode: TimerMode;
  duration: number;
  endsAt: number | null;
  remaining: number;
  finished: boolean;
  custom?: Partial<Record<TimerMode, number>>;
}

export const TIMER_PRESETS: Record<TimerMode, number[]> = {
  focus: [15 * 60, 25 * 60, 45 * 60],
  break: [5 * 60, 10 * 60, 15 * 60],
};

const INITIAL: TimerState = {
  mode: 'focus',
  duration: 25 * 60,
  endsAt: null,
  remaining: 25 * 60,
  finished: false,
};

let state: TimerState = { ...INITIAL };
let ringing = false;
let alarmSound: NotchAlarmSound = 'chime';
let alarmVolume = 75;
let endTimeout: number | null = null;
let loaded = false;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach(fn => fn());
}

function persist(): void {
  void notchApi.setStore('timer', state);
}

function remainingOf(s: TimerState, now = Date.now()): number {
  if (s.endsAt === null) return s.remaining;
  return Math.max(0, (s.endsAt - now) / 1000);
}

function scheduleEnd(): void {
  if (endTimeout !== null) {
    window.clearTimeout(endTimeout);
    endTimeout = null;
  }
  if (state.endsAt === null) return;
  const wait = Math.max(0, state.endsAt - Date.now());
  endTimeout = window.setTimeout(() => {
    endTimeout = null;
    if (state.endsAt !== null && remainingOf(state) <= 0.1) {
      state = { ...state, endsAt: null, remaining: 0, finished: true };
      ringing = true;
      playNotchAlarm(alarmSound, alarmVolume, false);
      persist();
      emit();
    } else {
      scheduleEnd();
    }
  }, wait);
}

function setState(updater: (prev: TimerState) => TimerState): void {
  state = updater(state);
  scheduleEnd();
  persist();
  emit();
}

export function configureTimerAlarm(sound?: NotchAlarmSound, volume?: number): void {
  if (sound) alarmSound = sound;
  if (typeof volume === 'number') alarmVolume = volume;
}

export const timerActions = {
  silence(): void {
    stopNotchAlarm();
    ringing = false;
    emit();
  },
  dismiss(): void {
    timerActions.silence();
    setState(s => {
      if (!s.finished) return s;
      const mode: TimerMode = s.mode === 'focus' ? 'break' : 'focus';
      const duration = s.custom?.[mode] ?? (mode === 'break' ? TIMER_PRESETS.break[0] : TIMER_PRESETS.focus[1]);
      return { ...s, mode, duration, remaining: duration, endsAt: null, finished: false };
    });
  },
  start(): void {
    timerActions.silence();
    setState(s => ({ ...s, endsAt: Date.now() + Math.max(1, s.remaining) * 1000, finished: false }));
  },
  pause(): void {
    setState(s => ({ ...s, remaining: remainingOf(s), endsAt: null }));
  },
  reset(): void {
    timerActions.silence();
    setState(s => ({ ...s, remaining: s.duration, endsAt: null, finished: false }));
  },
  select(mode: TimerMode, duration: number): void {
    timerActions.silence();
    setState(s => ({ ...s, mode, duration, remaining: duration, endsAt: null, finished: false }));
  },
  setCustomMinutes(minutes: number): void {
    const m = Math.max(1, Math.min(180, Math.round(minutes || 1)));
    const duration = m * 60;
    timerActions.silence();
    setState(s => ({
      ...s,
      duration,
      remaining: duration,
      endsAt: null,
      finished: false,
      custom: TIMER_PRESETS[s.mode].includes(duration) ? s.custom : { ...s.custom, [s.mode]: duration },
    }));
  },
};

export function formatTimerClock(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function useTimerState() {
  const [, bump] = useState(0);

  useEffect(() => {
    const sub = () => bump(n => n + 1);
    listeners.add(sub);
    if (!loaded) {
      loaded = true;
      void notchApi.getStore<TimerState>('timer', INITIAL).then(saved => {
        if (saved && typeof saved.duration === 'number') {
          state = { ...INITIAL, ...saved };
          scheduleEnd();
          emit();
        }
      });
    }
    return () => {
      listeners.delete(sub);
    };
  }, []);

  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (state.endsAt === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [state.endsAt]);

  return {
    timer: state,
    remaining: remainingOf(state, now),
    running: state.endsAt !== null,
    ringing,
  };
}
