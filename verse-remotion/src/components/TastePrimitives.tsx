import React from "react";
import { Easing, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { evolvePath } from "@remotion/paths";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

export const PAPER_CREAM = "#F7F5EE";
export const PAPER_INK = "#141416";
export const PAPER_SUB = "#52525B";
export const TASTE_ORANGE = "#F25C2A";
export const TASTE_AMBER = "#E09F5A";

/* ============================================================================
 * 1. <KineticHeadline />
 *    Supports animated reveal + editorial hand-drawn underline, circled oval,
 *    or bounding selection box (mirroring Taste Skill 2.6 0:00, 0:28, 0:31).
 * ========================================================================== */
export interface KineticHeadlineProps {
  prefix?: string;
  accentWord: string;
  suffix?: string;
  accentDecoration?: "underline" | "circle" | "highlight" | "box";
  lightMode?: boolean;
  fontSize?: number;
  startFrame?: number;
  decorationStartFrame?: number;
  style?: React.CSSProperties;
}

export const KineticHeadline: React.FC<KineticHeadlineProps> = ({
  prefix = "",
  accentWord,
  suffix = "",
  accentDecoration = "underline",
  lightMode = false,
  fontSize = 72,
  startFrame = 0,
  decorationStartFrame = 14,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: { damping: 18, stiffness: 220, mass: 0.72 },
  });
  const yShift = interpolate(enter, [0, 1], [26, 0]);

  const decoProg = interpolate(
    frame,
    [decorationStartFrame, decorationStartFrame + 18],
    [0, 1],
    {
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }
  );

  const underlineD = "M 4 12 C 90 3, 210 2, 316 10";
  const underlineEvolve = evolvePath(decoProg, underlineD);

  const ovalD = "M 4 32 C 4 -6, 316 -6, 316 32 C 316 70, 4 70, 4 32";
  const ovalEvolve = evolvePath(decoProg, ovalD);

  const fg = lightMode ? PAPER_INK : PALETTE.ink;

  return (
    <div
      style={{
        display: "inline-flex",
        flexWrap: "wrap",
        alignItems: "baseline",
        justifyContent: "center",
        gap: Math.round(fontSize * 0.24),
        fontFamily: FONT_DISPLAY,
        fontSize,
        fontWeight: 600,
        letterSpacing: "-0.035em",
        lineHeight: 1.15,
        color: fg,
        opacity: enter,
        transform: `translate3d(0, ${yShift}px, 0)`,
        ...style,
      }}
    >
      {prefix && <span>{prefix}</span>}

      <span
        style={{
          position: "relative",
          display: "inline-block",
          padding:
            accentDecoration === "highlight"
              ? "2px 14px"
              : accentDecoration === "box"
                ? "4px 12px"
                : accentDecoration === "circle"
                  ? "14px 36px"
                  : "0 4px",
          borderRadius: accentDecoration === "highlight" ? 10 : 4,
          backgroundColor:
            accentDecoration === "highlight"
              ? `rgba(242, 92, 42, ${0.22 * decoProg})`
              : "transparent",
          border:
            accentDecoration === "box"
              ? `2px solid ${TASTE_ORANGE}`
              : undefined,
          color: accentDecoration === "underline" ? TASTE_ORANGE : fg,
        }}
      >
        {accentWord}

        {accentDecoration === "underline" && (
          <svg
            viewBox="0 0 320 16"
            preserveAspectRatio="none"
            style={{
              position: "absolute",
              left: 0,
              bottom: -6,
              width: "100%",
              height: Math.max(10, Math.round(fontSize * 0.14)),
              overflow: "visible",
            }}
          >
            <path
              d={underlineD}
              fill="none"
              stroke={TASTE_ORANGE}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={underlineEvolve.strokeDasharray}
              strokeDashoffset={underlineEvolve.strokeDashoffset}
            />
          </svg>
        )}

        {accentDecoration === "circle" && (
          <svg
            viewBox="0 0 320 64"
            preserveAspectRatio="none"
            style={{
              position: "absolute",
              left: -24,
              top: -14,
              width: "calc(100% + 48px)",
              height: "calc(100% + 28px)",
              overflow: "visible",
              pointerEvents: "none",
            }}
          >
            <path
              d={ovalD}
              fill="none"
              stroke={TASTE_ORANGE}
              strokeWidth="4"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              strokeDasharray={ovalEvolve.strokeDasharray}
              strokeDashoffset={ovalEvolve.strokeDashoffset}
            />
          </svg>
        )}
      </span>

      {suffix && <span>{suffix}</span>}
    </div>
  );
};

/* ============================================================================
 * 2. <VerticalWipe />
 *    Smooth vertical panel reveal wipe bridging high-contrast chapters cleanly.
 * ========================================================================== */
export interface VerticalWipeProps {
  children: React.ReactNode;
  startFrame?: number;
  durationFrames?: number;
  direction?: "up" | "down";
  stepped?: boolean;
}

export const VerticalWipe: React.FC<VerticalWipeProps> = ({
  children,
  startFrame = 0,
  durationFrames = 24,
  direction = "up",
}) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [startFrame, startFrame + durationFrames], [0, 1], {
    easing: Easing.bezier(0.22, 1, 0.36, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const clipVal =
    direction === "up"
      ? `inset(${(1 - p) * 100}% 0 0 0)`
      : `inset(0 0 ${(1 - p) * 100}% 0)`;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        clipPath: clipVal,
      }}
    >
      {children}
    </div>
  );
};

/* ============================================================================
 * 3. <CursorInteraction />
 *    Taste Skill 2.6 pointer with smooth eased trajectories, dwell pauses,
 *    click-press bounce, and coral ripple feedback rings.
 * ========================================================================== */
export interface CursorWaypoint {
  frame: number;
  x: number;
  y: number;
  click?: boolean;
}

export const CursorInteraction: React.FC<{
  waypoints: CursorWaypoint[];
  opacity?: number;
  lightSurface?: boolean;
}> = ({ waypoints, opacity = 1, lightSurface = false }) => {
  const frame = useCurrentFrame();
  if (waypoints.length === 0 || opacity <= 0.01) return null;

  let curX = waypoints[0].x;
  let curY = waypoints[0].y;
  let clickPulse = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    if (frame >= a.frame && frame <= b.frame) {
      const t = interpolate(frame, [a.frame, b.frame], [0, 1], {
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
      curX = a.x + (b.x - a.x) * t;
      curY = a.y + (b.y - a.y) * t;
      break;
    } else if (frame > b.frame) {
      curX = b.x;
      curY = b.y;
    }
  }

  for (const wp of waypoints) {
    if (wp.click && frame >= wp.frame && frame <= wp.frame + 18) {
      clickPulse = Math.max(clickPulse, 1 - (frame - wp.frame) / 18);
    }
  }

  const pressScale = clickPulse > 0.55 ? 0.84 : 1;

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${curX}px, ${curY}px, 0)`,
        opacity,
        pointerEvents: "none",
        zIndex: 90,
      }}
    >
      {clickPulse > 0.02 && (
        <div
          style={{
            position: "absolute",
            left: -20,
            top: -20,
            width: 40,
            height: 40,
            borderRadius: "50%",
            border: `2.5px solid ${TASTE_ORANGE}`,
            transform: `scale(${0.45 + (1 - clickPulse) * 1.45})`,
            opacity: clickPulse,
          }}
        />
      )}
      <svg
        width="32"
        height="36"
        viewBox="0 0 24 28"
        style={{
          transform: `scale(${pressScale})`,
          transformOrigin: "2px 2px",
          filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.55))",
        }}
      >
        <path
          d="M3 2L20 13.5L11.5 15.2L15.2 23.5L11.8 25L8 16.5L3 21.5V2Z"
          fill={lightSurface ? "#141416" : "#FFFFFF"}
          stroke={lightSurface ? "#FFFFFF" : "#0B0B0F"}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

/* ============================================================================
 * 4. <CurvedFilmstrip />
 *    Mirroring download.mp4 0:43-0:46: Continuous curved 3D filmstrip reel
 *    with top/bottom perforation sprockets and warm amber glow.
 * ========================================================================== */
export interface FilmstripFrameItem {
  label: string;
  kind: "video" | "img";
  src: string;
}

export const CurvedFilmstrip: React.FC<{
  items: FilmstripFrameItem[];
  scrollFrames?: number;
  startFrame?: number;
  isVertical?: boolean;
}> = ({ items, startFrame = 0, isVertical = false }) => {
  const frame = useCurrentFrame();
  const rel = Math.max(0, frame - startFrame);

  // Continuous horizontal arc sweep across the strip
  const scrollOffset = rel * 0.042;
  const totalSlots = items.length;
  const cardW = isVertical ? 344 : 396;
  const cardH = isVertical ? 236 : 254;

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: isVertical ? 520 : 400,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        perspective: 1200,
      }}
    >
      {/* Warm ember strip glow behind the curved ribbon (kept outside card layers) */}
      <div
        style={{
          position: "absolute",
          width: "88%",
          height: cardH + 40,
          borderRadius: "50%",
          background:
            "radial-gradient(ellipse at 50% 50%, rgba(242, 92, 42, 0.22) 0%, rgba(224, 159, 90, 0.06) 55%, transparent 80%)",
          pointerEvents: "none",
          zIndex: 0,
        }}
      />

      {items.map((item, idx) => {
        const rawDelta = idx - scrollOffset;
        const wrapped =
          ((((rawDelta + totalSlots / 2) % totalSlots) + totalSlots) % totalSlots) -
          totalSlots / 2;

        // Clean non-intersecting 3D fan with strict zIndex ordering (zero vertical brightness seam)
        const angleDeg = wrapped * (isVertical ? 18 : 14);
        const spacingX = isVertical ? 296 : 412;
        const x = wrapped * spacingX;
        const y = -Math.pow(Math.abs(wrapped), 1.45) * (isVertical ? 10 : 12);
        const scale = Math.max(0.68, 1 - Math.abs(wrapped) * 0.095);
        const rotY = -angleDeg * 0.65;
        const rotZ = wrapped * 1.4;
        const zLayer = Math.round(100 - Math.abs(wrapped) * 20);
        const distFade = interpolate(Math.abs(wrapped), [0, 1.9, 3.0, 3.55], [1, 1, 0.82, 0.15], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });

        return (
          <div
            key={`${item.label}-${idx}`}
            style={{
              position: "absolute",
              width: cardW,
              height: cardH,
              borderRadius: 14,
              backgroundColor: "#121218",
              padding: "12px 10px 10px",
              border: `1px solid ${Math.abs(wrapped) < 0.45 ? "rgba(242,92,42,0.72)" : PALETTE.hairlineStrong}`,
              boxShadow: "0 22px 48px rgba(0,0,0,0.86)",
              transform: `translate3d(${x}px, ${y}px, 0) scale(${scale}) rotateY(${rotY}deg) rotateZ(${rotZ}deg)`,
              zIndex: zLayer,
              opacity: distFade,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            {/* Top Sprocket Perforations */}
            <div style={{ display: "flex", justifyContent: "space-between", padding: "0 6px", marginBottom: 6 }}>
              {Array.from({ length: 10 }).map((_, sp) => (
                <span
                  key={sp}
                  style={{
                    width: 11,
                    height: 4,
                    borderRadius: 1.5,
                    backgroundColor: "rgba(242, 92, 42, 0.42)",
                  }}
                />
              ))}
            </div>

            <div style={{ position: "relative", flex: 1, borderRadius: 8, overflow: "hidden", backgroundColor: "#0B0B0F" }}>
              {item.kind === "video" ? (
                <OffthreadVideo src={staticFile(item.src)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <Img src={staticFile(item.src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              )}
              <div
                style={{
                  position: "absolute",
                  left: 8,
                  bottom: 8,
                  padding: "4px 10px",
                  borderRadius: 6,
                  backgroundColor: "rgba(11, 11, 15, 0.92)",
                  border: `1px solid ${PALETTE.hairlineStrong}`,
                  fontFamily: FONT_MONO,
                  fontSize: 12,
                  fontWeight: 600,
                  color: PALETTE.white,
                }}
              >
                {item.label}
              </div>
            </div>

            {/* Bottom Sprocket Frame Index — visible on every card */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 6px", marginTop: 6 }}>
              <span style={{ fontFamily: FONT_MONO, fontSize: 11, fontWeight: 600, color: TASTE_AMBER }}>
                0{idx + 1} // VERSE
              </span>
              <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: PALETTE.secondary }}>
                60 FPS
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* ============================================================================
 * 5. <PageFlipShowcase />
 *    Mirroring download.mp4 0:50-0:54 ("Five projects made with 2.6"):
 *    Rapid beat-synced 3D hinged page-flip book flipping large legible UI cards.
 * ========================================================================== */
export const PageFlipShowcase: React.FC<{
  items: FilmstripFrameItem[];
  stepFrames?: number;
  startFrame?: number;
  isVertical?: boolean;
}> = ({ items, stepFrames = 36, startFrame = 0, isVertical = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const rel = Math.max(0, frame - startFrame);
  const idx = Math.min(items.length - 1, Math.floor(rel / stepFrames));
  const local = rel % stepFrames;
  const item = items[idx];
  const prevItem = idx > 0 ? items[idx - 1] : null;

  const flipSpring = spring({
    frame: local,
    fps,
    config: { damping: 16, stiffness: 260, mass: 0.68 },
  });

  // Incoming page flips cleanly downward around top hinge (-78deg -> 0deg)
  const inRotX = interpolate(flipSpring, [0, 1], [-76, 0]);
  const inZ = interpolate(flipSpring, [0, 1], [140, 0]);
  const outRotX = prevItem ? interpolate(flipSpring, [0, 0.7], [0, 62], { extrapolateRight: "clamp" }) : 0;
  const outOpacity = prevItem ? 1 - interpolate(flipSpring, [0, 0.6], [0, 1], { extrapolateRight: "clamp" }) : 0;

  const cardW = isVertical ? 960 : 1220;
  const cardH = isVertical ? 600 : 620;

  return (
    <div
      style={{
        position: "relative",
        width: cardW,
        height: cardH,
        perspective: 1200,
        transformStyle: "preserve-3d",
      }}
    >
      {/* Subtle receding outgoing page shadow */}
      {prevItem && outOpacity > 0.02 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: 22,
            overflow: "hidden",
            transformOrigin: "50% 100%",
            transform: `rotateX(${outRotX}deg) translate3d(0, 0, -40px)`,
            opacity: outOpacity * 0.65,
            backgroundColor: PALETTE.surface,
            boxShadow: `0 24px 60px rgba(0,0,0,0.85), inset 0 0 0 1px ${PALETTE.hairline}`,
            padding: 12,
          }}
        >
          <div style={{ width: "100%", height: "100%", borderRadius: 14, overflow: "hidden", backgroundColor: "#0B0B0F" }}>
            {prevItem.kind === "video" ? (
              <OffthreadVideo src={staticFile(prevItem.src)} muted style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            ) : (
              <Img src={staticFile(prevItem.src)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            )}
          </div>
        </div>
      )}

      {/* Active Hinged 3D Hero Card */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: 22,
          overflow: "hidden",
          transformOrigin: "50% 15%",
          transform: `translate3d(0, 0, ${inZ}px) rotateX(${inRotX}deg)`,
          backgroundColor: PALETTE.surface,
          boxShadow: `0 32px 84px rgba(0,0,0,0.85), 0 0 42px rgba(242, 92, 42, 0.20), inset 0 0 0 1.5px ${PALETTE.hairlineStrong}`,
          padding: 12,
        }}
      >
        <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 14, overflow: "hidden", backgroundColor: "#0B0B0F" }}>
          {item.kind === "video" ? (
            <OffthreadVideo key={item.src} src={staticFile(item.src)} muted style={{ width: "100%", height: "100%", objectFit: "contain" }} />
          ) : (
            <Img key={item.src} src={staticFile(item.src)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
          )}

          {/* Large legible badge for mobile & desktop */}
          <div
            style={{
              position: "absolute",
              left: 20,
              top: 20,
              padding: isVertical ? "10px 20px" : "8px 16px",
              borderRadius: 10,
              backgroundColor: TASTE_ORANGE,
              color: "#0B0B0F",
              fontFamily: FONT_MONO,
              fontSize: isVertical ? 22 : 15,
              fontWeight: 700,
              boxShadow: "0 10px 24px rgba(0,0,0,0.55)",
            }}
          >
            0{idx + 1} · {item.label.toUpperCase()}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 6. <LogoReveal />
 *    Mirroring download.mp4 0:55-0:59: Embossed paper mark -> illuminates with
 *    warm orange/amber fill -> locks beside crisp typographic wordmark.
 * ========================================================================== */
export const LogoReveal: React.FC<{
  title?: string;
  subtitle?: string;
  isVertical?: boolean;
}> = ({ title = "Verse", subtitle = "Where music speaks in words", isVertical = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Stage 1: Cream rounded canvas expands cleanly (0..18f)
  const bgScale = spring({ frame, fps, config: { damping: 20, stiffness: 200, mass: 0.78 } });
  // Stage 2: Embossed mark rises cleanly (12..34f), shifts left at f=48 as wordmark glides in
  const markIn = spring({ frame: Math.max(0, frame - 10), fps, config: { damping: 16, stiffness: 220, mass: 0.74 } });
  const colorFillProg = interpolate(frame, [26, 46], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const lockSlide = spring({ frame: Math.max(0, frame - 44), fps, config: { damping: 18, stiffness: 210, mass: 0.76 } });
  const subReveal = interpolate(frame, [58, 84], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const logoSize = isVertical ? 112 : 108;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        transform: `scale(${interpolate(bgScale, [0, 1], [0.92, 1])})`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: interpolate(lockSlide, [0, 1], [0, isVertical ? 24 : 28]),
        }}
      >
        {/* Tactile Embossed Paper Tile transitioning into Warm Amber Accent */}
        <div
          style={{
            position: "relative",
            width: logoSize,
            height: logoSize,
            borderRadius: 28,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: `rgba(242, 92, 42, ${colorFillProg})`,
            boxShadow:
              colorFillProg < 0.5
                ? "6px 8px 18px rgba(20,20,22,0.12), -5px -5px 14px rgba(255,255,255,0.92), inset 0 1px 0 rgba(255,255,255,0.8)"
                : "0 18px 42px rgba(242, 92, 42, 0.34), inset 0 1px 0 rgba(255,255,255,0.35)",
            transform: `scale(${interpolate(markIn, [0, 1], [0.68, 1])})`,
            opacity: markIn,
            flexShrink: 0,
          }}
        >
          <Img
            src={staticFile("assets/icons/verse-logo.svg")}
            style={{
              width: logoSize * 0.62,
              height: logoSize * 0.62,
              filter: colorFillProg < 0.4 ? "brightness(0.15) opacity(0.35)" : "brightness(1)",
            }}
          />
        </div>

        {/* Crisp Dark Wordmark Locking Beside Emblem */}
        <div
          style={{
            overflow: "hidden",
            width: interpolate(lockSlide, [0, 1], [0, isVertical ? 320 : 350]),
            opacity: lockSlide,
          }}
        >
          <span
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: isVertical ? 108 : 114,
              fontWeight: 700,
              letterSpacing: "-0.04em",
              color: PAPER_INK,
              whiteSpace: "nowrap",
              display: "block",
            }}
          >
            {title}
          </span>
        </div>
      </div>

      {/* Calm Tagline */}
      <p
        style={{
          marginTop: 18,
          fontFamily: FONT_DISPLAY,
          fontSize: isVertical ? 36 : 32,
          fontWeight: 500,
          letterSpacing: "-0.015em",
          color: PAPER_SUB,
          clipPath: `inset(0 ${100 * (1 - subReveal)}% 0 0)`,
          textAlign: "center",
        }}
      >
        {subtitle}
      </p>
    </div>
  );
};
