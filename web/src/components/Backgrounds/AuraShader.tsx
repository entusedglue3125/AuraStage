import React, { useEffect, useRef } from 'react';
import { AudioSpectrum, ColorPalette } from '../../types/aurastage';

interface AuraShaderProps {
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  active?: boolean;
}

function hexToRgb(hex: string): [number, number, number] {
  if (!hex || typeof hex !== 'string') return [0.55, 0.35, 0.85];
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [r, g, b];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.substring(0, 2), 16) / 255;
    const g = parseInt(clean.substring(2, 4), 16) / 255;
    const b = parseInt(clean.substring(4, 6), 16) / 255;
    return [isNaN(r) ? 0.55 : r, isNaN(g) ? 0.35 : g, isNaN(b) ? 0.85 : b];
  }
  return [0.55, 0.35, 0.85];
}

/**
 * Ensures extracted colors never sink into pitch-black / muddy tones on the desktop wallpaper layer.
 * Lifts luminance and chromaticity while preserving original hue.
 */
function hexToVibrantRgb(
  hex: string,
  fallback: [number, number, number],
  minLuma = 0.28
): [number, number, number] {
  const rgb = hexToRgb(hex);
  const luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  if (luma < minLuma) {
    const deficit = minLuma - luma;
    return [
      Math.min(1.0, rgb[0] * 0.45 + fallback[0] * 0.55 + deficit * 0.4),
      Math.min(1.0, rgb[1] * 0.45 + fallback[1] * 0.55 + deficit * 0.4),
      Math.min(1.0, rgb[2] * 0.45 + fallback[2] * 0.55 + deficit * 0.6),
    ];
  }
  return rgb;
}

const VERTEX_SHADER = `
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = (position + 1.0) * 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

// Authentic vibrant liquid aura mesh shader inspired by AuraStage Mac
const FRAGMENT_SHADER = `
precision highp float;
varying vec2 vUv;
uniform float uAsp;
uniform float uSkyT;
uniform vec3 uCol1; // dominant
uniform vec3 uCol2; // accent
uniform vec3 uCol3; // secondary
uniform float uBass;

vec3 auraRoom(vec2 s, float uAsp, float uSkyT) {
  // Normalize coordinates with aspect ratio
  vec2 p = vec2((s.x - 0.5) * uAsp, s.y - 0.5);
  float t = uSkyT * 0.12;
  
  // Vibrant radiant pedestal: deep twilight tone that NEVER drops to pitch black
  vec3 pedestal = vec3(0.08, 0.05, 0.14);
  vec3 col = mix(max(uCol1, pedestal * 1.8), pedestal, 0.25);
  
  // Orbital glow 1: accent color pulsing softly to smoothed bass
  vec2 pos1 = vec2(0.25 * sin(t * 0.8), 0.18 * cos(t * 0.9) + 0.08);
  float dist1 = length(p - pos1);
  float glow1 = 1.0 - smoothstep(0.0, 0.95 + uBass * 0.25, dist1);
  col = mix(col, uCol2, glow1 * 0.85);

  // Orbital glow 2: secondary accent color drifting in harmonic loop
  vec2 pos2 = vec2(0.32 * cos(t * 0.6 + 1.5), 0.22 * sin(t * 0.7 - 0.5) - 0.05);
  float dist2 = length(p - pos2);
  float glow2 = 1.0 - smoothstep(0.0, 0.9 + uBass * 0.2, dist2);
  col = mix(col, uCol3, glow2 * 0.78);

  // Orbital glow 3: center warm highlight reacting to music energy
  vec2 pos3 = vec2(0.15 * sin(t * 1.1 + 3.0), 0.12 * cos(t * 1.2));
  float dist3 = length(p - pos3);
  float glow3 = 1.0 - smoothstep(0.0, 0.7 + uBass * 0.3, dist3);
  vec3 warmBlend = mix(uCol2, vec3(1.0, 0.9, 0.75), 0.25);
  col = mix(col, warmBlend, glow3 * 0.6);

  // Soft cinematic vignette (preserves edge luminescence without dark crushing)
  float vignette = 1.0 - 0.25 * length(s - 0.5);
  return col * clamp(vignette, 0.75, 1.0);
}

void main() {
  vec3 finalColor = auraRoom(vUv, uAsp, uSkyT);
  gl_FragColor = vec4(finalColor, 0.95);
}
`;

export const AuraShader: React.FC<AuraShaderProps> = ({ palette, spectrum, active = true }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef<number | null>(null);
  const timeRef = useRef<number>(0);
  const paletteRef = useRef<ColorPalette>(palette);
  const spectrumRef = useRef<AudioSpectrum>(spectrum);
  const activeRef = useRef<boolean>(active);
  const wakeRenderRef = useRef<(() => void) | null>(null);

  // Keep refs updated without triggering WebGL context re-initialization
  paletteRef.current = palette;
  spectrumRef.current = spectrum;
  activeRef.current = active;

  useEffect(() => {
    if (active) {
      wakeRenderRef.current?.();
    }
  }, [active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let gl: WebGLRenderingContext | null = null;
    let program: WebGLProgram | null = null;
    let vertShader: WebGLShader | null = null;
    let fragShader: WebGLShader | null = null;
    let quadBuffer: WebGLBuffer | null = null;
    let running = true;
    let renderedIdleFrame = false;

    const initGL = () => {
      gl = canvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: false,
        antialias: false,
        powerPreference: 'high-performance',
      });
      if (!gl) return;

      const createShader = (type: number, src: string) => {
        if (!gl) return null;
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          console.error(gl.getShaderInfoLog(shader));
          gl.deleteShader(shader);
          return null;
        }
        return shader;
      };

      const vert = createShader(gl.VERTEX_SHADER, VERTEX_SHADER);
      const frag = createShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      vertShader = vert;
      fragShader = frag;
      if (!vert || !frag) return;

      program = gl.createProgram();
      if (!program) return;
      gl.attachShader(program, vert);
      gl.attachShader(program, frag);
      gl.linkProgram(program);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error(gl.getProgramInfoLog(program));
        return;
      }

      gl.useProgram(program);

      // Quad geometry
      const buffer = gl.createBuffer();
      quadBuffer = buffer;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );

      const posLoc = gl.getAttribLocation(program, 'position');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      const uAspLoc = gl.getUniformLocation(program, 'uAsp');
      const uSkyTLoc = gl.getUniformLocation(program, 'uSkyT');
      const uCol1Loc = gl.getUniformLocation(program, 'uCol1');
      const uCol2Loc = gl.getUniformLocation(program, 'uCol2');
      const uCol3Loc = gl.getUniformLocation(program, 'uCol3');
      const uBassLoc = gl.getUniformLocation(program, 'uBass');

      let lastT = performance.now();
      let lastDraw = 0;

      // Lerped color state initialized with vibrancy guaranteed
      let curCol1 = hexToVibrantRgb(paletteRef.current.dominant, [0.26, 0.14, 0.38], 0.28);
      let curCol2 = hexToVibrantRgb(paletteRef.current.accent, [1.0, 0.33, 0.0], 0.42);
      let curCol3 = hexToVibrantRgb(paletteRef.current.secondary, [0.0, 0.88, 0.98], 0.35);
      let smoothBass = 0.2;

      const render = (now: number) => {
        if (!running || !gl) return;
        animRef.current = null;
        const hidden = typeof document !== 'undefined' && document.hidden;
        const shouldContinue = activeRef.current && !hidden;

        if (!shouldContinue && renderedIdleFrame) {
          return;
        }
        if (shouldContinue) {
          animRef.current = requestAnimationFrame(render);
        } else {
          renderedIdleFrame = true;
        }
        // Cap ambient fluid shader to ~30fps to cut GPU/CPU usage by 75% on 120-144Hz monitors
        if (shouldContinue && now - lastDraw < 32) return;
        lastDraw = now;
        const dt = Math.min(0.05, (now - lastT) * 0.001);
        lastT = now;
        timeRef.current += dt;

        // Safe dimension retrieval — render at 0.35x resolution for smooth GPU ambient mesh across multi-monitor
        const DPR = 0.35;
        const targetW = Math.max(1, Math.round((window.innerWidth || canvas.clientWidth || 1920) * DPR));
        const targetH = Math.max(1, Math.round((window.innerHeight || canvas.clientHeight || 1080) * DPR));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          gl.viewport(0, 0, targetW, targetH);
        }

        const asp = canvas.width / (canvas.height || 1);
        gl.uniform1f(uAspLoc, asp);
        gl.uniform1f(uSkyTLoc, timeRef.current);

        // Smooth color morphing: lerp towards vibrant color targets
        const targetCol1 = hexToVibrantRgb(paletteRef.current.dominant, [0.26, 0.14, 0.38], 0.28);
        const targetCol2 = hexToVibrantRgb(paletteRef.current.accent, [1.0, 0.33, 0.0], 0.42);
        const targetCol3 = hexToVibrantRgb(paletteRef.current.secondary, [0.0, 0.88, 0.98], 0.35);

        curCol1[0] += (targetCol1[0] - curCol1[0]) * 0.08;
        curCol1[1] += (targetCol1[1] - curCol1[1]) * 0.08;
        curCol1[2] += (targetCol1[2] - curCol1[2]) * 0.08;

        curCol2[0] += (targetCol2[0] - curCol2[0]) * 0.08;
        curCol2[1] += (targetCol2[1] - curCol2[1]) * 0.08;
        curCol2[2] += (targetCol2[2] - curCol2[2]) * 0.08;

        curCol3[0] += (targetCol3[0] - curCol3[0]) * 0.08;
        curCol3[1] += (targetCol3[1] - curCol3[1]) * 0.08;
        curCol3[2] += (targetCol3[2] - curCol3[2]) * 0.08;

        // Smooth bass reactivity with slow low-pass filter (no strobe)
        const targetBass = spectrumRef.current.bass || 0;
        smoothBass += (targetBass - smoothBass) * 0.04;

        gl.uniform3f(uCol1Loc, curCol1[0], curCol1[1], curCol1[2]);
        gl.uniform3f(uCol2Loc, curCol2[0], curCol2[1], curCol2[2]);
        gl.uniform3f(uCol3Loc, curCol3[0], curCol3[1], curCol3[2]);
        gl.uniform1f(uBassLoc, smoothBass);

        gl.drawArrays(gl.TRIANGLES, 0, 6);
      };

      const scheduleWake = () => {
        if (!running || !gl) return;
        renderedIdleFrame = false;
        const hidden = typeof document !== 'undefined' && document.hidden;
        if (activeRef.current && !hidden && animRef.current === null) {
          lastT = performance.now();
          animRef.current = requestAnimationFrame(render);
        }
      };
      wakeRenderRef.current = scheduleWake;

      animRef.current = requestAnimationFrame(render);
    };

    const handleVisibility = () => {
      if (!document.hidden && activeRef.current) {
        wakeRenderRef.current?.();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    // Context loss & restoration handlers for Linux desktop compositor switching
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      if (animRef.current) {
        cancelAnimationFrame(animRef.current);
        animRef.current = null;
      }
    };

    const handleContextRestored = () => {
      initGL();
    };

    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    initGL();

    return () => {
      running = false;
      wakeRenderRef.current = null;
      if (animRef.current) cancelAnimationFrame(animRef.current);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      if (gl) {
        if (quadBuffer) gl.deleteBuffer(quadBuffer);
        if (vertShader) gl.deleteShader(vertShader);
        if (fragShader) gl.deleteShader(fragShader);
        if (program) gl.deleteProgram(program);
      }
    };
  }, []); // Run ONCE on mount — colors are updated via paletteRef without context destruction!

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 0 }}
    />
  );
};
