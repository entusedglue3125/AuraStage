import React, { useEffect, useMemo, useRef } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';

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

export const StarsMode: React.FC<StarsModeProps> = ({
  lines,
  currentTimeMs,
  palette,
  spectrum,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const starsRef = useRef<Star[]>([]);
  const animRef = useRef<number | null>(null);

  // Initialize 3D star particles
  useEffect(() => {
    const stars: Star[] = [];
    const count = 350;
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

  // 60fps Starfield render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let running = true;

    const render = () => {
      if (!running) return;
      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }
      const w = canvas.width;
      const h = canvas.height;

      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const fov = 400;
      const speed = 2.5 + spectrum.bass * 8.0;

      const stars = starsRef.current;
      ctx.fillStyle = '#FFFFFF';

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

          ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.8})`;
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fill();

          // Accent color aura on close stars during beat
          if (spectrum.beat && s.z < 400) {
            ctx.fillStyle = `${palette.accent}55`;
            ctx.beginPath();
            ctx.arc(px, py, radius * 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      animRef.current = requestAnimationFrame(render);
    };

    animRef.current = requestAnimationFrame(render);

    return () => {
      running = false;
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [palette, spectrum]);

  // Find active line & words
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
        return { line, activeWordIdx };
      }
    }
    return lines.length > 0 ? { line: lines[lines.length - 1], activeWordIdx: lines[lines.length - 1].words.length - 1 } : null;
  }, [lines, currentTimeMs]);

  if (!activeInfo) return null;
  const { line, activeWordIdx } = activeInfo;
  const activeWord = line.words[activeWordIdx] || line.words[0];

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center select-none pointer-events-none">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Floating 3D Constellation Words */}
      <div className="relative z-10 flex flex-col items-center text-center px-6">
        <div
          className="font-black tracking-tight leading-none transition-all duration-100 ease-out"
          style={{
            fontSize: 'clamp(4rem, 11vw, 10rem)',
            color: palette.text,
            textShadow: `
              0 0 20px ${palette.accent},
              0 0 50px ${palette.dominant},
              0 0 90px rgba(255,255,255,0.8)
            `,
            transform: `scale(${1.0 + spectrum.bass * 0.1})`,
          }}
        >
          {activeWord.text}
        </div>

        {/* Orbiting celestial constellation line */}
        <div className="mt-8 flex flex-wrap justify-center gap-3 max-w-3xl">
          {line.words.map((w, idx) => {
            const isCurrent = idx === activeWordIdx;
            return (
              <span
                key={idx}
                className="text-2xl font-light tracking-wider transition-all duration-200"
                style={{
                  color: isCurrent ? palette.accent : 'rgba(255,255,255,0.4)',
                  transform: isCurrent ? 'scale(1.15)' : 'none',
                  textShadow: isCurrent ? `0 0 15px ${palette.accent}` : 'none',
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
};
