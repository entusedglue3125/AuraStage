export type CanvasViewMode = 'lyrics' | 'stage' | 'island' | 'preview' | 'edge' | 'standby';

export interface OverlayLayerSettings {
  lyricsOverlayEnabled?: boolean;
  edgeGlowEnabled?: boolean;
  stageModeEnabled?: boolean;
  standbyModeEnabled?: boolean;
}

export interface OverlayVisibility {
  renderLyrics: boolean;
  renderStageBackground: boolean;
  renderBeatRim: boolean;
  renderStandby: boolean;
}

export interface AnimationActivityInput {
  playing: boolean;
  screenLocked: boolean;
  documentHidden: boolean;
  isPreview: boolean;
}

export function resolveCanvasMode(search: string): CanvasViewMode {
  const params = new URLSearchParams(search || '');
  const raw = params.get('view');
  if (raw === 'lyrics') return 'lyrics';
  if (raw === 'island') return 'island';
  if (raw === 'preview') return 'preview';
  if (raw === 'edge') return 'edge';
  if (raw === 'standby') return 'standby';
  if (raw === 'stage' || raw === 'background') return 'stage';
  return 'stage';
}

export function getOverlayVisibility(
  viewMode: CanvasViewMode,
  settings: OverlayLayerSettings,
  isPlaying: boolean,
  screenLocked: boolean,
  lyricsEditMode = false,
): OverlayVisibility {
  const active = isPlaying && !screenLocked;
  if (viewMode === 'standby') {
    return {
      renderLyrics: false,
      renderStageBackground: false,
      renderBeatRim: false,
      renderStandby: !screenLocked && Boolean(settings.standbyModeEnabled),
    };
  }
  if (viewMode === 'lyrics') {
    return {
      renderLyrics:
        !screenLocked &&
        !settings.standbyModeEnabled &&
        settings.lyricsOverlayEnabled !== false &&
        (active || Boolean(lyricsEditMode)),
      renderStageBackground: false,
      renderBeatRim: false,
      renderStandby: false,
    };
  }
  if (viewMode === 'edge') {
    return {
      renderLyrics: false,
      renderStageBackground: false,
      renderBeatRim: !screenLocked && settings.edgeGlowEnabled !== false,
      renderStandby: false,
    };
  }
  if (viewMode === 'stage') {
    return {
      renderLyrics: false,
      renderStageBackground: Boolean(settings.stageModeEnabled),
      renderBeatRim: false,
      renderStandby: false,
    };
  }
  if (viewMode === 'preview') {
    return {
      renderLyrics: true,
      renderStageBackground: false,
      renderBeatRim: false,
      renderStandby: Boolean(settings.standbyModeEnabled),
    };
  }
  return {
    renderLyrics: false,
    renderStageBackground: false,
    renderBeatRim: false,
    renderStandby: false,
  };
}

export function getNowPlayingWindowDimensions(
  widgetStyle: string | undefined,
  islandMode: 'compact' | 'expanded' | 'settings',
): { width: number; height: number } {
  if (islandMode === 'settings') {
    return { width: 540, height: 640 };
  }
  if (widgetStyle === 'top_island') {
    return islandMode === 'expanded' ? { width: 480, height: 350 } : { width: 360, height: 112 };
  }
  if (widgetStyle === 'minimal_pill') {
    return { width: 680, height: 116 };
  }
  if (widgetStyle === 'vinyl_corner') {
    return { width: 400, height: 150 };
  }
  return { width: 360, height: 112 };
}

export function shouldTickAnimation(input: AnimationActivityInput): boolean {
  if (input.documentHidden || input.screenLocked) {
    return false;
  }
  if (input.isPreview) {
    return true;
  }
  return Boolean(input.playing);
}
