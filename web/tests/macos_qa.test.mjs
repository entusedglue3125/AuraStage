import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { shouldRunPreviewDemoLoop } from '../src/services/overlayMode.ts';
import {
  computeMacDockBottomInsetPx,
  detectHostPlatform,
  getAudioSubsystemLabel,
  getKaraokeUnsupportedNotice,
  getShortcutModifierLabel,
  resolveAudioBackend,
  resolveHostPlatform,
  shouldIgnoreSingleKeyShortcut,
} from '../src/services/platform.ts';
import { computeDiagnosticChecklist } from '../src/services/syncDiagnostics.ts';
import { isLightCanvas, resolveKineticColors } from '../src/services/typography.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, '../src');

function readSrc(relPath) {
  return fs.readFileSync(path.join(SRC_ROOT, relPath), 'utf8');
}

test('detectHostPlatform and resolveHostPlatform classify macOS, Windows, and Linux accurately', () => {
  assert.equal(detectHostPlatform({ platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' }), 'darwin');
  assert.equal(detectHostPlatform({ platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }), 'win32');
  assert.equal(detectHostPlatform({ platform: 'Linux x86_64', userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }), 'linux');

  assert.equal(resolveHostPlatform('darwin', { platform: 'Linux x86_64' }), 'darwin');
  assert.equal(resolveHostPlatform('win32', { platform: 'Linux x86_64' }), 'win32');
  assert.equal(resolveAudioBackend(undefined, 'darwin'), 'screencapturekit');
  assert.equal(resolveAudioBackend(undefined, 'win32'), 'wasapi');
  assert.equal(resolveAudioBackend(undefined, 'linux'), 'pipewire');
  assert.equal(getAudioSubsystemLabel('darwin'), 'CoreAudio');
  assert.equal(getAudioSubsystemLabel('win32'), 'WASAPI');
  assert.equal(getAudioSubsystemLabel('linux'), 'PipeWire');
  assert.equal(getShortcutModifierLabel('darwin'), '⌘');
  assert.equal(getShortcutModifierLabel('linux'), 'Ctrl+');
  assert.match(getKaraokeUnsupportedNotice('darwin'), /BlackHole/i);
  assert.match(getKaraokeUnsupportedNotice('win32'), /VB-Cable/i);
});

test('computeDiagnosticChecklist renders macOS and Windows labels instead of Linux MPRIS/PipeWire', () => {
  const mac = computeDiagnosticChecklist({
    playerConnected: false,
    mprisPlayerName: '',
    trackTitle: '',
    trackArtist: '',
    lyricsSyncMode: 'none',
    audioCaptureActive: false,
    platform: 'darwin',
    audioBackend: 'screencapturekit',
  });
  assert.equal(mac.items[0].label, 'Media Player Detected');
  assert.match(mac.items[0].detail, /Apple Music/i);
  assert.doesNotMatch(mac.items[0].label, /MPRIS/i);
  assert.equal(mac.items[3].label, 'ScreenCaptureKit System Audio');
  assert.match(mac.items[3].detail, /Screen Recording/i);
  assert.doesNotMatch(mac.items[3].label, /PipeWire/i);

  const macMusic = computeDiagnosticChecklist({
    playerConnected: true,
    mprisPlayerName: 'macos_music',
    trackTitle: 'Midnight City',
    trackArtist: 'M83',
    lyricsSyncMode: 'word_sync',
    audioCaptureActive: true,
    platform: 'darwin',
    audioBackend: 'screencapturekit',
  });
  assert.equal(macMusic.items[0].detail, 'Apple Music');
  assert.equal(macMusic.items[3].detail, 'macOS system audio capture active');

  const win = computeDiagnosticChecklist({
    playerConnected: true,
    mprisPlayerName: 'windows_smtc',
    trackTitle: 'Starlight',
    trackArtist: 'Muse',
    lyricsSyncMode: 'line_sync',
    audioCaptureActive: true,
    platform: 'win32',
    audioBackend: 'wasapi',
  });
  assert.equal(win.items[0].label, 'Media Player Detected');
  assert.equal(win.items[0].detail, 'Windows Media (SMTC)');
  assert.equal(win.items[3].label, 'WASAPI System Audio');
  assert.equal(win.items[3].detail, 'WASAPI loopback active');

  const linux = computeDiagnosticChecklist({
    playerConnected: false,
    mprisPlayerName: '',
    trackTitle: '',
    trackArtist: '',
    lyricsSyncMode: 'none',
    audioCaptureActive: false,
    platform: 'linux',
    audioBackend: 'pipewire',
  });
  assert.equal(linux.items[0].label, 'MPRIS Player Detected');
  assert.equal(linux.items[3].label, 'PipeWire Monitor Audio');
});

test('computeMacDockBottomInsetPx protects desktop lyrics from macOS Dock without regressing Linux/Windows', () => {
  assert.equal(
    computeMacDockBottomInsetPx({ platform: 'linux', windowHeight: 1080, screenHeight: 1080, screenAvailHeight: 1040 }),
    0,
  );
  assert.equal(
    computeMacDockBottomInsetPx({ platform: 'win32', windowHeight: 1080, screenHeight: 1080, screenAvailHeight: 1040 }),
    0,
  );

  // Fullscreen macOS display with 32px menu bar + 78px Dock (total chrome 110px)
  const macFull = computeMacDockBottomInsetPx({
    platform: 'darwin',
    windowHeight: 900,
    windowScreenY: 0,
    screenHeight: 900,
    screenAvailHeight: 790,
  });
  assert.equal(macFull, 78);

  // Fullscreen macOS display with auto-hidden Dock still gets safe minimum clearance (>= 68px)
  const macAutoHide = computeMacDockBottomInsetPx({
    platform: 'darwin',
    windowHeight: 900,
    windowScreenY: 0,
    screenHeight: 900,
    screenAvailHeight: 900,
  });
  assert.ok(macAutoHide >= 68 && macAutoHide <= 112);

  // Compact resized lyrics box dragged near top of screen doesn't waste space
  const macCustomTop = computeMacDockBottomInsetPx({
    platform: 'darwin',
    windowHeight: 320,
    windowScreenY: 100,
    screenHeight: 900,
    screenAvailHeight: 790,
  });
  assert.equal(macCustomTop, 0);
});

test('shouldIgnoreSingleKeyShortcut prevents hijacking OS Cmd/Ctrl/Alt chords', () => {
  assert.equal(shouldIgnoreSingleKeyShortcut({ metaKey: true }), true);
  assert.equal(shouldIgnoreSingleKeyShortcut({ ctrlKey: true }), true);
  assert.equal(shouldIgnoreSingleKeyShortcut({ altKey: true }), true);
  assert.equal(shouldIgnoreSingleKeyShortcut({ metaKey: false, ctrlKey: false, altKey: false }), false);
});

test('PreviewWindow, ControlBar, LiquidGlassSurface, App, and ipc enforce macOS QA fixes', () => {
  const preview = readSrc('components/Preview/PreviewWindow.tsx');
  assert.ok(preview.includes('z-[100] isolate'), 'PreviewWindow top bar must establish isolated stacking context');
  assert.ok(preview.includes('z-[110] isolate'), 'PreviewWindow popovers must sit above isolated stage');
  assert.ok(preview.includes('relative z-0 isolate'), 'PreviewWindow live stage must isolate its z-index from popovers');
  assert.ok(preview.includes("contain: 'layout paint'"), 'PreviewWindow live stage must contain GPU layers');
  assert.ok(preview.includes('role="dialog"'), 'PreviewWindow popovers must carry role="dialog"');
  assert.ok(preview.includes("e.key === 'Escape'"), 'PreviewWindow must dismiss open popovers on Escape');
  assert.ok(preview.includes('openStudioSettings'), 'PreviewWindow must wire window.openStudioSettings for Cmd+,');

  const glass = readSrc('components/Chrome/LiquidGlassSurface.tsx');
  assert.ok(
    glass.includes('canSvgRefract && !tintColor'),
    'LiquidGlassSurface must disable SVG feDisplacementMap filter on tinted popovers to prevent Blink/Metal bleed-through',
  );

  const app = readSrc('App.tsx');
  assert.ok(app.includes('shouldIgnoreSingleKeyShortcut(e)'), 'App keydown must not hijack Cmd/Ctrl/Alt chords');
  assert.ok(app.includes("e.key === ','"), 'App keydown must support Cmd+, / Ctrl+,');
  assert.ok(app.includes('openStudioSettings'), 'App must wire window.openStudioSettings');
  assert.ok(app.includes('bottomSafeAreaPx={macLyricsBottomInsetPx}'), 'App must pass macOS Dock safe area to LyricsStage');

  const ipc = readSrc('services/ipc.ts');
  assert.ok(ipc.includes('reqSeq !== this.pollSeq'), 'ipc.ts must guard against out-of-order /api/state poll responses');
  assert.ok(ipc.includes('if (isIdlePlaceholder)'), 'ipc.ts must stop playing and sync powerState/settings on idle placeholder');
  assert.ok(ipc.includes('this.destroyed = true'), 'ipc.ts destroy() must prevent pending polls from rescheduling');

  const controlBar = readSrc('components/ControlBar/ControlBar.tsx');
  assert.ok(controlBar.includes('z-[120] isolate'), 'ControlBar modal must sit above all overlays');
  assert.ok(controlBar.includes('aria-modal="true"'), 'ControlBar modal must carry aria-modal="true"');
  assert.ok(controlBar.includes('Linux Only'), 'ControlBar must render clean unsupported Karaoke state on macOS/Windows');

  const css = readSrc('index.css');
  assert.ok(css.includes(':focus-visible'), 'index.css must define keyboard focus-visible rings');
  assert.ok(css.includes('.animate-modal-enter'), 'index.css reduced-motion query must disable modal/lyric animations');
});

test('resolveKineticColors auto-switches light/white lyric ink to dark ink on Pure White background', () => {
  const darkPalette = {
    dominant: '#7B2CBF',
    accent: '#FF5500',
    secondary: '#E2E8F0',
    background: '#07060A',
    text: '#FFFFFF',
  };

  // Pure White background flips #FFFFFF -> #111111 and light secondary -> #4B5563 while preserving accent
  const onWhite = resolveKineticColors({
    style: 'big_words',
    palette: darkPalette,
    background: 'white',
    matchAlbumCover: true,
  });
  assert.equal(onWhite.background, '#FFFFFF');
  assert.equal(onWhite.text, '#111111');
  assert.equal(onWhite.secondary, '#4B5563');
  assert.equal(onWhite.accent, '#FF5500');
  assert.equal(isLightCanvas(onWhite), true);

  // Explicit custom dark lyric color is preserved on Pure White background
  const customDarkOnWhite = resolveKineticColors({
    style: 'lines',
    palette: darkPalette,
    background: 'white',
    matchAlbumCover: false,
    lyricColor: '#1E3A8A',
    highlightColor: '#DC2626',
    secondaryColor: '#374151',
  });
  assert.equal(customDarkOnWhite.text, '#1E3A8A');
  assert.equal(customDarkOnWhite.accent, '#DC2626');
  assert.equal(customDarkOnWhite.secondary, '#374151');

  // Monochrome white accent also flips to dark ink on Pure White background
  const monoWhiteOnWhite = resolveKineticColors({
    style: 'big_words',
    palette: { ...darkPalette, accent: '#FFFFFF' },
    background: 'white',
  });
  assert.equal(monoWhiteOnWhite.accent, '#111111');

  // Dark backgrounds keep #FFFFFF lyric ink untouched
  const onAura = resolveKineticColors({
    style: 'big_words',
    palette: darkPalette,
    background: 'aura',
  });
  assert.equal(onAura.text, '#FFFFFF');
  assert.equal(isLightCanvas(onAura), false);

  // Bubble/Messages style keeps its native blue/charcoal pill palette
  const bubbleOnWhite = resolveKineticColors({
    style: 'bubble',
    palette: darkPalette,
    background: 'white',
  });
  assert.equal(bubbleOnWhite.accent, '#0A84FF');
  assert.equal(bubbleOnWhite.text, '#FFFFFF');
});

test('shouldRunPreviewDemoLoop halts Studio demo rAF when hidden, blurred, paused, or idle-expired', () => {
  // Active auditioning when focused, visible, not paused, not idle-expired
  assert.equal(
    shouldRunPreviewDemoLoop({
      usingDemo: true,
      demoPaused: false,
      documentHidden: false,
      windowFocused: true,
      idleExpired: false,
    }),
    true,
  );

  // Hidden (--background / minimized / Cmd+W) must halt immediately
  assert.equal(
    shouldRunPreviewDemoLoop({
      usingDemo: true,
      demoPaused: false,
      documentHidden: true,
      windowFocused: true,
      idleExpired: false,
    }),
    false,
  );

  // Unfocused / blurred must halt
  assert.equal(
    shouldRunPreviewDemoLoop({
      usingDemo: true,
      demoPaused: false,
      documentHidden: false,
      windowFocused: false,
      idleExpired: false,
    }),
    false,
  );

  // Idle timeout expired must halt so idle soak drops to ~0% CPU
  assert.equal(
    shouldRunPreviewDemoLoop({
      usingDemo: true,
      demoPaused: false,
      documentHidden: false,
      windowFocused: true,
      idleExpired: true,
    }),
    false,
  );

  // Explicitly paused or live playback active must halt demo clock
  assert.equal(
    shouldRunPreviewDemoLoop({
      usingDemo: true,
      demoPaused: true,
      documentHidden: false,
      windowFocused: true,
      idleExpired: false,
    }),
    false,
  );
  assert.equal(
    shouldRunPreviewDemoLoop({
      usingDemo: false,
      demoPaused: false,
      documentHidden: false,
      windowFocused: true,
      idleExpired: false,
    }),
    false,
  );

  // Verify PreviewWindow wires shouldRunPreviewDemoLoop, visibilitychange, focus/blur, and 30fps pacing
  const preview = readSrc('components/Preview/PreviewWindow.tsx');
  assert.ok(preview.includes('shouldRunPreviewDemoLoop('), 'PreviewWindow must gate demo rAF via shouldRunPreviewDemoLoop');
  assert.ok(preview.includes('DEMO_FRAME_INTERVAL_MS'), 'PreviewWindow demo loop must be paced');
  assert.ok(preview.includes("addEventListener('visibilitychange'"), 'PreviewWindow must listen to visibilitychange');
  assert.ok(preview.includes('active={previewActive}'), 'PreviewWindow must pass previewActive to AuraShader and BeatGlowRim');
  assert.ok(preview.includes('surfaceBackground={localSettings.background}'), 'PreviewWindow must pass surfaceBackground to LyricsStage');
});
