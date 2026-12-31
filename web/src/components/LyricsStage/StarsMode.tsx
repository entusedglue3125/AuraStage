import React, { useEffect, useMemo, useRef } from 'react';
import type { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { VISUAL_LEAD_IN_MS } from '../../services/lyricMatch';
import { isLightCanvas } from '../../services/typography';

interface StarsModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

interface Star {
  x: number;
  y: number;
  z: number;
  size: number;
}

export const StarsMode: React.FC<StarsModeProps> = React.memo(({
  lines,
  currentTimeMs,
  palette,
  spectrum,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const starsRef = useRef<Star[]>([]);
  const paletteRef = useRef<ColorPalette>(palette);
  const spectrumRef = useRef<AudioSpectrum>(spectrum);

  useEffect(() => {
    paletteRef.current = palette;
  }, [palette]);

  useEffect(() => {
    spectrumRef.current = spectrum;
  }, [spectrum]);

  // Initialize 3D star particles
  useEffect(() => {
    const stars: Star[] = [];
    const count = 170;
    for (let i = 0; i < count; i++) {
      stars.push({
        x: (Math.random() - 0.5) * 2000,
        y: (Math.random() - 0.5) * 2000,
        z: Math.random() * 1500 + 10,
        size: Math.random() * 1.8 + 0.6,
      });
    }
    starsRef.current = stars;
  }, []);

  const isAnimating = spectrum.energy > 0.001 || spectrum.beat;

  // VSync rAF Starfield render loop with delta-time integration; halts cleanly when hidden or idle
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId: number | null = null;
    let lastTs = performance.now();

    const drawFrame = (dtSec: number) => {
      if (typeof document !== 'undefined' && document.hidden) return;

      const curSpectrum = spectrumRef.current;
      const curPalette = paletteRef.current;
      const isIdle = curSpectrum.energy <= 0.001 && !curSpectrum.beat;

      const targetW = Math.max(1, Math.floor(window.innerWidth * 0.5));
      const targetH = Math.max(1, Math.floor(window.innerHeight * 0.5));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const w = canvas.width;
      const h = canvas.height;

      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const fov = 260;
      const stepFactor = dtSec * 25;
      const speed = isIdle ? 0 : (2.5 + curSpectrum.bass * 8.0) * stepFactor;

      const stars = starsRef.current;

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        s.z -= speed;
        if (s.z <= 0) {
          s.z = 1500;
          s.x = (Math.random() - 0.5) * 2000;
          s.y = (Math.random() - 0.5) * 2000;
        }

        const k = fov / s.z;
        const px = s.x * k + cx;
        const py = s.y * k + cy;

        if (px >= 0 && px <= w && py >= 0 && py <= h) {
          const alpha = Math.min(1, (1500 - s.z) / 1000);
          const radius = Math.max(0.8, s.size * k);

          ctx.globalAlpha = alpha * 0.8;
          ctx.fillStyle = isLightCanvas(curPalette) ? '#4B5563' : '#FFFFFF';
          if (radius < 1.8) {
            ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
          } else {
            ctx.beginPath();
            ctx.arc(px, py, radius, 0, Math.PI * 2);
            ctx.fill();
          }

          // Accent color aura on close stars during beat
          if (curSpectrum.beat && s.z < 400) {
            ctx.globalAlpha = 0.33;
            ctx.fillStyle = curPalette.accent;
            ctx.beginPath();
            ctx.arc(px, py, radius * 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    drawFrame(0);
    if (!isAnimating) {
      return;
    }

    const STAR_FRAME_INTERVAL_MS = 32; // ~30 fps starfield pacing for smooth low-CPU rendering
    const step = (now: number) => {
      if (typeof document !== 'undefined' && document.hidden) {
        rafId = null;
        return;
      }
      const elapsedMs = now - lastTs;
      if (elapsedMs >= STAR_FRAME_INTERVAL_MS) {
        const dtSec = Math.min(0.08, Math.max(0.001, elapsedMs / 1000));
        lastTs = now;
        drawFrame(dtSec);
      }
      rafId = window.requestAnimationFrame(step);
    };

    const onVisibility = () => {
      if (!document.hidden && rafId === null) {
        lastTs = performance.now();
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
  }, [isAnimating]);

  // Find active line & words with subtle visual lead-in
  const visualTimeMs = Math.max(0, currentTimeMs) + VISUAL_LEAD_IN_MS;
  const activeInfo = useMemo(() => {
    if (!lines || lines.length === 0) return null;
    if (visualTimeMs < lines[0].timestamp_ms - 400) return null;

    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      const line = lines[lIdx];
      const nextLine = lines[lIdx + 1];
      const lineEnd = nextLine ? nextLine.timestamp_ms : line.timestamp_ms + 6000;

      if (visualTimeMs >= line.timestamp_ms && visualTimeMs < lineEnd) {
        let activeWordIdx = 0;
        for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
          const w = line.words[wIdx];
          if (visualTimeMs >= w.start_ms) {
            activeWordIdx = wIdx;
          }
        }
        return { line, activeWordIdx };
      }
    }
    return lines.length > 0 ? { line: lines[lines.length - 1], activeWordIdx: lines[lines.length - 1].words.length - 1 } : null;
  }, [lines, visualTimeMs]);

  if (!activeInfo) return null;
  const lightBg = isLightCanvas(palette);
  const { line, activeWordIdx } = activeInfo;
  const activeWord = line.words[activeWordIdx] || line.words[0];

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center select-none pointer-events-none">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Floating 3D Constellation Words */}
      <div className="relative z-10 flex flex-col items-center text-center px-6">
        <div
          className="font-black tracking-tight leading-none"
          style={{
            fontSize: 'clamp(4rem, 11vw, 10rem)',
            color: palette.text,
            textShadow: lightBg ? `0 0 10px ${palette.accent}44` : `0 0 14px ${palette.accent}aa`,
            transform: `scale(${(1.0 + Math.round(spectrum.bass * 8) * 0.01).toFixed(2)}) translateZ(0)`,
            willChange: 'transform',
          }}
        >
          {activeWord.text}
        </div>

        {/* Orbiting celestial constellation line */}
        <div className="mt-8 flex flex-wrap justify-center gap-3 max-w-3xl">
          {line.words.map((w, idx) => {
            const isCurrent = idx === activeWordIdx;
            const isPast = idx < activeWordIdx;
            return (
              <span
                key={idx}
                className="text-2xl font-light tracking-wider"
                style={{
                  color: isCurrent
                    ? palette.accent
                    : isPast
                    ? lightBg ? 'rgba(17,17,17,0.68)' : 'rgba(255,255,255,0.62)'
                    : lightBg ? 'rgba(17,17,17,0.45)' : 'rgba(255,255,255,0.4)',
                  transform: `scale(${isCurrent ? 1.14 : 1}) translateZ(0)`,
                  textShadow: isCurrent ? (lightBg ? `0 0 10px ${palette.accent}44` : `0 0 12px ${palette.accent}`) : 'none',
                  transition: 'transform 90ms ease-out, color 70ms linear',
                  willChange: isCurrent ? 'transform' : 'auto',
                }}
              >
                {w.text}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
});
