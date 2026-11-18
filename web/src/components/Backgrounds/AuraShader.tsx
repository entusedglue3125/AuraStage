import React, { useEffect, useRef } from 'react';
import { AudioSpectrum, ColorPalette } from '../../types/needle';

interface AuraShaderProps {
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.5, 0.5, 0.5];
  const r = parseInt(clean.substring(0, 2), 16) / 255;
  const g = parseInt(clean.substring(2, 4), 16) / 255;
  const b = parseInt(clean.substring(4, 6), 16) / 255;
  return [r, g, b];
}

const VERTEX_SHADER = `
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = (position + 1.0) * 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

// Exact authentic auraRoom shader extracted from Needle Mac (needlemac.com/in.js)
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
  float fl = 1.0 - smoothstep(0.3, 0.33, s.y);   // 1 on the floor
  vec2 p = vec2(s.x * uAsp / 1.6, mix(s.y, 0.63 - s.y, fl));
  float t = uSkyT * 0.07;
  
  // Base atmosphere from dominant album color
  vec3 col = uCol1 * 0.35;
  
  // Orbital glow 1: accent color pulsing to bass
  vec2 pos1 = vec2(0.18 + 0.1 * sin(t), 0.82);
  float dist1 = length((p - pos1) * vec2(1.0, 1.25));
  float glow1 = 1.0 - smoothstep(0.0, 0.85 + uBass * 0.15, dist1);
  col = mix(col, uCol2, glow1);

  // Orbital glow 2: secondary accent color
  vec2 pos2 = vec2(0.8 + 0.08 * cos(t * 1.3), 0.62);
  float dist2 = length((p - pos2) * vec2(1.0, 1.2));
  float glow2 = (1.0 - smoothstep(0.0, 0.7, dist2)) * 0.92;
  col = mix(col, uCol3, glow2);

  // Orbital glow 3: subtle warm highlight
  vec2 pos3 = vec2(0.5 + 0.14 * sin(t * 0.7 + 1.0), 0.36);
  float dist3 = length((p - pos3) * vec2(0.6, 1.7));
  float glow3 = (1.0 - smoothstep(0.0, 0.5 + uBass * 0.1, dist3)) * 0.9;
  col = mix(col, mix(uCol2, vec3(1.0, 0.85, 0.6), 0.4), glow3);

  // Dark floor mirror reflection
  col *= mix(1.0, 0.42, fl);
  
  // Floor seam drop shadow
  return col * (1.0 - 0.3 * exp(-abs(s.y - 0.315) * 70.0));
}

void main() {
  vec3 finalColor = auraRoom(vUv, uAsp, uSkyT);
  gl_FragColor = vec4(finalColor, 1.0);
}
`;

export const AuraShader: React.FC<AuraShaderProps> = ({ palette, spectrum }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef<number | null>(null);
  const timeRef = useRef<number>(0);
  const bassRef = useRef<number>(0);

  useEffect(() => {
    bassRef.current = spectrum.bass;
  }, [spectrum.bass]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl');
    if (!gl) return;

    const createShader = (type: number, src: string) => {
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
    if (!vert || !frag) return;

    const program = gl.createProgram();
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

    let running = true;
    let lastT = performance.now();

    const render = (now: number) => {
      if (!running) return;
      const dt = (now - lastT) * 0.001;
      lastT = now;
      timeRef.current += dt;

      // Handle resize
      const width = (canvas.width = window.innerWidth);
      const height = (canvas.height = window.innerHeight);
      gl.viewport(0, 0, width, height);

      const asp = width / height;
      gl.uniform1f(uAspLoc, asp);
      gl.uniform1f(uSkyTLoc, timeRef.current);

      const c1 = hexToRgb(palette.dominant);
      const c2 = hexToRgb(palette.accent);
      const c3 = hexToRgb(palette.secondary);

      gl.uniform3f(uCol1Loc, c1[0], c1[1], c1[2]);
      gl.uniform3f(uCol2Loc, c2[0], c2[1], c2[2]);
      gl.uniform3f(uCol3Loc, c3[0], c3[1], c3[2]);
      gl.uniform1f(uBassLoc, bassRef.current);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      animRef.current = requestAnimationFrame(render);
    };

    animRef.current = requestAnimationFrame(render);

    return () => {
      running = false;
      if (animRef.current) cancelAnimationFrame(animRef.current);
      gl.deleteProgram(program);
    };
  }, [palette]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-700"
      style={{ zIndex: 0 }}
    />
  );
};
