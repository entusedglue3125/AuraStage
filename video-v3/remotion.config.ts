import { Config } from '@remotion/cli/config';

/**
 * Pure-2D Remotion render configuration for Verse v3.
 *
 * Host notes:
 * - 16 GB laptop: keep concurrency pinned to 1 to prevent Chromium OOM spikes.
 * - Verified local headless shell:
 *   ~/.cache/hyperframes/chrome/chrome-headless-shell/linux-158.0.8127.107/chrome-headless-shell-linux64/chrome-headless-shell
 *   Pass --browser-executable="<path>" when invoking remotion render/still offline.
 */
Config.setConcurrency(1);
Config.setVideoImageFormat('png');
Config.setOverwriteOutput(true);
Config.setPixelFormat('yuv420p');
Config.setChromiumOpenGlRenderer('swangle');
