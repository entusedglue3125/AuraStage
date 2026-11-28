/**
 * Viewport Bounds & Dynamic Camera Recentering for Spatial Lyrics (BranchesMode)
 *
 * Ensures active branch nodes and long words stay centered inside safe viewport
 * margins across both narrow portrait/split windows and ultrawide displays.
 */

export interface SafeViewportBounds {
  marginX: number;
  marginY: number;
  safeWidth: number;
  safeHeight: number;
}

export interface BranchNodePoint {
  x: number;
  y: number;
  label: string;
}

export interface BranchCameraInput {
  points: BranchNodePoint[];
  activeIdx: number;
  logicalWidth: number;
  logicalHeight: number;
  containerWidth: number;
  containerHeight: number;
}

export interface BranchCameraResult {
  cameraX: number;
  cameraY: number;
  safeScale: number;
}

export function computeSafeBranchViewportBounds(
  viewportWidth: number,
  viewportHeight: number,
): SafeViewportBounds {
  const w = Math.max(280, Number.isFinite(viewportWidth) ? viewportWidth : 1000);
  const h = Math.max(240, Number.isFinite(viewportHeight) ? viewportHeight : 520);
  const marginX = Math.round(Math.max(28, Math.min(160, w * 0.08)));
  const marginY = Math.round(Math.max(36, Math.min(110, h * 0.1)));
  return {
    marginX,
    marginY,
    safeWidth: Math.max(180, w - marginX * 2),
    safeHeight: Math.max(140, h - marginY * 2),
  };
}

/**
 * Compute smooth spring target offsets `(cameraX, cameraY)` in container pixel space
 * and an automatic `safeScale` so long words near edges never clip out of view.
 */
export function computeBranchCameraOffset(input: BranchCameraInput): BranchCameraResult {
  const { points, activeIdx, logicalWidth, logicalHeight, containerWidth, containerHeight } = input;
  if (!points || points.length === 0) {
    return { cameraX: 0, cameraY: 0, safeScale: 1 };
  }

  const clampedIdx = Math.max(0, Math.min(points.length - 1, activeIdx));
  const pt = points[clampedIdx];
  const bounds = computeSafeBranchViewportBounds(containerWidth, containerHeight);

  // Shrink cleanly on both narrow widths and short heights so botanical layout never clips
  const widthScale = bounds.safeWidth / Math.max(1, logicalWidth * 0.85);
  const heightScale = bounds.safeHeight / Math.max(1, logicalHeight * 0.86);
  const safeScale = Math.max(0.55, Math.min(1.0, widthScale, heightScale));

  const effectiveWidth = Math.min(logicalWidth * 1.06, Math.max(1, containerWidth)) * safeScale;
  const effectiveHeight = Math.min(logicalHeight, Math.max(1, containerHeight)) * safeScale;

  // Center active node gently toward viewport middle with stronger pull near horizontal edges
  const normX = pt.x / Math.max(1, logicalWidth);
  const normY = pt.y / Math.max(1, logicalHeight);
  const offsetFromCenterPxX = (normX - 0.5) * effectiveWidth;
  const offsetFromCenterPxY = (normY - 0.5) * effectiveHeight;

  // Account for word character half-width (~11px/char around active 2rem type) to prevent edge clipping
  const estimatedHalfWordPx = Math.min(220, Math.max(48, (pt.label?.length || 4) * 11));
  const maxSafeHalfX = Math.max(80, bounds.safeWidth / 2 - estimatedHalfWordPx * 0.35);

  let cameraX = -offsetFromCenterPxX * 0.52;
  // Ensure active node + word half-width stays comfortably inside [-maxSafeHalfX, +maxSafeHalfX]
  const projectedX = offsetFromCenterPxX + cameraX;
  if (projectedX > maxSafeHalfX) {
    cameraX -= projectedX - maxSafeHalfX;
  } else if (projectedX < -maxSafeHalfX) {
    cameraX += -maxSafeHalfX - projectedX;
  }

  // Clamp camera pan so we don't pan completely off the botanical stem
  const maxPanX = Math.max(120, bounds.safeWidth * 0.48);
  cameraX = Math.max(-maxPanX, Math.min(maxPanX, cameraX));

  const maxPanY = Math.max(48, bounds.safeHeight * 0.22);
  const cameraY = Math.max(-maxPanY, Math.min(maxPanY, -offsetFromCenterPxY * 0.35));

  return {
    cameraX: Math.round(cameraX * 10) / 10,
    cameraY: Math.round(cameraY * 10) / 10,
    safeScale: Math.round(safeScale * 1000) / 1000,
  };
}
