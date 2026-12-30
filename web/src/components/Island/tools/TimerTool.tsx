import React, { useEffect, useState } from 'react';
import { BellOff, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';
import { ALARM_SOUNDS, playNotchAlarm } from '../../../services/notchSound';
import { getContrastingInk } from '../../../services/typography';
import type { AuraStageMotionSettings, ColorPalette, NotchAlarmSound } from '../../../types/aurastage';
import { configureTimerAlarm, formatTimerClock, TIMER_PRESETS, timerActions, useTimerState } from './useTimerStore';

interface TimerToolProps {
  palette: ColorPalette;
  settings: AuraStageMotionSettings;
  onUpdateSettings?: (next: AuraStageMotionSettings) => void;
}

export const TimerTool: React.FC<TimerToolProps> = ({ palette, settings, onUpdateSettings }) => {
  const { timer, remaining, running, ringing } = useTimerState();
  const [customMin, setCustomMin] = useState(String(Math.round(timer.duration / 60)));
  const accentInk = getContrastingInk(palette.accent);
  const sound = (settings.notchAlarmSound || 'chime') as NotchAlarmSound;
  const volume = settings.notchAlarmVolume ?? 75;

  useEffect(() => {
    configureTimerAlarm(sound, volume);
  }, [sound, volume]);

  const progress = timer.duration > 0 ? Math.max(0, Math.min(1, 1 - remaining / timer.duration)) : 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between gap-2.5 pt-2">
      {/* Mode Switch */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex p-0.5 rounded-full bg-white/[0.08] border border-white/10">
          {(['focus', 'break'] as const).map(m => (
            <button
              key={m}
              type="button"
              onClick={() => timerActions.select(m, TIMER_PRESETS[m][0])}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold capitalize transition-colors ${
                timer.mode === m ? 'bg-white/20 text-white' : 'text-white/50 hover:text-white'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {TIMER_PRESETS[timer.mode].map(sec => (
            <button
              key={sec}
              type="button"
              onClick={() => {
                timerActions.select(timer.mode, sec);
                setCustomMin(String(sec / 60));
              }}
              className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold tabular-nums transition-colors ${
                timer.duration === sec ? 'bg-white/20 text-white' : 'bg-white/5 text-white/55 hover:text-white'
              }`}
            >
              {sec / 60}m
            </button>
          ))}
        </div>
      </div>

      {/* Countdown Display */}
      <div className="flex flex-col items-center justify-center gap-2 py-2 rounded-2xl bg-white/[0.05] border border-white/10">
        <div className="text-4xl font-bold tracking-tight tabular-nums text-white leading-none">
          {timer.finished ? 'Done!' : formatTimerClock(remaining)}
        </div>
        <div className="w-4/5 h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full origin-left rounded-full"
            style={{
              transform: `scaleX(${timer.finished ? 1 : progress})`,
              backgroundColor: timer.finished ? '#f59e0b' : palette.accent,
              transition: 'transform 220ms linear',
            }}
          />
        </div>
        <div className="flex items-center gap-2 mt-1">
          {timer.finished ? (
            <>
              {ringing && (
                <button
                  type="button"
                  onClick={() => timerActions.silence()}
                  className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold text-white flex items-center gap-1.5"
                >
                  <BellOff className="w-3.5 h-3.5" /> Silence
                </button>
              )}
              <button
                type="button"
                onClick={() => timerActions.dismiss()}
                className="px-4 py-1.5 rounded-full text-xs font-bold"
                style={{ backgroundColor: palette.accent, color: accentInk }}
              >
                Dismiss & Next
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => (running ? timerActions.pause() : timerActions.start())}
                className="px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-transform hover:scale-105 active:scale-95"
                style={{ backgroundColor: palette.accent, color: accentInk }}
              >
                {running ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                {running ? 'Pause' : 'Start'}
              </button>
              <button
                type="button"
                onClick={() => timerActions.reset()}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white/75 hover:text-white"
                title="Reset"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Custom Minutes + Alarm Selector */}
      <div className="flex items-center justify-between gap-2 text-[10.5px]">
        <form
          onSubmit={e => {
            e.preventDefault();
            timerActions.setCustomMinutes(Number(customMin));
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="number"
            min={1}
            max={180}
            value={customMin}
            onChange={e => setCustomMin(e.target.value)}
            className="w-12 px-2 py-1 rounded-lg bg-white/10 border border-white/15 text-white text-center tabular-nums outline-none"
          />
          <button type="submit" className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/80 font-semibold">
            Set min
          </button>
        </form>

        <div className="flex items-center gap-1.5">
          <select
            value={sound}
            onChange={e => {
              const next = e.target.value as NotchAlarmSound;
              onUpdateSettings?.({ ...settings, notchAlarmSound: next });
              playNotchAlarm(next, volume, true);
            }}
            className="px-2 py-1 rounded-lg bg-white/10 border border-white/15 text-white outline-none"
          >
            {ALARM_SOUNDS.map(s => (
              <option key={s.id} value={s.id} className="bg-[#11131a] text-white">
                {s.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => playNotchAlarm(sound, volume, true)}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/75 hover:text-white"
            title="Preview alarm"
          >
            <Volume2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
