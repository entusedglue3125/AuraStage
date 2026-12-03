import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveCanvasMode,
  getOverlayVisibility,
  getNowPlayingWindowDimensions,
  shouldTickAnimation,
} from '../src/services/overlayMode.ts';

test('resolveCanvasMode maps query view modes cleanly with independent overlays', () => {
  assert.equal(resolveCanvasMode('?view=lyrics'), 'lyrics');
  assert.equal(resolveCanvasMode('?view=edge'), 'edge');
  assert.equal(resolveCanvasMode('?view=stage'), 'stage');
  assert.equal(resolveCanvasMode('?view=background'), 'stage');
  assert.equal(resolveCanvasMode('?view=island'), 'island');
  assert.equal(resolveCanvasMode('?view=preview'), 'preview');
  assert.equal(resolveCanvasMode('?view=standby'), 'standby');
  assert.equal(resolveCanvasMode(''), 'stage');
});

test('getOverlayVisibility decouples lyrics, edge glow, and stage mode visibility', () => {
  const settings = {
    lyricsOverlayEnabled: true,
    edgeGlowEnabled: true,
    stageModeEnabled: false,
  };

  const lyricsVis = getOverlayVisibility('lyrics', settings, true, false);
  assert.equal(lyricsVis.renderLyrics, true);
  assert.equal(lyricsVis.renderStageBackground, false);
  assert.equal(lyricsVis.renderBeatRim, false);

  const edgeVis = getOverlayVisibility('edge', settings, true, false);
  assert.equal(edgeVis.renderBeatRim, true);
  assert.equal(edgeVis.renderLyrics, false);
  assert.equal(edgeVis.renderStageBackground, false);

  const edgeDisabledVis = getOverlayVisibility(
    'edge',
    { ...settings, edgeGlowEnabled: false },
    true,
    false
  );
  assert.equal(edgeDisabledVis.renderBeatRim, false);

  const stageVis = getOverlayVisibility('stage', settings, true, false);
  assert.equal(stageVis.renderLyrics, false);
  assert.equal(stageVis.renderStageBackground, false);

  const stageEnabledVis = getOverlayVisibility(
    'stage',
    { ...settings, stageModeEnabled: true },
    true,
    false
  );
  assert.equal(stageEnabledVis.renderStageBackground, true);
  assert.equal(stageEnabledVis.renderLyrics, false);

  const lyricsPausedNormal = getOverlayVisibility('lyrics', settings, false, false, false);
  assert.equal(lyricsPausedNormal.renderLyrics, false);

  const lyricsPausedEdit = getOverlayVisibility('lyrics', settings, false, false, true);
  assert.equal(lyricsPausedEdit.renderLyrics, true);

  const lyricsLockedEdit = getOverlayVisibility('lyrics', settings, false, true, true);
  assert.equal(lyricsLockedEdit.renderLyrics, false);

  const standbyVis = getOverlayVisibility(
    'standby',
    { ...settings, standbyModeEnabled: true },
    true,
    false
  );
  assert.equal(standbyVis.renderStandby, true);
  assert.equal(standbyVis.renderLyrics, false);

  const lyricsSuppressedByStandby = getOverlayVisibility(
    'lyrics',
    { ...settings, standbyModeEnabled: true },
    true,
    false
  );
  assert.equal(lyricsSuppressedByStandby.renderLyrics, false);
});

test('shouldTickAnimation halts on pause, screen lock, or hidden document', () => {
  assert.equal(shouldTickAnimation({ playing: true, screenLocked: false, documentHidden: false, isPreview: false }), true);
  assert.equal(shouldTickAnimation({ playing: false, screenLocked: false, documentHidden: false, isPreview: false }), false);
  assert.equal(shouldTickAnimation({ playing: true, screenLocked: true, documentHidden: false, isPreview: false }), false);
  assert.equal(shouldTickAnimation({ playing: true, screenLocked: false, documentHidden: true, isPreview: false }), false);
  // Preview window uses demo track and ticks when visible & active even if player is paused
  assert.equal(shouldTickAnimation({ playing: false, screenLocked: false, documentHidden: false, isPreview: true }), true);
});

test('getNowPlayingWindowDimensions resolves standalone dimensions for all widget styles', () => {
  assert.deepEqual(getNowPlayingWindowDimensions('minimal_pill', 'compact'), { width: 680, height: 116 });
  assert.deepEqual(getNowPlayingWindowDimensions('vinyl_corner', 'compact'), { width: 400, height: 150 });
  assert.deepEqual(getNowPlayingWindowDimensions('top_island', 'compact'), { width: 360, height: 112 });
  assert.deepEqual(getNowPlayingWindowDimensions('top_island', 'expanded'), { width: 480, height: 350 });
  assert.deepEqual(getNowPlayingWindowDimensions('minimal_pill', 'settings'), { width: 540, height: 640 });
  assert.deepEqual(getNowPlayingWindowDimensions('vinyl_corner', 'settings'), { width: 540, height: 640 });
});
