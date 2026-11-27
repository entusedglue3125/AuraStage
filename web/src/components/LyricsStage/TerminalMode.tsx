import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine, TrackState } from '../../types/aurastage';

interface TerminalModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  track: TrackState;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

function formatTimestamp(ms: number): string {
  const totalSecs = Math.floor(ms / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  const milli = Math.floor((ms % 1000) / 10);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${milli.toString().padStart(2, '0')}`;
}

export const TerminalMode: React.FC<TerminalModeProps> = ({
  lines,
  currentTimeMs,
  track,
  palette,
  spectrum,
}) => {
  // Find active line & word
  const activeInfo = useMemo(() => {
    if (!lines || lines.length === 0) return null;
    if (currentTimeMs < lines[0].timestamp_ms - 400) return null;

    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      const line = lines[lIdx];
      const nextLine = lines[lIdx + 1];
      const lineEnd = nextLine ? nextLine.timestamp_ms : line.timestamp_ms + 6000;

      if (currentTimeMs >= line.timestamp_ms && currentTimeMs < lineEnd) {
        let activeWordIdx = 0;
        for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
          const w = line.words[wIdx];
          if (currentTimeMs >= w.start_ms) {
            activeWordIdx = wIdx;
          }
        }
        return { line, activeWordIdx, lineIdx: lIdx };
      }
    }
    return lines.length > 0 ? { line: lines[lines.length - 1], activeWordIdx: lines[lines.length - 1].words.length - 1, lineIdx: lines.length - 1 } : null;
  }, [lines, currentTimeMs]);

  const activeLine = activeInfo?.line;
  const activeWordIdx = activeInfo?.activeWordIdx ?? 0;

  // Build telemetry readout strings
  const currentTs = formatTimestamp(currentTimeMs);
  const totalTs = formatTimestamp(track.duration * 1000);

  // ASCII Spectrum Visualizer
  const asciiBars = [' ', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
  const spectrumGraph = spectrum.bands
    .map(b => asciiBars[Math.min(7, Math.floor(b * 8))])
    .join('');

  return (
    <div className="w-full h-full flex flex-col justify-between p-12 font-mono text-left select-none pointer-events-none">
      {/* Top Telemetry Header */}
      <div className="flex flex-wrap justify-between items-center text-xs tracking-wider opacity-60 border-b border-white/10 pb-4">
        <div>SYS::AURASTAGE_LINUX_v1.1.1 // ENGINE: GPU_ACCELERATED</div>
        <div>TIMESTAMP: [{currentTs} / {totalTs}]</div>
        <div>AUDIO::FFT_BASS: {spectrum.bass.toFixed(3)} | ENERGY: {(spectrum.energy * 100).toFixed(1)}%</div>
        <div className="text-emerald-400 font-bold">SPECTRUM: [{spectrumGraph}]</div>
      </div>

      {/* Main Terminal Output (Center Screen, cleared away from left Turntable widget) */}
      <div className="flex flex-col justify-center my-auto space-y-6 max-w-4xl lg:pl-56">
        <div className="text-sm tracking-widest uppercase opacity-40">
          &gt; EXECUTING STREAM: {track.artist} - {track.title}
        </div>

        {activeLine ? (
          <div className="text-4xl sm:text-6xl md:text-7xl font-bold tracking-tight leading-tight">
            <span className="text-white/40">&gt;&gt; </span>
            {activeLine.words.map((w, idx) => {
              const isCurrent = idx === activeWordIdx;
              const isPast = idx < activeWordIdx;
              return (
                <React.Fragment key={idx}>
                  <span
                    className={`inline-block mr-3 transition-colors duration-75 ${
                      isCurrent
                        ? 'text-white'
                        : isPast
                        ? 'text-white/80'
                        : 'text-white/20'
                    }`}
                    style={isCurrent ? { color: palette.accent } : undefined}
                  >
                    {w.text}
                  </span>
                  {isCurrent && (
                    <span
                      className="inline-block w-[0.42em] h-[0.9em] align-middle mr-3 -ml-1.5 rounded-[2px]"
                      style={{ backgroundColor: '#FF3B30' }}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        ) : (
          <div className="text-3xl text-white/30">
            &gt; AWAITING LYRIC STREAM...
            <span className="inline-block opacity-75 ml-2">█</span>
          </div>
        )}

        {/* Previous and next line readouts */}
        {activeInfo && activeInfo.lineIdx > 0 && (
          <div className="text-lg text-white/30 font-medium">
            &lt; PREV: {lines[activeInfo.lineIdx - 1]?.text}
          </div>
        )}
        {activeInfo && activeInfo.lineIdx + 1 < lines.length && (
          <div className="text-lg text-white/25 font-light">
            &gt; NEXT: {lines[activeInfo.lineIdx + 1]?.text}
          </div>
        )}
      </div>

      {/* Bottom Telemetry Footer */}
      <div className="flex justify-between items-center text-xs tracking-wider opacity-40 border-t border-white/10 pt-4">
        <div>DEVICE: LINUX_NATIVE // MPRIS2_D-BUS // PIPEWIRE_AUDIO</div>
        <div>BITRATE: 320kbps // LATENCY: 2.1ms // 60FPS_LOCKED</div>
      </div>
    </div>
  );
};
