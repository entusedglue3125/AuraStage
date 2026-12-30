import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applySyncOffsetMs,
  clampAudioLatencyMs,
  clampSyncOffsetMs,
  computeDiagnosticChecklist,
  reconcileSyncOffsetForTrack,
  togglePinnedStyle,
} from '../src/services/syncDiagnostics.ts';

test('clampSyncOffsetMs enforces -2000..+2000 bounds and finite fallback', () => {
  assert.equal(clampSyncOffsetMs(0), 0);
  assert.equal(clampSyncOffsetMs(-3500), -2000);
  assert.equal(clampSyncOffsetMs(4200), 2000);
  assert.equal(clampSyncOffsetMs(250), 250);
  assert.equal(clampSyncOffsetMs(Number.NaN), 0);
});

test('reconcileSyncOffsetForTrack preserves offset on same track and resets on track change', () => {
  const same = reconcileSyncOffsetForTrack('Song A::Artist 1', {
    syncOffsetMs: 300,
    syncOffsetTrackKey: 'Song A::Artist 1',
  });
  assert.equal(same.syncOffsetMs, 300);
  assert.equal(same.reset, false);

  const changed = reconcileSyncOffsetForTrack('Song B::Artist 2', {
    syncOffsetMs: -400,
    syncOffsetTrackKey: 'Song A::Artist 1',
  });
  assert.equal(changed.syncOffsetMs, 0);
  assert.equal(changed.syncOffsetTrackKey, 'Song B::Artist 2');
  assert.equal(changed.reset, true);
});

test('applySyncOffsetMs shifts playback time cleanly without going negative', () => {
  assert.equal(applySyncOffsetMs(5000, 350), 5350);
  assert.equal(applySyncOffsetMs(200, -500), 0);
});

test('clampAudioLatencyMs defaults to -150ms, clamps to -1500..+1500, and combines with per-song offset', () => {
  assert.equal(clampAudioLatencyMs(undefined), -150);
  assert.equal(clampAudioLatencyMs(Number.NaN), -150);
  assert.equal(clampAudioLatencyMs(-2500), -1500);
  assert.equal(clampAudioLatencyMs(2500), 1500);
  assert.equal(clampAudioLatencyMs(-300), -300);

  const combined = clampAudioLatencyMs(-150) + clampSyncOffsetMs(50);
  assert.equal(applySyncOffsetMs(10000, combined), 9900);
});

test('togglePinnedStyle pins and unpins styles uniquely', () => {
  const p1 = togglePinnedStyle(['big_words', 'ship'], 'branches');
  assert.deepEqual(p1, ['big_words', 'ship', 'branches']);

  const p2 = togglePinnedStyle(p1, 'ship');
  assert.deepEqual(p2, ['big_words', 'branches']);
});

test('computeDiagnosticChecklist produces accurate player, metadata, lyrics, and audio statuses', () => {
  const full = computeDiagnosticChecklist({
    playerConnected: true,
    mprisPlayerName: 'org.mpris.MediaPlayer2.spotify',
    trackTitle: 'Starlight',
    trackArtist: 'Muse',
    lyricsSyncMode: 'word_sync',
    audioCaptureActive: true,
  });

  assert.equal(full.overallOk, true);
  assert.equal(full.items.length, 4);
  assert.equal(full.items[0].ok, true);
  assert.match(full.items[0].detail, /spotify/i);
  assert.equal(full.items[1].ok, true);
  assert.match(full.items[1].detail, /Muse.*Starlight/);
  assert.equal(full.items[2].ok, true);
  assert.equal(full.items[2].badge, 'Word-level');
  assert.equal(full.items[3].ok, true);

  const degraded = computeDiagnosticChecklist({
    playerConnected: false,
    mprisPlayerName: '',
    trackTitle: '',
    trackArtist: '',
    lyricsSyncMode: 'none',
    audioCaptureActive: false,
  });
  assert.equal(degraded.overallOk, false);
  assert.equal(degraded.items[2].badge, 'None');
});
