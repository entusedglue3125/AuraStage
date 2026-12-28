import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, THEMES, getScene } from '@contracts/design-tokens';
import sfxCues from '@contracts/sfx-cues.json';
import {
  Camera25D,
  DynamicThemeBackdrop,
  ElasticHeadline,
  GlowingCursor,
  TactileKeycap,
  WhitePunchFrame,
  type CursorKey,
} from '@contracts/motion-primitives';

const SC = getScene('scene4_standby_studio');
const DUR = SC.duration_frames;
const F_TAP_B = Math.max(20, sfxCues.s4_tap_b.frame - SC.start_frame);
const F_DECK = F_TAP_B + 28;
const F_NEEDLE = Math.max(F_DECK + 30, sfxCues.s4_needle_drop.frame - SC.start_frame);
const F_STUDIO = Math.max(F_NEEDLE + 68, sfxCues.s4_studio_cut.frame - SC.start_frame);
const F_SW1 = Math.max(F_STUDIO + 12, sfxCues.s4_swatch_1.frame - SC.start_frame);
const F_SW2 = sfxCues.s4_swatch_2.frame - SC.start_frame;
const F_SW3 = sfxCues.s4_swatch_3.frame - SC.start_frame;
const F_SW4 = sfxCues.s4_swatch_4.frame - SC.start_frame;
const F_SW5 = sfxCues.s4_swatch_5.frame - SC.start_frame;
const F_FONT = sfxCues.s4_font_tick.frame - SC.start_frame;
const F_SYNC = sfxCues.s4_sync_tick.frame - SC.start_frame;

const SWATCHES = [
  { name: 'Lime', hex: COLORS.lime, theme: THEMES.studioLime },
  { name: 'Ice', hex: COLORS.ice, theme: THEMES.studioIce },
  { name: 'Violet', hex: COLORS.violet, theme: THEMES.studioViolet },
  { name: 'Coral', hex: COLORS.coral, theme: THEMES.studioCoral },
];

export const Scene4StandByStudio: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const bPressD = frame - (F_TAP_B + 10);
  const bPressed = bPressD >= 0 && bPressD <= 14 ? interpolate(bPressD, [0, 4, 14], [0, 1, 0], CLAMP) : 0;
  const bPop = spring({ frame: Math.max(0, frame - F_TAP_B), fps, config: SPRINGS.punch });

  const deckT = interpolate(frame, [F_DECK - 8, F_DECK + 10], [0, 1], { ...CLAMP, easing: EASING.easeOut });
  const armT = interpolate(frame, [F_NEEDLE - 14, F_NEEDLE + 10], [0, 1], { ...CLAMP, easing: EASING.easeOut });
  const armAngle = interpolate(armT, [0, 1], [-22, 13]);
  const discSpin = Math.max(0, frame - F_DECK) * 1.15 + Math.max(0, frame - F_NEEDLE) * 2.8;
  const needleOn = frame >= F_NEEDLE + 6;
  const playSec = 92 + Math.floor(Math.max(0, frame - F_NEEDLE) / 60);
  const tc = `01:${String(playSec % 60).padStart(2, '0')} / 03:30`;

  const studioT = interpolate(frame, [F_STUDIO - 12, F_STUDIO + 6], [0, 1], { ...CLAMP, easing: EASING.whip });
  const studioBlur = frame >= F_STUDIO - 8 && frame <= F_STUDIO + 10 ? interpolate(Math.abs(frame - F_STUDIO), [0, 10], [10, 0], CLAMP) : 0;

  // Live swatch cycling: Lime -> Ice Blue -> Violet -> Coral -> back to Lime!
  const swatchIdx =
    frame < F_SW2
      ? 0
      : frame < F_SW3
        ? 1
        : frame < F_SW4
          ? 2
          : frame < F_SW5
            ? 3
            : 0;
  const activeSwatch = SWATCHES[swatchIdx];
  const backdropTheme = studioT > 0.35 ? activeSwatch.theme : THEMES.warmCharcoal;

  const activeFont = frame < F_FONT ? 'Outfit' : frame < F_SYNC ? 'Playfair' : 'Mono';
  const lyricFontFamily =
    activeFont === 'Outfit' ? FONTS.display : activeFont === 'Playfair' ? FONTS.serif : FONTS.mono;
  const syncVal = interpolate(frame, [F_SYNC - 8, F_SYNC + 16], [0.0, 0.15], { ...CLAMP, easing: EASING.easeOut });

  const studioCursor: CursorKey[] = [
    { frame: F_STUDIO, x: 410, y: 790 },
    { frame: F_SW1, x: 446, y: 804, click: true },
    { frame: F_SW2, x: 490, y: 804, click: true },
    { frame: F_SW3, x: 534, y: 804, click: true },
    { frame: F_SW4, x: 578, y: 804, click: true },
    { frame: F_SW5, x: 446, y: 804, click: true },
    { frame: F_FONT, x: 830, y: 804, click: true },
    { frame: F_SYNC, x: 1245, y: 804, click: true },
    { frame: DUR - 4, x: 1290, y: 804 },
  ];

  return (
    <DynamicThemeBackdrop theme={backdropTheme} boostA={studioT > 0.35 ? 0.08 : 0.04}>
      {/* Brief White Punch Frame #2 */}
      <WhitePunchFrame
        text="TAP B"
        sub="STANDBY DECK"
        startFrame={0}
        durationFrames={18}
        accent={COLORS.amber}
        fontSize={164}
      />

      {/* Glowing B keycap slam */}
      {frame >= 16 && frame < F_DECK + 6 && (
        <AbsoluteFill style={{ opacity: interpolate(frame, [F_DECK - 4, F_DECK + 6], [1, 0], CLAMP), zIndex: 30 }}>
          <Camera25D rotateX={20} rotateY={-16} scale={interpolate(bPop, [0, 1], [1.34, 1.0])}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 36 }}>
              <TactileKeycap label="B" size={220} pressed={bPressed} active accent={COLORS.amber} />
              <div style={{ fontFamily: FONTS.mono, fontSize: 22, fontWeight: 700, letterSpacing: '0.24em', color: '#FDE68A' }}>
                INSTANT STANDBY MODE
              </div>
            </div>
          </Camera25D>
        </AbsoluteFill>
      )}

      {/* StandBy Deck — Warm Charcoal + Warm Vinyl Amber / Electric Lime */}
      {frame >= F_DECK - 8 && studioT < 0.99 && (
        <AbsoluteFill style={{ opacity: deckT * (1 - studioT), zIndex: 20 }}>
          <Camera25D
            rotateX={interpolate(studioT, [0, 1], [8, 22])}
            rotateY={interpolate(studioT, [0, 1], [-5, 18])}
            scale={interpolate(deckT, [0, 1], [0.89, 1.0]) * interpolate(studioT, [0, 1], [1, 0.85])}
            drift={0.035}
            driftFrames={Math.max(1, F_STUDIO - F_DECK)}
            blurPx={studioBlur}
          >
            <div style={{ position: 'absolute', top: 68, left: 112, right: 112, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontFamily: FONTS.mono, fontSize: 15, letterSpacing: '0.18em', color: '#FDE68A', opacity: 0.78 }}>SAT, DEC 26</div>
                <div style={{ fontFamily: FONTS.display, fontSize: 64, fontWeight: 900, color: COLORS.white, lineHeight: 0.96, letterSpacing: '-0.03em' }}>
                  03:42
                </div>
                <div style={{ fontFamily: FONTS.mono, fontSize: 16, fontWeight: 700, color: needleOn ? COLORS.lime : COLORS.amber, marginTop: 6 }}>
                  {needleOn ? `LOCKED · ${tc}` : '33⅓ RPM · READY'}
                </div>
              </div>
              <div style={{ padding: '10px 22px', borderRadius: 999, backgroundColor: '#1F1B18', border: `1px solid rgba(245,158,11,0.38)`, fontFamily: FONTS.mono, fontSize: 15, fontWeight: 700, color: '#FDE68A' }}>
                STANDBY DECK
              </div>
            </div>

            <div
              style={{
                position: 'relative',
                marginTop: 72,
                width: 1080,
                height: 660,
                borderRadius: 34,
                background: 'linear-gradient(145deg, #241F1B 0%, #141212 60%, #0E0C0C 100%)',
                border: '1.5px solid rgba(245,158,11,0.28)',
                boxShadow: '0 44px 120px rgba(0,0,0,0.88), 0 0 80px rgba(245,158,11,0.16)',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: 90,
                  top: 46,
                  width: 568,
                  height: 568,
                  borderRadius: '50%',
                  backgroundColor: '#0A0909',
                  boxShadow: 'inset 0 12px 32px rgba(0,0,0,0.9), 0 0 0 2px rgba(245,158,11,0.14)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <div
                  style={{
                    width: 544,
                    height: 544,
                    borderRadius: '50%',
                    background: 'repeating-radial-gradient(circle at center, #0E0C0C 0px, #0E0C0C 3.5px, #24201C 4.5px, #121010 6.5px)',
                    transform: `rotate(${discSpin}deg)`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                  }}
                >
                  <div style={{ width: 204, height: 204, borderRadius: '50%', overflow: 'hidden', border: `4px solid ${needleOn ? COLORS.lime : COLORS.amber}` }}>
                    <Img src={staticFile('assets/starlight-odyssey-cover.png')} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </div>
                  <div style={{ position: 'absolute', width: 22, height: 22, borderRadius: '50%', background: 'radial-gradient(circle at 35% 35%, #FFFFFF, #71717A)' }} />
                </div>
                <div
                  style={{
                    position: 'absolute',
                    inset: 12,
                    borderRadius: '50%',
                    background: 'conic-gradient(from 28deg, transparent 0deg, rgba(245,158,11,0.18) 24deg, transparent 58deg, transparent 186deg, rgba(198,255,0,0.12) 210deg, transparent 242deg)',
                    pointerEvents: 'none',
                  }}
                />
              </div>

              <div style={{ position: 'absolute', left: 790, top: 132, zIndex: 20 }}>
                <div style={{ position: 'absolute', left: -56, top: -56, width: 112, height: 112, borderRadius: '50%', background: 'radial-gradient(circle at 35% 30%, #443B34, #181514 70%)', boxShadow: '0 14px 32px rgba(0,0,0,0.8)' }} />
                <div style={{ position: 'absolute', left: 0, top: 0, transform: `rotate(${armAngle}deg)`, transformOrigin: '0px 0px' }}>
                  <svg width={380} height={500} viewBox="-220 -110 380 500" fill="none" style={{ overflow: 'visible', position: 'absolute', left: -220, top: -110 }}>
                    <rect x={-24} y={-82} width={48} height={42} rx={9} fill="#E7E5E4" />
                    <path d="M 0 -40 L 0 88 C 0 162, -64 192, -112 258" stroke="#F5F5F4" strokeWidth={12} strokeLinecap="round" />
                    <circle cx={0} cy={0} r={22} fill="#292524" stroke="#A8A29E" strokeWidth={3} />
                    <g transform="translate(-112, 258) rotate(36)">
                      <rect x={-15} y={-8} width={30} height={62} rx={6} fill="#1C1917" stroke="#A8A29E" strokeWidth={2} />
                      <rect x={-10} y={14} width={20} height={32} rx={4} fill={needleOn ? COLORS.lime : COLORS.amber} />
                    </g>
                  </svg>
                </div>
              </div>

              <div style={{ position: 'absolute', right: 64, bottom: 56, padding: '12px 24px', borderRadius: 999, backgroundColor: needleOn ? COLORS.lime : COLORS.amber, color: COLORS.inkDark, fontFamily: FONTS.mono, fontSize: 15, fontWeight: 800 }}>
                {needleOn ? 'NEEDLE LOCKED' : 'CUEING'}
              </div>
            </div>
          </Camera25D>
        </AbsoluteFill>
      )}

      {/* Verse Studio — EVERY swatch click visibly tints the entire scene glow! */}
      {studioT > 0.01 && (
        <AbsoluteFill style={{ opacity: studioT, zIndex: 35 }}>
          <div style={{ position: 'absolute', top: 72, left: 0, right: 0, textAlign: 'center' }}>
            <ElasticHeadline
              text="Verse Studio"
              startFrame={F_STUDIO}
              stagger={2}
              fontSize={74}
              highlightWords={['studio']}
              highlightColor={activeSwatch.hex}
            />
          </div>

          <Camera25D
            rotateX={interpolate(studioT, [0, 1], [14, 4])}
            rotateY={interpolate(studioT, [0, 1], [-12, -2])}
            scale={interpolate(studioT, [0, 1], [0.9, 1.0])}
            y={38}
            blurPx={studioBlur}
          >
            <div
              style={{
                width: 1380,
                height: 624,
                borderRadius: 28,
                backgroundColor: 'rgba(15,15,20,0.88)',
                border: `1.5px solid ${activeSwatch.hex}88`,
                boxShadow: `0 44px 120px rgba(0,0,0,0.88), 0 0 110px ${activeSwatch.hex}44`,
                padding: '38px 54px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <Img src={staticFile('assets/starlight-odyssey-cover.png')} style={{ width: 52, height: 52, borderRadius: 12, objectFit: 'cover' }} />
                  <div>
                    <div style={{ fontFamily: FONTS.display, fontSize: 22, fontWeight: 700, color: COLORS.white }}>Starlight Odyssey</div>
                    <div style={{ fontFamily: FONTS.mono, fontSize: 13, color: COLORS.muted }}>LIVE DEMO · {activeSwatch.name.toUpperCase()} TINT</div>
                  </div>
                </div>
                <div style={{ fontFamily: FONTS.mono, fontSize: 16, fontWeight: 700, color: activeSwatch.hex }}>
                  {activeFont.toUpperCase()} · {syncVal >= 0 ? `+${syncVal.toFixed(2)}s` : `${syncVal.toFixed(2)}s`}
                </div>
              </div>

              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
                <div style={{ fontFamily: FONTS.sans, fontSize: 28, color: '#64748B' }}>floating through the velvet night</div>
                <div
                  style={{
                    fontFamily: lyricFontFamily,
                    fontStyle: activeFont === 'Playfair' ? 'italic' : 'normal',
                    fontSize: activeFont === 'Mono' ? 54 : 68,
                    fontWeight: activeFont === 'Playfair' ? 600 : 800,
                    color: activeSwatch.hex,
                    letterSpacing: activeFont === 'Mono' ? '-0.02em' : '-0.03em',
                    textShadow: `0 0 48px ${activeSwatch.hex}77`,
                  }}
                >
                  Harmonies across the stars
                </div>
                <div style={{ fontFamily: FONTS.sans, fontSize: 28, color: '#64748B' }}>distant echoes from afar</div>
              </div>

              {/* Controls: 4 live swatches + Font selector + ±2.00s Sync slider */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 24px', borderRadius: 18, backgroundColor: '#191922', border: `1px solid ${frame < F_FONT ? activeSwatch.hex : COLORS.hairline}` }}>
                  <span style={{ fontFamily: FONTS.mono, fontSize: 14, color: COLORS.muted, marginRight: 4 }}>SHADE</span>
                  {SWATCHES.map((sw, idx) => (
                    <div
                      key={sw.name}
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: '50%',
                        backgroundColor: sw.hex,
                        border: swatchIdx === idx ? '3px solid #FAFAFC' : '2px solid transparent',
                        boxShadow: swatchIdx === idx ? `0 0 22px ${sw.hex}` : 'none',
                        transform: swatchIdx === idx ? 'scale(1.16)' : 'scale(1)',
                      }}
                    />
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 24px', borderRadius: 18, backgroundColor: '#191922', border: `1px solid ${frame >= F_FONT && frame < F_SYNC ? activeSwatch.hex : COLORS.hairline}` }}>
                  <span style={{ fontFamily: FONTS.mono, fontSize: 14, color: COLORS.muted, marginRight: 4 }}>FONT</span>
                  {(['Outfit', 'Playfair', 'Mono'] as const).map((f) => (
                    <div
                      key={f}
                      style={{
                        padding: '6px 14px',
                        borderRadius: 10,
                        fontFamily: FONTS.mono,
                        fontSize: 14,
                        fontWeight: 700,
                        backgroundColor: activeFont === f ? activeSwatch.hex : 'transparent',
                        color: activeFont === f ? COLORS.inkDark : COLORS.muted,
                      }}
                    >
                      {f}
                    </div>
                  ))}
                </div>

                <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 16, padding: '14px 24px', borderRadius: 18, backgroundColor: '#191922', border: `1px solid ${frame >= F_SYNC ? activeSwatch.hex : COLORS.hairline}` }}>
                  <span style={{ fontFamily: FONTS.mono, fontSize: 14, color: COLORS.muted }}>±2.00s</span>
                  <div style={{ position: 'relative', flex: 1, height: 8, borderRadius: 4, backgroundColor: '#2B2B36' }}>
                    <div style={{ position: 'absolute', left: '50%', top: -4, width: 2, height: 16, backgroundColor: COLORS.muted }} />
                    <div
                      style={{
                        position: 'absolute',
                        left: `${50 + (syncVal / 0.3) * 30}%`,
                        top: -8,
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        backgroundColor: activeSwatch.hex,
                        boxShadow: `0 0 18px ${activeSwatch.hex}`,
                        transform: 'translateX(-50%)',
                      }}
                    />
                  </div>
                  <span style={{ fontFamily: FONTS.mono, fontSize: 15, fontWeight: 700, color: COLORS.white, minWidth: 62, textAlign: 'right' }}>
                    +{syncVal.toFixed(2)}s
                  </span>
                </div>
              </div>
            </div>
          </Camera25D>

          <GlowingCursor keys={studioCursor} accent={activeSwatch.hex} trail />
        </AbsoluteFill>
      )}
    </DynamicThemeBackdrop>
  );
};
