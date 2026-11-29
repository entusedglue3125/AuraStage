export type CanvasViewMode = 'lyrics' | 'stage' | 'island' | 'preview' | 'edge';

export interface OverlayLayerSettings {
  lyricsOverlayEnabled?: boolean;
  edgeGlowEnabled?: boolean;
  stageModeEnabled?: boolean;
}

export interface OverlayVisibility {
  renderLyrics: boolean;
  renderStageBackground: boolean;
  renderBeatRim: boolean;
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
  if (viewMode === 'lyrics') {
    return {
      renderLyrics:
        !screenLocked &&
        settings.lyricsOverlayEnabled !== false &&
        (active || Boolean(lyricsEditMode)),
      renderStageBackground: false,
      renderBeatRim: false,
    };
  }
  if (viewMode === 'edge') {
    return {
      renderLyrics: false,
      renderStageBackground: false,
      renderBeatRim: !screenLocked && settings.edgeGlowEnabled !== false,
    };
  }
  if (viewMode === 'stage') {
    return {
      renderLyrics: false,
      renderStageBackground: Boolean(settings.stageModeEnabled),
      renderBeatRim: false,
    };
  }
  if (viewMode === 'preview') {
    return {
      renderLyrics: true,
      renderStageBackground: false,
      renderBeatRim: false,
    };
  }
  return {
    renderLyrics: false,
    renderStageBackground: false,
    renderBeatRim: false,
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
    return islandMode === 'expanded' ? { width: 480, height: 350 } : { width: 320, height: 76 };
  }
  if (widgetStyle === 'minimal_pill') {
    return { width: 640, height: 78 };
  }
  if (widgetStyle === 'vinyl_corner') {
    return { width: 360, height: 114 };
  }
  return { width: 320, height: 76 };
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
