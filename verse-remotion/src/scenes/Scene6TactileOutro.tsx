import React from "react";
import { OffthreadVideo, staticFile, useVideoConfig } from "remotion";
import { VerticalWipe } from "../components/TastePrimitives";

/**
 * Act 6 (0:29-0:33 | 0..240f): Composites the HyperFrames 60fps SVG Blueprint
 * -> Macro Letterform Sweep ("VERSE") -> Embossed Warm Cream Tactile Lockup & CTA.
 */
export const Scene6TactileOutro: React.FC<{ headline?: string; tagline?: string }> = () => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const hfOutroSrc = isVertical ? "assets/hf/hf-outro-9x16.mp4" : "assets/hf/hf-outro-16x9.mp4";

  return (
    <VerticalWipe startFrame={0} durationFrames={16} direction="up">
      <div style={{ position: "absolute", inset: 0, backgroundColor: "#0B0B0F", overflow: "hidden" }}>
        <OffthreadVideo
          src={staticFile(hfOutroSrc)}
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </div>
    </VerticalWipe>
  );
};
