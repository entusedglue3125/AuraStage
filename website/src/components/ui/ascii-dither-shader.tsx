"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type AsciiRenderMode =
  | "dither"
  | "characters"
  | "dots"
  | "cross"
  | "diamond"
  | "lines"
  | "braille"
  | "rings"
  | "contour"
  | "hexdump"
  | "matrix";

export type AsciiAnimStyle = "pulse" | "wave" | "shimmer" | "ripple" | "flicker";

export interface AsciiDitherShaderProps extends React.HTMLAttributes<HTMLDivElement> {
  renderMode?: AsciiRenderMode;
  cellSize?: number;
  coverage?: number;
  contrast?: number;
  density?: number;
  invert?: boolean;
  tint?: string;
  tintOpacity?: number;
  colors?: [string, string, string, string];
  animStyle?: AsciiAnimStyle;
  animSpeed?: number;
  animIntensity?: number;
  audioBoostRef?: React.MutableRefObject<number>;
  isDark?: boolean;
}

const CHAR_RAMPS: Record<string, string> = {
  standard: " .:-=+*#%@",
  hex: "0123456789ABCDEF",
  braille: " ⠁⠃⠇⠏⠟⠿⡿⣿",
  matrix: "01アイウエオカキクケコ",
};

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function hexToRgb01(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = /^[0-9a-f]{6}$/i.test(h) ? parseInt(h, 16) : 0x3d46e8;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function getRamp(mode: AsciiRenderMode): string {
  if (mode === "braille") return CHAR_RAMPS.braille;
  if (mode === "hexdump") return CHAR_RAMPS.hex;
  if (mode === "matrix") return CHAR_RAMPS.matrix;
  return CHAR_RAMPS.standard;
}

function buildGlyphMaskCanvas(ramp: string, glyphSize = 32): HTMLCanvasElement {
  const off = document.createElement("canvas");
  off.width = ramp.length * glyphSize;
  off.height = glyphSize;
  const octx = off.getContext("2d");
  if (!octx) return off;

  const fontPx = Math.round(glyphSize * 0.8);
  octx.font = `600 ${fontPx}px "JetBrains Mono", monospace`;
  octx.textAlign = "center";
  octx.textBaseline = "middle";
  octx.fillStyle = "#ffffff";

  for (let i = 0; i < ramp.length; i++) {
    const ch = ramp[i];
    if (ch !== " ") {
      octx.fillText(ch, i * glyphSize + glyphSize / 2, glyphSize / 2 + 1);
    }
  }
  return off;
}

const VERT_SRC = `#version 300 es
in vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uCell;
uniform float uContrast;
uniform float uDensity;
uniform float uAnimAmt;
uniform float uInvert;
uniform float uDark;
uniform int uIsDither;
uniform int uWaveStyle;
uniform float uRampLen;
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec3 uBg;
uniform sampler2D uAtlas;

out vec4 outColor;

float bayer4(ivec2 p) {
  int x = p.x & 3;
  int y = p.y & 3;
  int idx = y * 4 + x;
  if (idx == 0) return 0.0 / 16.0;
  if (idx == 1) return 8.0 / 16.0;
  if (idx == 2) return 2.0 / 16.0;
  if (idx == 3) return 10.0 / 16.0;
  if (idx == 4) return 12.0 / 16.0;
  if (idx == 5) return 4.0 / 16.0;
  if (idx == 6) return 14.0 / 16.0;
  if (idx == 7) return 6.0 / 16.0;
  if (idx == 8) return 3.0 / 16.0;
  if (idx == 9) return 11.0 / 16.0;
  if (idx == 10) return 1.0 / 16.0;
  if (idx == 11) return 9.0 / 16.0;
  if (idx == 12) return 15.0 / 16.0;
  if (idx == 13) return 7.0 / 16.0;
  if (idx == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}

vec3 samplePalette(float t) {
  float s = clamp(t, 0.0, 0.999) * 3.0;
  vec3 c = s < 1.0
    ? mix(uC0, uC1, s)
    : (s < 2.0 ? mix(uC1, uC2, s - 1.0) : mix(uC2, uC3, s - 2.0));
  c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);
  if (uDark < 0.5) {
    c *= vec3(0.45, 0.45, 0.55);
  }
  return c;
}

void main() {
  vec2 pix = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 gridSize = max(vec2(4.0), ceil(uRes / uCell));
  vec2 cellIdx = floor(pix / uCell);
  vec2 cellUv = fract(pix / uCell);

  vec2 n = cellIdx / gridSize - 0.5;
  float q1 = sin(n.x * 3.8 + uTime * 0.85 + cos(n.y * 2.9 - uTime * 0.55));
  float q2 = cos(n.y * 4.4 - uTime * 0.65 + sin((n.x + n.y) * 3.1 + uTime * 0.45));
  float silk = 0.5 + 0.5 * sin(q1 * 2.0 + q2 * 2.2 + dot(n, n) * 1.8);
  if (uInvert > 0.5) silk = 1.0 - silk;

  float animMod = 1.0;
  if (uWaveStyle == 0) {
    animMod = 0.76 + 0.42 * uAnimAmt * (0.5 + 0.5 * sin(uTime * 2.4 + (cellIdx.x + cellIdx.y) * 0.07));
  } else if (uWaveStyle == 1) {
    animMod = 0.75 + 0.42 * uAnimAmt * (0.5 + 0.5 * sin(cellIdx.x * 0.35 - uTime * 3.0));
  }

  float energy = clamp(silk * animMod * uDensity, 0.0, 1.0);
  vec3 fg = samplePalette(silk);
  float mask = 0.0;
  float alphaBase = 0.0;

  if (uIsDither == 1) {
    float threshold = bayer4(ivec2(cellIdx)) + 0.03125;
    if (energy > threshold) {
      float halfBox = 0.16 + energy * 0.23;
      vec2 d = abs(cellUv - 0.5);
      mask = step(max(d.x, d.y), halfBox);
      alphaBase = uDark > 0.5 ? 0.52 : 0.30;
    }
  } else {
    float cIdx = floor(energy * uRampLen);
    cIdx = clamp(cIdx, 0.0, uRampLen - 1.0);
    if (cIdx > 0.5) {
      float u = (cIdx + clamp(cellUv.x, 0.02, 0.98)) / uRampLen;
      float v = clamp(cellUv.y, 0.02, 0.98);
      mask = texture(uAtlas, vec2(u, v)).a;
      alphaBase = (uDark > 0.5 ? 0.28 : 0.16) + silk * (uDark > 0.5 ? 0.42 : 0.24);
    }
  }

  vec3 col = mix(uBg, fg, clamp(mask * alphaBase, 0.0, 1.0));
  outColor = vec4(col, 1.0);
}`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  src: string
): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

/**
 * Hardware-accelerated WebGL2 Silk Shader + ASCII / Dither full-page background
 * (single fullscreen quad draw per frame; zero Canvas2D fillText or drawImage loops).
 * Includes clean Canvas2D fallback if WebGL2 is unavailable.
 */
export const AsciiDitherShader: React.FC<AsciiDitherShaderProps> = React.memo(
  ({
    renderMode = "characters",
    cellSize = 18,
    coverage = 100,
    contrast = 158,
    density = 22,
    invert = false,
    colors = ["#0B1026", "#3D46E8", "#B18CFF", "#FFD6E7"],
    animStyle = "pulse",
    animSpeed = 100,
    animIntensity = 60,
    audioBoostRef,
    isDark = true,
    className,
    ...props
  }) => {
    const wrapRef = React.useRef<HTMLDivElement>(null);
    const canvasRef = React.useRef<HTMLCanvasElement>(null);

    const liveProps = React.useRef({
      renderMode,
      cellSize,
      coverage,
      contrast,
      density,
      invert,
      colors,
      animStyle,
      animSpeed,
      animIntensity,
      isDark,
    });
    liveProps.current = {
      renderMode,
      cellSize,
      coverage,
      contrast,
      density,
      invert,
      colors,
      animStyle,
      animSpeed,
      animIntensity,
      isDark,
    };

    React.useEffect(() => {
      const wrap = wrapRef.current;
      const canvas = canvasRef.current;
      if (!wrap || !canvas) return;

      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let visible = true;
      let rafId = 0;
      let tAccum = 0;
      let lastMs = performance.now();
      let lastDrawMs = 0;

      // Try WebGL2 path first (runs in <0.2ms on GPU)
      const gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
      });

      if (gl) {
        const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
        const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
        const prog = vs && fs ? gl.createProgram() : null;
        if (prog && vs && fs) {
          gl.attachShader(prog, vs);
          gl.attachShader(prog, fs);
          gl.linkProgram(prog);
        }

        if (prog && gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          gl.useProgram(prog);

          const buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
            gl.STATIC_DRAW
          );
          const locPos = gl.getAttribLocation(prog, "aPos");
          gl.enableVertexAttribArray(locPos);
          gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

          let uploadedRamp = "";
          const locs = {
            uRes: gl.getUniformLocation(prog, "uRes"),
            uTime: gl.getUniformLocation(prog, "uTime"),
            uCell: gl.getUniformLocation(prog, "uCell"),
            uContrast: gl.getUniformLocation(prog, "uContrast"),
            uDensity: gl.getUniformLocation(prog, "uDensity"),
            uAnimAmt: gl.getUniformLocation(prog, "uAnimAmt"),
            uInvert: gl.getUniformLocation(prog, "uInvert"),
            uDark: gl.getUniformLocation(prog, "uDark"),
            uIsDither: gl.getUniformLocation(prog, "uIsDither"),
            uWaveStyle: gl.getUniformLocation(prog, "uWaveStyle"),
            uRampLen: gl.getUniformLocation(prog, "uRampLen"),
            uC0: gl.getUniformLocation(prog, "uC0"),
            uC1: gl.getUniformLocation(prog, "uC1"),
            uC2: gl.getUniformLocation(prog, "uC2"),
            uC3: gl.getUniformLocation(prog, "uC3"),
            uBg: gl.getUniformLocation(prog, "uBg"),
            uAtlas: gl.getUniformLocation(prog, "uAtlas"),
          };

          const drawGl = (nowMs: number) => {
            rafId = 0;
            if (visible && !reduceMotion) {
              rafId = requestAnimationFrame(drawGl);
            }
            if (document.hidden) return;
            if (lastDrawMs && nowMs - lastDrawMs < 24) return; // ~40fps GPU cap saves battery with smooth motion

            const dt = Math.min(0.08, (nowMs - lastMs) / 1000);
            lastMs = nowMs;
            lastDrawMs = nowMs;

            const p = liveProps.current;
            const boost = audioBoostRef?.current ?? 0;
            const speedMul = (p.animSpeed / 100) * (1 + boost * 1.1);
            if (!reduceMotion) tAccum += dt * speedMul;

            const w = wrap.clientWidth;
            const h = wrap.clientHeight;
            if (w <= 0 || h <= 0) return;

            if (canvas.width !== w || canvas.height !== h) {
              canvas.width = w;
              canvas.height = h;
            }
            gl.viewport(0, 0, w, h);

            const ramp = getRamp(p.renderMode);
            if (uploadedRamp !== ramp) {
              uploadedRamp = ramp;
              const mask = buildGlyphMaskCanvas(ramp, 32);
              gl.activeTexture(gl.TEXTURE0);
              gl.bindTexture(gl.TEXTURE_2D, tex);
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
              gl.uniform1i(locs.uAtlas, 0);
            }

            const stops = p.colors.map(hexToRgb01);
            const cell = Math.max(12, Math.round(p.cellSize));
            const densityBoost = 0.45 + (p.density / 100) * 1.05;
            const animAmt = (p.animIntensity / 100) * (1 + boost * 0.85);
            const bgRgb = p.isDark ? [0.031, 0.035, 0.055] : [0.957, 0.961, 0.969];

            gl.uniform2f(locs.uRes, w, h);
            gl.uniform1f(locs.uTime, tAccum * 0.72);
            gl.uniform1f(locs.uCell, cell);
            gl.uniform1f(locs.uContrast, p.contrast / 100);
            gl.uniform1f(locs.uDensity, densityBoost);
            gl.uniform1f(locs.uAnimAmt, animAmt);
            gl.uniform1f(locs.uInvert, p.invert ? 1 : 0);
            gl.uniform1f(locs.uDark, p.isDark ? 1 : 0);
            gl.uniform1i(locs.uIsDither, p.renderMode === "dither" ? 1 : 0);
            gl.uniform1i(locs.uWaveStyle, p.animStyle === "wave" ? 1 : 0);
            gl.uniform1f(locs.uRampLen, ramp.length);
            gl.uniform3fv(locs.uC0, stops[0]);
            gl.uniform3fv(locs.uC1, stops[1]);
            gl.uniform3fv(locs.uC2, stops[2]);
            gl.uniform3fv(locs.uC3, stops[3]);
            gl.uniform3f(locs.uBg, bgRgb[0], bgRgb[1], bgRgb[2]);

            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          };

          const io = new IntersectionObserver(([entry]) => {
            visible = entry?.isIntersecting ?? true;
            if (visible && !rafId) {
              lastMs = performance.now();
              rafId = requestAnimationFrame(drawGl);
            } else if (!visible && rafId) {
              cancelAnimationFrame(rafId);
              rafId = 0;
            }
          });
          io.observe(wrap);

          const ro = new ResizeObserver(() => {
            lastDrawMs = 0;
            if (!rafId) rafId = requestAnimationFrame(drawGl);
          });
          ro.observe(wrap);

          rafId = requestAnimationFrame(drawGl);

          return () => {
            if (rafId) cancelAnimationFrame(rafId);
            io.disconnect();
            ro.disconnect();
            gl.deleteTexture(tex);
            gl.deleteBuffer(buf);
            if (vs) gl.deleteShader(vs);
            if (fs) gl.deleteShader(fs);
            gl.deleteProgram(prog);
          };
        }
      }

      // Lightweight Canvas2D fallback (only when WebGL2 is unavailable)
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return;

      const draw2D = (nowMs: number) => {
        rafId = 0;
        if (visible && !reduceMotion) rafId = requestAnimationFrame(draw2D);
        if (document.hidden || (lastDrawMs && nowMs - lastDrawMs < 66)) return;

        const dt = Math.min(0.08, (nowMs - lastMs) / 1000);
        lastMs = nowMs;
        lastDrawMs = nowMs;

        const p = liveProps.current;
        const boost = audioBoostRef?.current ?? 0;
        if (!reduceMotion) tAccum += dt * (p.animSpeed / 100) * (1 + boost * 1.1);

        const w = wrap.clientWidth;
        const h = wrap.clientHeight;
        if (w <= 0 || h <= 0) return;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }

        const cell = Math.max(22, Math.round(p.cellSize));
        const cols = Math.max(4, Math.ceil(w / cell));
        const rows = Math.max(4, Math.ceil(h / cell));
        ctx.fillStyle = p.isDark ? "#08090e" : "#f4f5f7";
        ctx.fillRect(0, 0, w, h);

        const time = tAccum * 0.72;
        const animAmt = (p.animIntensity / 100) * (1 + boost * 0.85);
        const densityBoost = 0.45 + (p.density / 100) * 1.05;
        ctx.fillStyle = p.isDark ? "rgba(110,120,255,0.34)" : "rgba(61,70,232,0.2)";

        for (let y = 0; y < rows; y++) {
          const ny = y / rows - 0.5;
          const bayerRow = BAYER_4X4[y & 3];
          for (let x = 0; x < cols; x++) {
            const nx = x / cols - 0.5;
            const q1 = Math.sin(nx * 3.8 + time * 0.85 + Math.cos(ny * 2.9 - time * 0.55));
            const q2 = Math.cos(ny * 4.4 - time * 0.65 + Math.sin((nx + ny) * 3.1 + time * 0.45));
            const silk = 0.5 + 0.5 * Math.sin(q1 * 2.0 + q2 * 2.2 + (nx * nx + ny * ny) * 1.8);
            const energy = Math.min(1, silk * (0.76 + 0.42 * animAmt) * densityBoost);
            if (energy > (bayerRow[x & 3] + 0.5) / 16) {
              const s = Math.max(3, (cell * 0.42) | 0);
              ctx.fillRect(x * cell, y * cell, s, s);
            }
          }
        }
      };

      rafId = requestAnimationFrame(draw2D);
      return () => {
        if (rafId) cancelAnimationFrame(rafId);
      };
    }, [audioBoostRef]);

    return (
      <div
        ref={wrapRef}
        className={cn("relative h-full w-full overflow-hidden", className)}
        {...props}
      >
        <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />
      </div>
    );
  }
);

export default AsciiDitherShader;
