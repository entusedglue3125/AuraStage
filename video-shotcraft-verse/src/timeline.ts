// Single Source of Truth — beat-locked master timeline for Verse v1.3.0
// Derived from analysis/beat_data.json (house-vibez.mp3, BPM=122.0019, T=0.491795s)

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;

export const SOURCE_BEAT0 = 0.0;
export const BEAT_INT = 0.491795;
// AAC encoder priming offset compensation (48kHz ~2048 samples ≈ 1.28f @ 30fps)
export const OUTPUT_AUDIO_OFFSET_SEC = 0.042;

export const beatT = (n: number) => SOURCE_BEAT0 + n * BEAT_INT;
export const beatF = (n: number) => Math.round(beatT(n) * FPS);

// Helper: place SFX so its measured energy peak lands right on targetFrame (minus output offset)
const OFFSET_F = Math.round(OUTPUT_AUDIO_OFFSET_SEC * FPS);
export const sfxAt = (targetFrame: number, peakSec: number) =>
  Math.max(0, Math.round(targetFrame - peakSec * FPS - OFFSET_F));

export const SHOTS = {
  s01_open:    { from: beatF(0),  to: beatF(8),  duration: beatF(8)  - beatF(0)  }, // 0..118 (118f)
  s02_island:  { from: beatF(8),  to: beatF(20), duration: beatF(20) - beatF(8)  }, // 118..295 (177f)
  s03_bridge1: { from: beatF(20), to: beatF(24), duration: beatF(24) - beatF(20) }, // 295..354 (59f)
  s04_quad:    { from: beatF(24), to: beatF(36), duration: beatF(36) - beatF(24) }, // 354..531 (177f)
  s05_code:    { from: beatF(36), to: beatF(46), duration: beatF(46) - beatF(36) }, // 531..679 (148f)
  s06_bridge2: { from: beatF(46), to: beatF(50), duration: beatF(50) - beatF(46) }, // 679..738 (59f)
  s07_standby: { from: beatF(50), to: beatF(60), duration: beatF(60) - beatF(50) }, // 738..885 (147f)
  s08_studio:  { from: beatF(60), to: beatF(70), duration: beatF(70) - beatF(60) }, // 885..1033 (148f)
  s09_rust:    { from: beatF(70), to: beatF(78), duration: beatF(78) - beatF(70) }, // 1033..1151 (118f)
  s10_outro:   { from: beatF(78), to: beatF(88), duration: beatF(88) - beatF(78) }, // 1151..1298 (147f)
} as const;

export const TOTAL_FRAMES = SHOTS.s10_outro.to; // 1298 frames (~43.27s)

export const TITLE_CARDS = {
  s03_bridge1: {
    tag: 'LYRIC ENGINE',
    text: 'Eleven *living* lyric worlds.',
    sub: 'Word-synced in real time',
  },
  s06_bridge2: {
    tag: 'STANDBY MODE',
    text: 'Step away. *StandBy* takes the stage.',
    sub: '33⅓ RPM turntable · Cover · Sleeve · Split',
  },
} as const;

// Bottom narrative captions (Q11: >=40px). None on title bridges or outro (C1).
export const CAPTIONS = [
  { id: 'cap_island',  from: SHOTS.s02_island.from + 14,  duration: 138, text: 'Liquid-glass Dynamic Island & expanded lyrics' },
  { id: 'cap_quad',    from: SHOTS.s04_quad.from + 12,    duration: 150, text: 'Switch between Codestyle, Stars, Messages & Big Words' },
  { id: 'cap_code',    from: SHOTS.s05_code.from + 14,    duration: 118, text: 'Click-through lyrics floating right over your editor' },
  { id: 'cap_standby', from: SHOTS.s07_standby.from + 18, duration: 112, text: 'Articulated turntable synced straight to playback' },
  { id: 'cap_studio',  from: SHOTS.s08_studio.from + 18,  duration: 114, text: 'Tune fonts, palettes & edge glow live in Verse Studio' },
  { id: 'cap_rust',    from: SHOTS.s09_rust.from + 12,    duration: 94,  text: 'Rust daemon suspends instantly when you hit pause' },
] as const;

// Exactly 3 full-screen FlashCut impacts spaced >=16 beats apart (aesthetic-rules R4)
// Beat 8 (s01->s02), Beat 24 (s03->s04), Beat 50 (s06->s07)
export const FLASH_CUTS = [
  { id: 'flash_b8',  from: beatF(8)  - 5, duration: 10 },
  { id: 'flash_b24', from: beatF(24) - 5, duration: 10 },
  { id: 'flash_b50', from: beatF(50) - 5, duration: 10 },
] as const;

// Measured energy peaks from public/audio/sfx/audio-manifest.json
const PEAK = {
  chop: 0.115,    // fs-127197.mp3 (-10.3 dBFS)
  wipe: 0.435,    // fs-179779.mp3 (-1.9 dBFS)
  impact: 0.095,  // fs-802966.mp3 (-1.8 dBFS)
  thud: 0.015,    // fs-879272.mp3 (-2.1 dBFS)
  riser: 2.285,   // fs-859482.mp3 (-2.0 dBFS)
  chime: 0.205,   // fs-879797.mp3 (-9.7 dBFS)
  shutter: 0.235, // fs-167556.mp3 (+1.2 dBFS -> low gain!)
} as const;

export interface SfxCue {
  id: string;
  from: number;
  duration: number;
  src: string;
  volume: number;
  note: string;
}

// Declarative SFX table anchored to SHOTS/beatF with peak compensation (S2, S4, S5)
export const SFX: SfxCue[] = [
  // Opening mask rush -> Beat 8 Slam #1
  { id: 'open_riser',    from: sfxAt(beatF(8), PEAK.riser),             duration: 90, src: 'audio/sfx/fs-859482.mp3', volume: 0.34, note: 'Riser into Beat 8 VERSE mask burst' },
  { id: 'open_slam',     from: sfxAt(beatF(8), PEAK.impact),            duration: 54, src: 'audio/sfx/fs-802966.mp3', volume: 0.48, note: 'Slam #1: Beat 8 mask burst into Island' },

  // S02 Liquid-Glass Island hero spotlight arc
  { id: 's02_lift',      from: sfxAt(SHOTS.s02_island.from + 48, PEAK.wipe),    duration: 30, src: 'audio/sfx/fs-179779.mp3', volume: 0.32, note: 'Island hero card lifts into 3D' },
  { id: 's02_beam',      from: sfxAt(SHOTS.s02_island.from + 58, PEAK.chime),   duration: 56, src: 'audio/sfx/fs-879797.mp3', volume: 0.36, note: 'Contour light beam lap 1' },
  { id: 's02_swap',      from: sfxAt(SHOTS.s02_island.from + 90, PEAK.chop),    duration: 16, src: 'audio/sfx/fs-127197.mp3', volume: 0.42, note: 'Crossfade to expanded lyrics notch' },
  { id: 's02_reseat',    from: sfxAt(SHOTS.s02_island.from + 140, PEAK.thud),   duration: 16, src: 'audio/sfx/fs-879272.mp3', volume: 0.32, note: 'Hero card reseats softly' },

  // S03 Bridge 1
  { id: 's03_in',        from: sfxAt(SHOTS.s03_bridge1.from + 2, PEAK.wipe),    duration: 30, src: 'audio/sfx/fs-179779.mp3', volume: 0.28, note: 'Bridge 1 transition wipe' },

  // S04 Quad-split Beat 24 hard cut
  { id: 's04_cut',       from: sfxAt(beatF(24), PEAK.impact),                   duration: 52, src: 'audio/sfx/fs-802966.mp3', volume: 0.38, note: 'Hard cut into 2x2 lyric worlds' },
  { id: 's04_q1',        from: sfxAt(SHOTS.s04_quad.from + 5, PEAK.shutter),    duration: 20, src: 'audio/sfx/fs-167556.mp3', volume: 0.24, note: 'Quad TR shutter pop' },
  { id: 's04_q2',        from: sfxAt(SHOTS.s04_quad.from + 10, PEAK.shutter),   duration: 20, src: 'audio/sfx/fs-167556.mp3', volume: 0.20, note: 'Quad BL shutter pop (stepped down)' },
  { id: 's04_q3',        from: sfxAt(SHOTS.s04_quad.from + 15, PEAK.chop),      duration: 16, src: 'audio/sfx/fs-127197.mp3', volume: 0.30, note: 'Quad BR settle (alternating sample)' },

  // S05 Click-through orbit drop
  { id: 's05_in',        from: sfxAt(SHOTS.s05_code.from + 4, PEAK.wipe),       duration: 30, src: 'audio/sfx/fs-179779.mp3', volume: 0.30, note: 'Neon frame orbit transition' },
  { id: 's05_land',      from: sfxAt(SHOTS.s05_code.from + 64, PEAK.thud),      duration: 16, src: 'audio/sfx/fs-879272.mp3', volume: 0.34, note: 'Unison frame drop land' },

  // S06 Bridge 2 -> S07 StandBy Beat 50 Slam #2
  { id: 's06_in',        from: sfxAt(SHOTS.s06_bridge2.from + 2, PEAK.wipe),    duration: 30, src: 'audio/sfx/fs-179779.mp3', volume: 0.28, note: 'Bridge 2 transition wipe' },
  { id: 's07_slam',      from: sfxAt(beatF(50), PEAK.impact),                   duration: 54, src: 'audio/sfx/fs-802966.mp3', volume: 0.48, note: 'Slam #2: Circle-match iris from spindle' },
  { id: 's07_arc',       from: sfxAt(SHOTS.s07_standby.from + 14, PEAK.chime),  duration: 52, src: 'audio/sfx/fs-879797.mp3', volume: 0.30, note: 'Concentric turntable arc sweep' },

  // S08 Studio tilt reveal
  { id: 's08_lift',      from: sfxAt(SHOTS.s08_studio.from + 22, PEAK.wipe),    duration: 30, src: 'audio/sfx/fs-179779.mp3', volume: 0.36, note: 'Verse Studio tilts up from horizon' },
  { id: 's08_settle',    from: sfxAt(SHOTS.s08_studio.from + 58, PEAK.thud),    duration: 16, src: 'audio/sfx/fs-879272.mp3', volume: 0.28, note: 'Studio settles front-on' },

  // S09 Rust telemetry stack press (stepped volume, alternating samples per S2!)
  { id: 's09_c1',        from: sfxAt(SHOTS.s09_rust.from + 26, PEAK.thud),      duration: 14, src: 'audio/sfx/fs-879272.mp3', volume: 0.30, note: 'Card 1 RUST press' },
  { id: 's09_c2',        from: sfxAt(SHOTS.s09_rust.from + 38, PEAK.shutter),   duration: 16, src: 'audio/sfx/fs-167556.mp3', volume: 0.24, note: 'Card 2 <1ms SYNC press' },
  { id: 's09_c3',        from: sfxAt(SHOTS.s09_rust.from + 50, PEAK.thud),      duration: 14, src: 'audio/sfx/fs-879272.mp3', volume: 0.24, note: 'Card 3 2048-PT FFT press' },
  { id: 's09_c4',        from: sfxAt(SHOTS.s09_rust.from + 62, PEAK.shutter),   duration: 16, src: 'audio/sfx/fs-167556.mp3', volume: 0.20, note: 'Card 4 0% IDLE CPU press' },
  { id: 's09_glaze',     from: sfxAt(SHOTS.s09_rust.from + 76, PEAK.chop),      duration: 16, src: 'audio/sfx/fs-127197.mp3', volume: 0.26, note: 'Stack-wide glaze sweep' },

  // S10 Outro fixed 3-beat signature: riser -> impact -> sparkle (sound-design 4.3)
  { id: 's10_riser',     from: sfxAt(SHOTS.s10_outro.from + 44, PEAK.riser),    duration: 90, src: 'audio/sfx/fs-859482.mp3', volume: 0.40, note: 'Outro build into wordmark stamp' },
  { id: 's10_impact',    from: sfxAt(SHOTS.s10_outro.from + 44, PEAK.impact),   duration: 54, src: 'audio/sfx/fs-802966.mp3', volume: 0.54, note: 'Slam #3: VERSE logo & wordmark stamp (peak)' },
  { id: 's10_sparkle',   from: sfxAt(SHOTS.s10_outro.from + 58, PEAK.chime),    duration: 60, src: 'audio/sfx/fs-879797.mp3', volume: 0.42, note: 'Extending gradient rule chime' },
];
