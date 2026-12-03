import React from 'react';
import { AudioTelemetry, StageConfig } from '../types/verse';

interface EdgeBleedFrameProps {
  config: StageConfig;
  telemetry: AudioTelemetry;
  strobeEnergy: number;
}

export const EdgeBleedFrame: React.FC<EdgeBleedFrameProps> = ({
  config,
  telemetry,
  strobeEnergy,
}) => {
  const baseOpacity = config.edgeBleedIntensity;
  const reactiveBoost =
    telemetry.bass * 0.35 + telemetry.beatPulse * 0.25 + strobeEnergy * 0.45;
  const activeOpacity = Math.min(0.95, baseOpacity * 0.52 + reactiveBoost * baseOpacity);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
      style={{ opacity: activeOpacity }}
    >
      {/* Top perimeter strip */}
      <div
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{
          background: `linear-gradient(90deg, ${config.primaryColor}, ${config.secondaryColor}, ${config.primaryColor})`,
          boxShadow: `0 0 28px 6px ${config.primaryColor}66`,
        }}
      />
      {/* Bottom perimeter strip */}
      <div
        className="absolute inset-x-0 bottom-0 h-[3px]"
        style={{
          background: `linear-gradient(90deg, ${config.secondaryColor}, ${config.primaryColor}, ${config.secondaryColor})`,
          boxShadow: `0 0 28px 6px ${config.secondaryColor}66`,
        }}
      />
      {/* Left perimeter strip */}
      <div
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{
          background: `linear-gradient(180deg, ${config.primaryColor}, ${config.secondaryColor})`,
          boxShadow: `0 0 24px 5px ${config.primaryColor}55`,
        }}
      />
      {/* Right perimeter strip */}
      <div
        className="absolute inset-y-0 right-0 w-[3px]"
        style={{
          background: `linear-gradient(180deg, ${config.secondaryColor}, ${config.primaryColor})`,
          boxShadow: `0 0 24px 5px ${config.secondaryColor}55`,
        }}
      />
    </div>
  );
};
