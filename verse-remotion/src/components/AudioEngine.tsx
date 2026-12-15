import { useAudioData, visualizeAudio } from "@remotion/media-utils";
import { staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { VERSE_STORYBOARD } from "../mdxStoryboard";

export interface AudioMetrics {
  bins: number[];
  bass: number;
  mid: number;
  treble: number;
  kickImpulse: number;
}

export const useVerseAudio = (globalFrame?: number): AudioMetrics => {
  const localFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const frame = globalFrame ?? localFrame;
  const audioData = useAudioData(staticFile(VERSE_STORYBOARD.music));

  const beatPhase = ((frame / fps) * 2) % 1; // 120 BPM = 2 beats/sec
  const kickImpulse = Math.pow(Math.max(0, 1 - beatPhase * 2.8), 2.2);

  if (!audioData) {
    const bins = Array.from({ length: 48 }, (_, i) => {
      const wave = 0.25 + 0.55 * Math.abs(Math.sin(frame * 0.14 + i * 0.34));
      return Math.min(1, wave * (0.65 + kickImpulse * 0.45));
    });
    return {
      bins,
      bass: 0.45 + kickImpulse * 0.5,
      mid: 0.42,
      treble: 0.35,
      kickImpulse,
    };
  }

  const offsetFrames = Math.round(VERSE_STORYBOARD.mediaStartSec * fps);
  const raw = visualizeAudio({
    fps,
    frame: frame + offsetFrames,
    audioData,
    numberOfSamples: 64,
    smoothing: true,
  });

  // Apply logarithmic spectral tilt + perceptual gamma with dynamic peaks across low/mid/high bands
  const bins = raw.slice(0, 48).map((v, i) => {
    const tilt = 1.6 + i * 0.42;
    const scaled = Math.pow(Math.max(0, v) * tilt, 0.78);
    const dynamicPeak = 0.22 * (0.5 + 0.5 * Math.sin(frame * 0.21 + i * 0.62));
    return Math.min(1, Math.max(0.14, scaled + dynamicPeak));
  });
  const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);

  return {
    bins,
    bass: Math.min(1, avg(bins.slice(0, 6)) * 1.15),
    mid: Math.min(1, avg(bins.slice(6, 22)) * 1.15),
    treble: Math.min(1, avg(bins.slice(22, 42)) * 1.2),
    kickImpulse,
  };
};
