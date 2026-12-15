import React from 'react';
import GlassFolder, { FolderFile } from '@/components/ui/glass-folder-cards';
import { LyricDisplayMode, StageConfig, TrackSourceType, WidgetChromeMode } from '../../types/verse';

interface VerseVaultSectionProps {
  isDark: boolean;
  config: StageConfig;
  onSelectLyricMode: (mode: LyricDisplayMode) => void;
  onSelectWidgetMode: (mode: WidgetChromeMode) => void;
  onSelectTrack: (id: TrackSourceType) => void;
  onJumpToSection: (id: string) => void;
}

const LYRIC_FOLDER_FILES: FolderFile[] = [
  { name: 'Big Words', meta: 'Key 1 · Word Sync', image: './assets/screenshots/lyrics_big_words.jpg' },
  { name: 'Branches', meta: 'Key 8 · Spline', image: './assets/screenshots/lyrics_branches.jpg' },
  { name: 'Codestyle', meta: 'Key 5 · Terminal', image: './assets/screenshots/lyrics_terminal.jpg' },
  { name: 'Ship', meta: 'Key 6 · Horizon', image: './assets/screenshots/lyrics_ship.jpg' },
];

const CHROME_FOLDER_FILES: FolderFile[] = [
  { name: 'Dynamic Island', meta: 'Expandable HUD', image: './assets/screenshots/island_expanded.png' },
  { name: 'Minimal Pill', meta: 'Liquid Glass', image: './assets/screenshots/widget_minimal_pill.png' },
  { name: 'Vinyl Corner', meta: 'Turntable Mode', image: './assets/screenshots/widget_vinyl_corner.png' },
  { name: 'Settings Drawer', meta: 'Lumn & Fonts', image: './assets/screenshots/island_settings.png' },
];

const AUDIO_FOLDER_FILES: FolderFile[] = [
  { name: 'Starlight Odyssey', meta: '112 BPM · Demo', art: 'ember' },
  { name: 'Midnight Rain', meta: '92 BPM · PipeWire', art: 'dusk' },
  { name: 'Amber Tape Drift', meta: '74 BPM · WASAPI', art: 'verdant' },
];

export const VerseVaultSection: React.FC<VerseVaultSectionProps> = React.memo(({
  isDark,
  config,
  onSelectLyricMode,
  onSelectWidgetMode,
  onSelectTrack,
  onJumpToSection,
}) => {
  const tone = isDark ? 'dark' : 'light';

  return (
    <section
      id="vault"
      className="relative overflow-hidden border-y border-border py-20 md:py-24"
    >
      <div className="relative z-10 mx-auto w-full max-w-[1360px] px-6 md:px-10">
        <div data-reveal="header" className="mb-12 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p
              data-grid-avoid
              className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
            >
              Interactive Preset Vault
            </p>
            <h2
              data-grid-avoid
              className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              Browse Lyric Engines, Chrome &amp; Audio Decks
            </h2>
          </div>
          <p data-grid-avoid className="max-w-md text-sm text-muted-foreground">
            Hover to tilt the frosted acrylic pocket, click to fan open Verse modules, and pick any item to update the live stage.
          </p>
        </div>

        <div className="grid grid-cols-1 place-items-center gap-x-10 gap-y-12 md:grid-cols-2 xl:grid-cols-3">
          <div data-reveal="pop" className="flex w-full justify-center">
            <GlassFolder
              label="Lyric Styles"
              meta="11 engines"
              tone={tone}
              art="ember"
              seed={5}
              action="more"
              labelPlacement="top-left"
              appearDelay={0}
              files={LYRIC_FOLDER_FILES}
              onFileSelect={(file) => {
                if (file.name === 'Big Words') onSelectLyricMode('strobe_word');
                else if (file.name === 'Branches' || file.name === 'Ship') onSelectLyricMode('split_drift');
                else onSelectLyricMode('pulse_line');
                onJumpToSection('styles');
              }}
              menu={[
                { label: 'Preview in Studio', onSelect: () => onJumpToSection('styles') },
                { label: 'Cycle Kinetic Mode', onSelect: () => onSelectLyricMode('split_drift') },
              ]}
            />
          </div>

          <div data-reveal="pop" className="flex w-full justify-center">
            <GlassFolder
              label="Glass Chrome"
              meta="3 HUD widgets"
              tone={tone}
              art="aurora"
              seed={9}
              action="more"
              labelPlacement="bottom-left"
              appearDelay={120}
              files={CHROME_FOLDER_FILES}
              onFileSelect={(file) => {
                if (file.name === 'Minimal Pill') onSelectWidgetMode('minimal_pill');
                else if (file.name === 'Vinyl Corner') onSelectWidgetMode('vinyl_corner');
                else onSelectWidgetMode('top_island');
                onJumpToSection('top');
              }}
              menu={[
                { label: 'Use Top Island', onSelect: () => onSelectWidgetMode('top_island') },
                { label: 'Use Minimal Pill', onSelect: () => onSelectWidgetMode('minimal_pill') },
                { label: 'Use Vinyl Corner', onSelect: () => onSelectWidgetMode('vinyl_corner') },
              ]}
            />
          </div>

          <div data-reveal="pop" className="flex w-full justify-center">
            <GlassFolder
              label="Audio & Presets"
              tone={tone}
              art="dusk"
              seed={14}
              action="add"
              labelPlacement="top-right"
              appearDelay={240}
              files={AUDIO_FOLDER_FILES}
              onFileSelect={(_, index) => {
                const map: TrackSourceType[] = ['synth_1', 'synth_2', 'synth_3'];
                onSelectTrack(map[index % map.length]);
              }}
              onAdd={(current) => ({
                name: `Stage Snapshot #${current.length + 1}`,
                meta: `${config.bpm} BPM · ${config.shaderPreset}`,
                art: 'glacier',
              })}
            />
          </div>
        </div>
      </div>
    </section>
  );
});
