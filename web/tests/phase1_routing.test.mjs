import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveCanvasMode,
  getOverlayVisibility,
  shouldTickAnimation,
} from '../src/services/overlayMode.ts';

test('resolveCanvasMode maps query view modes cleanly with independent overlays', () => {
  assert.equal(resolveCanvasMode('?view=lyrics'), 'lyrics');
  assert.equal(resolveCanvasMode('?view=stage'), 'stage');
  assert.equal(resolveCanvasMode('?view=background'), 'stage');
  assert.equal(resolveCanvasMode('?view=island'), 'island');
  assert.equal(resolveCanvasMode('?view=preview'), 'preview');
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
});

test('shouldTickAnimation halts on pause, screen lock, or hidden document', () => {
  assert.equal(shouldTickAnimation({ playing: true, screenLocked: false, documentHidden: false, isPreview: false }), true);
  assert.equal(shouldTickAnimation({ playing: false, screenLocked: false, documentHidden: false, isPreview: false }), false);
  assert.equal(shouldTickAnimation({ playing: true, screenLocked: true, documentHidden: false, isPreview: false }), false);
  assert.equal(shouldTickAnimation({ playing: true, screenLocked: false, documentHidden: true, isPreview: false }), false);
  // Preview window uses demo track and ticks when visible & active even if player is paused
  assert.equal(shouldTickAnimation({ playing: false, screenLocked: false, documentHidden: false, isPreview: true }), true);
});
