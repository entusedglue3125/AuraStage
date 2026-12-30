// Motion Workbench manifest — single source of truth imported from ./timeline
import { createElement, type FC } from 'react';
import { VersePromoMain } from './Main';
import { CAPTIONS, FLASH_CUTS, FPS, HEIGHT, SFX, SHOTS, TITLE_CARDS, TOTAL_FRAMES, WIDTH } from './timeline';
import { TOKENS } from './tokens';
import { Scene01Open, SCENE01_OPEN_DEFAULTS } from './scenes/Scene01Open';
import { Scene02Island, SCENE02_ISLAND_DEFAULTS } from './scenes/Scene02Island';
import { TitleBridge, TITLE_BRIDGE_DEFAULTS } from './scenes/TitleBridge';
import { Scene04QuadWorlds, SCENE04_QUAD_DEFAULTS } from './scenes/Scene04QuadWorlds';
import { Scene05ClickThrough, SCENE05_CODE_DEFAULTS } from './scenes/Scene05ClickThrough';
import { Scene07StandBy, SCENE07_STANDBY_DEFAULTS } from './scenes/Scene07StandBy';
import { Scene08Studio, SCENE08_STUDIO_DEFAULTS } from './scenes/Scene08Studio';
import { Scene09RustEngine, SCENE09_RUST_DEFAULTS } from './scenes/Scene09RustEngine';
import { Scene10Outro, SCENE10_OUTRO_DEFAULTS } from './scenes/Scene10Outro';
import { FlashCut } from './lib/FlashCut';
import { GlassCaption } from './lib/Polish';
import { useCurrentFrame } from 'remotion';

type Field = Record<string, unknown> & { type: string; key: string; label: string; default: unknown };
const text = (key: string, label: string, def: string): Field => ({ type: 'text', key, label, default: def });
const color = (key: string, label: string, def: string): Field => ({ type: 'color', key, label, default: def });

const CaptionUnit: FC<{ text?: string; duration?: number; bottom?: number; fontSize?: number; accentColor?: string }> = ({
  text: t = '',
  duration = 100,
  bottom = 54,
  fontSize = 40,
  accentColor = TOKENS.accent,
}) => {
  const frame = useCurrentFrame();
  return createElement(GlassCaption, { text: t, duration, bottom, fontSize, accentColor, frame });
};
CaptionUnit.displayName = 'GlassCaption';

const FlashUnit: FC<{ duration?: number }> = ({ duration = 10 }) => createElement(FlashCut, { duration });
FlashUnit.displayName = 'FlashCut';

export const WORKBENCH = {
  name: 'Verse v1.3.0 · Shotcraft Launch',
  fps: FPS,
  width: WIDTH,
  height: HEIGHT,
  total: TOTAL_FRAMES,
  background: TOKENS.bg,
  shots: [
    {
      id: 's01_open', label: 'S01 Text-as-Mask Open', from: SHOTS.s01_open.from, duration: SHOTS.s01_open.duration,
      component: Scene01Open as FC<Record<string, unknown>>,
      props: { ...SCENE01_OPEN_DEFAULTS, duration: SHOTS.s01_open.duration },
      schema: [text('word', 'Mask Word', SCENE01_OPEN_DEFAULTS.word), text('eyebrow', 'Eyebrow', SCENE01_OPEN_DEFAULTS.eyebrow), text('subtitle', 'Subtitle', SCENE01_OPEN_DEFAULTS.subtitle), color('accent', 'Accent', SCENE01_OPEN_DEFAULTS.accent)],
    },
    {
      id: 's02_island', label: 'S02 Spotlight Island', from: SHOTS.s02_island.from, duration: SHOTS.s02_island.duration,
      component: Scene02Island as FC<Record<string, unknown>>,
      props: { ...SCENE02_ISLAND_DEFAULTS, duration: SHOTS.s02_island.duration },
      schema: [text('noteLine1', 'Headline', SCENE02_ISLAND_DEFAULTS.noteLine1), text('noteLine2', 'Highlight Line', SCENE02_ISLAND_DEFAULTS.noteLine2), color('accent', 'Accent', SCENE02_ISLAND_DEFAULTS.accent)],
    },
    {
      id: 's03_bridge1', label: 'S03 Title Bridge 1', from: SHOTS.s03_bridge1.from, duration: SHOTS.s03_bridge1.duration,
      component: TitleBridge as FC<Record<string, unknown>>,
      props: { ...TITLE_BRIDGE_DEFAULTS, ...TITLE_CARDS.s03_bridge1, duration: SHOTS.s03_bridge1.duration },
      schema: [text('tag', 'Tag', TITLE_CARDS.s03_bridge1.tag), text('text', 'Headline (*word* = accent)', TITLE_CARDS.s03_bridge1.text), text('sub', 'Subtitle', TITLE_CARDS.s03_bridge1.sub), color('accent', 'Accent', TOKENS.accent)],
      durationProp: 'duration',
      cardId: 'title-bridge',
      cardName: 'Blur-Slide Bridge',
    },
    {
      id: 's04_quad', label: 'S04 Quad Lyric Worlds', from: SHOTS.s04_quad.from, duration: SHOTS.s04_quad.duration,
      component: Scene04QuadWorlds as FC<Record<string, unknown>>,
      props: { ...SCENE04_QUAD_DEFAULTS, duration: SHOTS.s04_quad.duration },
      schema: [text('labelTL', 'Top-Left', SCENE04_QUAD_DEFAULTS.labelTL), text('labelTR', 'Top-Right', SCENE04_QUAD_DEFAULTS.labelTR), text('labelBL', 'Bottom-Left', SCENE04_QUAD_DEFAULTS.labelBL), text('labelBR', 'Bottom-Right', SCENE04_QUAD_DEFAULTS.labelBR)],
    },
    {
      id: 's05_code', label: 'S05 Click-Through Orbit', from: SHOTS.s05_code.from, duration: SHOTS.s05_code.duration,
      component: Scene05ClickThrough as FC<Record<string, unknown>>,
      props: { ...SCENE05_CODE_DEFAULTS, duration: SHOTS.s05_code.duration },
      schema: [text('badge', 'Badge', SCENE05_CODE_DEFAULTS.badge), text('sub', 'Subtitle', SCENE05_CODE_DEFAULTS.sub), color('accent', 'Accent', SCENE05_CODE_DEFAULTS.accent)],
    },
    {
      id: 's06_bridge2', label: 'S06 Title Bridge 2', from: SHOTS.s06_bridge2.from, duration: SHOTS.s06_bridge2.duration,
      component: TitleBridge as FC<Record<string, unknown>>,
      props: { ...TITLE_BRIDGE_DEFAULTS, ...TITLE_CARDS.s06_bridge2, duration: SHOTS.s06_bridge2.duration },
      schema: [text('tag', 'Tag', TITLE_CARDS.s06_bridge2.tag), text('text', 'Headline (*word* = accent)', TITLE_CARDS.s06_bridge2.text), text('sub', 'Subtitle', TITLE_CARDS.s06_bridge2.sub), color('accent', 'Accent', TOKENS.accent)],
      durationProp: 'duration',
      cardId: 'title-bridge',
      cardName: 'Blur-Slide Bridge',
    },
    {
      id: 's07_standby', label: 'S07 StandBy Circle Iris', from: SHOTS.s07_standby.from, duration: SHOTS.s07_standby.duration,
      component: Scene07StandBy as FC<Record<string, unknown>>,
      props: { ...SCENE07_STANDBY_DEFAULTS, duration: SHOTS.s07_standby.duration },
      schema: [text('rpmLabel', 'RPM Pill', SCENE07_STANDBY_DEFAULTS.rpmLabel), color('accent', 'Accent', SCENE07_STANDBY_DEFAULTS.accent)],
    },
    {
      id: 's08_studio', label: 'S08 Studio Tilt Reveal', from: SHOTS.s08_studio.from, duration: SHOTS.s08_studio.duration,
      component: Scene08Studio as FC<Record<string, unknown>>,
      props: { ...SCENE08_STUDIO_DEFAULTS, duration: SHOTS.s08_studio.duration },
      schema: [text('badge', 'Badge', SCENE08_STUDIO_DEFAULTS.badge), color('accent2', 'Accent 2', SCENE08_STUDIO_DEFAULTS.accent2)],
    },
    {
      id: 's09_rust', label: 'S09 Rust Stack Press', from: SHOTS.s09_rust.from, duration: SHOTS.s09_rust.duration,
      component: Scene09RustEngine as FC<Record<string, unknown>>,
      props: { ...SCENE09_RUST_DEFAULTS, duration: SHOTS.s09_rust.duration },
      schema: [text('heading', 'Heading', SCENE09_RUST_DEFAULTS.heading), color('accent', 'Accent', SCENE09_RUST_DEFAULTS.accent)],
    },
    {
      id: 's10_outro', label: 'S10 Group-Photo Outro', from: SHOTS.s10_outro.from, duration: SHOTS.s10_outro.duration,
      component: Scene10Outro as FC<Record<string, unknown>>,
      props: { ...SCENE10_OUTRO_DEFAULTS, duration: SHOTS.s10_outro.duration },
      schema: [text('wordmark', 'Wordmark', SCENE10_OUTRO_DEFAULTS.wordmark), text('meta', 'Release Meta', SCENE10_OUTRO_DEFAULTS.meta), text('url', 'URL', SCENE10_OUTRO_DEFAULTS.url), color('accent', 'Accent', SCENE10_OUTRO_DEFAULTS.accent)],
    },
  ],
  transitions: FLASH_CUTS.map((fc) => ({
    id: fc.id, label: `Flash ${fc.id}`, from: fc.from, duration: fc.duration,
    component: FlashUnit as FC<Record<string, unknown>>, props: { duration: fc.duration }, durationProp: 'duration', cardId: 'flash-cut', cardName: 'Flash Cut',
  })),
  captions: CAPTIONS.map((c) => ({
    id: c.id, label: c.text.slice(0, 26), from: c.from, duration: c.duration,
    component: CaptionUnit as FC<Record<string, unknown>>,
    props: { text: c.text, duration: c.duration, bottom: 54, fontSize: 40, accentColor: TOKENS.accent },
    schema: [text('text', 'Caption', c.text), color('accentColor', 'Dot Color', TOKENS.accent)],
    durationProp: 'duration',
    cardId: 'glass-caption',
    cardName: 'Glass Caption',
  })),
  sfx: SFX.map((s) => ({ from: s.from, duration: s.duration, src: s.src, volume: s.volume })),
  bgm: [{ from: 0, duration: TOTAL_FRAMES, src: 'audio/bgm/house-vibez-cut.mp3', volume: 0.46 }],
  order: ['transitions', 'captions'],
  original: VersePromoMain,
};
