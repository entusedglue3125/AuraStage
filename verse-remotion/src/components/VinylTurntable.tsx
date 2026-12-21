import React from "react";
import { PALETTE } from "../theme";

interface VinylTurntableProps {
  size: number;
  spinDeg: number;
  accent?: string;
}

/**
 * Crisp circular native vector/DOM turntable that blends directly into
 * radial FFT rings (replaces hard dark square raster box).
 */
export const VinylTurntable: React.FC<VinylTurntableProps> = ({
  size,
  spinDeg,
  accent = PALETTE.coral,
}) => {
  const r = size / 2;
  return (
    <div
      style={{
        position: "relative",
        width: size,
        height: size,
        borderRadius: "50%",
        background:
          "radial-gradient(circle at 50% 50%, #191922 0%, #0d0d12 58%, #070709 86%, rgba(11,11,15,0) 100%)",
        boxShadow:
          "0 14px 34px rgba(0,0,0,0.62), inset 0 0 0 1px rgba(255,255,255,0.14)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {/* Spinning vinyl grooves + center label */}
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{
          transform: `rotate(${spinDeg}deg)`,
          transformOrigin: "50% 50%",
        }}
      >
        <defs>
          <radialGradient id="vt-sheen" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.18)" />
            <stop offset="65%" stopColor="rgba(255,255,255,0.03)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
        </defs>
        <circle cx={r} cy={r} r={r * 0.92} fill="url(#vt-sheen)" />
        {/* Concentric groove rings */}
        {[0.84, 0.74, 0.64, 0.54, 0.44].map((frac, idx) => (
          <circle
            key={idx}
            cx={r}
            cy={r}
            r={r * frac}
            fill="none"
            stroke="rgba(255,255,255,0.10)"
            strokeWidth={idx % 2 === 0 ? 1 : 0.75}
          />
        ))}
        {/* Subtle rotating specular highlight wedge */}
        <path
          d={`M ${r} ${r} L ${r * 0.14} ${r * 0.55} A ${r * 0.92} ${r * 0.92} 0 0 1 ${r * 0.58} ${r * 0.12} Z`}
          fill="rgba(255,255,255,0.07)"
        />
        <path
          d={`M ${r} ${r} L ${r * 1.86} ${r * 1.45} A ${r * 0.92} ${r * 0.92} 0 0 1 ${r * 1.42} ${r * 1.88} Z`}
          fill="rgba(255,255,255,0.06)"
        />
        {/* Center record label */}
        <circle cx={r} cy={r} r={r * 0.31} fill="#141418" stroke="rgba(255,255,255,0.2)" strokeWidth={1} />
        <circle cx={r} cy={r} r={r * 0.27} fill={accent} fillOpacity={0.92} />
        {/* Mini waveform bars on label */}
        {[-2, -1, 0, 1, 2].map((off) => {
          const h = size * (0.04 + (2 - Math.abs(off)) * 0.028);
          return (
            <rect
              key={off}
              x={r + off * (size * 0.032) - size * 0.008}
              y={r - h / 2}
              width={size * 0.016}
              height={h}
              rx={size * 0.008}
              fill="#0B0B0F"
            />
          );
        })}
        {/* Spindle hole */}
        <circle cx={r} cy={r} r={size * 0.026} fill="#09090C" />
      </svg>

      {/* Crisp fixed tonearm overlay */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      >
        <circle cx="83" cy="20" r="6" fill="#25252E" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" />
        <circle cx="83" cy="20" r="2.2" fill={PALETTE.ink} />
        <path
          d="M 83 20 L 66 64 L 61 70"
          fill="none"
          stroke="rgba(244,244,246,0.9)"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="57.5" y="67" width="6.5" height="9" rx="1.5" transform="rotate(34 61 71)" fill={accent} />
      </svg>
    </div>
  );
};
