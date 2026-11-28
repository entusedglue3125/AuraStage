export type CanvasViewMode = 'lyrics' | 'stage' | 'island' | 'preview';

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
  if (raw === 'stage' || raw === 'background') return 'stage';
  return 'stage';
}

export function getOverlayVisibility(
  viewMode: CanvasViewMode,
  settings: OverlayLayerSettings,
  isPlaying: boolean,
  screenLocked: boolean,
): OverlayVisibility {
  const active = isPlaying && !screenLocked;
  if (viewMode === 'lyrics') {
    return {
      renderLyrics: active && settings.lyricsOverlayEnabled !== false,
      renderStageBackground: false,
      renderBeatRim: false,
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

export function shouldTickAnimation(input: AnimationActivityInput): boolean {
  if (input.documentHidden || input.screenLocked) {
    return false;
  }
  if (input.isPreview) {
    return true;
  }
  return Boolean(input.playing);
}
