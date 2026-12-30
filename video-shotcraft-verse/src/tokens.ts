// Direction A — Obsidian Stage & Liquid Glass (native Verse v1.3.0 tokens)
export const TOKENS = {
  bg: '#09090b',
  bgDeep: '#050507',
  surface: '#0d0e12',
  surfaceElevated: '#13151b',
  glass: 'rgba(18, 20, 26, 0.72)',
  glassBorder: 'rgba(255, 255, 255, 0.14)',
  glassRim: 'rgba(255, 255, 255, 0.08)',
  ink: '#f6f7f9',
  inkMuted: '#a1a1aa',
  inkSubtle: '#71717a',
  accent: '#ff5500',
  accent2: '#ec4899',
  accentSoft: 'rgba(255, 85, 0, 0.18)',
  accent2Soft: 'rgba(236, 72, 153, 0.18)',
  fontDisplay: '"Outfit", "Inter", system-ui, -apple-system, sans-serif',
  fontSans: '"Inter", system-ui, -apple-system, sans-serif',
  fontMono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
} as const;

export const clampOpt = {
  extrapolateLeft: 'clamp' as const,
  extrapolateRight: 'clamp' as const,
};
