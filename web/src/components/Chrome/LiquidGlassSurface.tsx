import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ipcService } from '../../services/ipc';
import { WebGLLiquidGlassRenderer } from './WebGLLiquidGlass';

export interface LiquidGlassSurfaceProps {
  children: React.ReactNode;
  enabled?: boolean;
  /** 'standalone' uses higher-density smoked glass over transparent desktop windows; 'stage' refracts DOM backdrop */
  variant?: 'standalone' | 'stage';
  cornerRadius?: number;
  displacementScale?: number;
  blurAmount?: number;
  saturation?: number;
  aberrationIntensity?: number;
  elasticity?: number;
  mode?: 'standard' | 'polar' | 'prominent' | 'shader';
  overLight?: boolean;
  /** Optional inner translucent tint so foreground text remains legible */
  tintColor?: string;
  tintStrength?: number;
  backdropBrightness?: number;
  /** 'liquid' enables gnome-liquid-glass superellipse + Snell's law optical shader */
  glassStyle?: 'standard' | 'liquid';
  /** Flat top edge flush with screen bezel (disables top corner rounding/bevel/rim) */
  topFlat?: boolean;
  /** Concave top shoulder fillet radius fused into the WebGL SDF (requires topFlat) */
  shoulderPx?: number;
  /** Optional subtle translucent scrim drawn inside the unified WebGL SDF */
  scrimTopAlpha?: number;
  scrimBottomAlpha?: number;
  /** Called whenever WebGL shader readiness changes (useful for SDF-only geometry fallbacks) */
  onWebglReadyChange?: (ready: boolean) => void;
  /** Called whenever WebGL draws the unified SDF fill (backdrop refraction or Electron smoked crystal) */
  onUnifiedSdfChange?: (ready: boolean) => void;
  ior?: number;
  profileN?: number;
  displacementPx?: number;
  rimWidth?: number;
  shininess?: number;
  lightAngleDeg?: number;
  aoIntensity?: number;
  aoRadius?: number;
  contrast?: number;
  sheenIntensity?: number;
  edgeSmoothing?: number;
  maxZ?: number;
  className?: string;
  style?: React.CSSProperties;
  contentClassName?: string;
  interactive?: boolean;
  isDragging?: boolean;
  onMouseDown?: React.MouseEventHandler<HTMLDivElement>;
  onMouseEnter?: React.MouseEventHandler<HTMLDivElement>;
  onMouseLeave?: React.MouseEventHandler<HTMLDivElement>;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
}

/**
 * Checks whether the current engine is Chromium/Blink (not WebKitGTK/Safari/Firefox),
 * since SVG `filter: url(#...)` + `backdrop-filter` backdrop-refraction is Blink-only
 * and causes compositing blank-outs in WebKitGTK 6.0 / Safari.
 */
function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (document.documentElement?.dataset?.reduceMotion === '1') return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

function supportsSvgBackdropRefraction(): boolean {
  if (typeof navigator === 'undefined' || isReducedMotionPreferred()) return false;
  const ua = navigator.userAgent || '';
  const isChromium = /Chrome\/|Chromium\/|Edg\//.test(ua);
  return isChromium;
}

/**
 * Normal-flow Liquid Glass surface compatible with both WebKitGTK 6.0 and Chromium:
 * - Never collapses intrinsic flex/pill containers (`children` stay in normal flow!).
 * - Zero global `window.resize` storms and zero `mousemove` React re-renders.
 * - Uses rAF CSS custom properties (`--lg-x`, `--lg-y`, `--lg-angle`) for smooth 60/120fps liquid sheen.
 * - Applies Blink SVG edge-refraction filter only when supported (Chromium), using clean Fresnel + blur everywhere.
 */
export const LiquidGlassSurface: React.FC<LiquidGlassSurfaceProps> = ({
  children,
  enabled = true,
  variant = 'stage',
  cornerRadius = 24,
  displacementScale = 44,
  blurAmount = 0.12,
  saturation = 150,
  elasticity = 0.06,
  overLight = false,
  tintColor,
  tintStrength = 0.08,
  backdropBrightness = 0.0,
  glassStyle = 'standard',
  topFlat = false,
  shoulderPx = 0,
  scrimTopAlpha = 0,
  scrimBottomAlpha = 0,
  onWebglReadyChange,
  onUnifiedSdfChange,
  ior,
  profileN,
  displacementPx,
  rimWidth,
  shininess,
  lightAngleDeg,
  aoIntensity,
  aoRadius,
  contrast,
  sheenIntensity,
  edgeSmoothing,
  maxZ,
  className = '',
  style,
  contentClassName = 'w-full h-full',
  interactive = false,
  isDragging = false,
  onMouseDown,
  onMouseEnter,
  onMouseLeave,
  onClick,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glRendererRef = useRef<WebGLLiquidGlassRenderer | null>(null);
  const glRenderFnRef = useRef<(() => void) | null>(null);
  const pointerStateRef = useRef({
    x: 0.5,
    y: 0.25,
    targetX: 0.5,
    targetY: 0.25,
    hover: 0,
    targetHover: 0,
  });
  const rectRef = useRef<{ left: number; top: number; width: number; height: number }>({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  });
  const filterUid = useId().replace(/:/g, '');
  const canSvgRefract = enabled && supportsSvgBackdropRefraction();
  const isElectronHost =
    typeof navigator !== 'undefined' && /\bElectron\//i.test(navigator.userAgent || '');
  const isWindowsHost =
    typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent || '') && !isElectronHost;
  const isWindowsIslandWindow =
    isWindowsHost &&
    (variant === 'standalone' ||
      (typeof window !== 'undefined' && /[?&]view=island(?:&|$)/.test(window.location.search)));
  const isLiquidStyle = glassStyle === 'liquid';
  const isElectronStandaloneLiquid = isElectronHost && variant === 'standalone' && isLiquidStyle;
  const isStandaloneGlass = enabled && variant === 'standalone' && !tintColor && !isWindowsHost && !isElectronHost;
  const useWebGLGlass = enabled && !isReducedMotionPreferred() && !isWindowsIslandWindow && (!tintColor);
  const [backdropVersion, setBackdropVersion] = useState(0);
  const [screenBackdropVersion, setScreenBackdropVersion] = useState(0);
  const [postDragSeq, setPostDragSeq] = useState(0);
  const wasDraggingRef = useRef(false);
  const isDraggingRef = useRef(isDragging);
  isDraggingRef.current = isDragging;
  const preferScreenRef = useRef(false);
  const screenRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const windowPosRef = useRef<{ x: number; y: number } | null>(ipcService.getCurrentWindowPos());
  const renderParamsRef = useRef({
    cornerRadius,
    blurAmount,
    saturation,
    tintStrength,
    backdropBrightness,
    glassStyle,
    topFlat,
    shoulderPx,
    scrimTopAlpha,
    scrimBottomAlpha,
    ior,
    profileN,
    displacementPx,
    rimWidth,
    shininess,
    lightAngleDeg,
    aoIntensity,
    aoRadius,
    contrast,
    sheenIntensity,
    edgeSmoothing,
    maxZ,
    isElectronHost,
    variant,
  });
  renderParamsRef.current = {
    cornerRadius,
    blurAmount,
    saturation,
    tintStrength,
    backdropBrightness,
    glassStyle,
    topFlat,
    shoulderPx,
    scrimTopAlpha,
    scrimBottomAlpha,
    ior,
    profileN,
    displacementPx,
    rimWidth,
    shininess,
    lightAngleDeg,
    aoIntensity,
    aoRadius,
    contrast,
    sheenIntensity,
    edgeSmoothing,
    maxZ,
    isElectronHost,
    variant,
  };
  const [displayedBackdropUrl, setDisplayedBackdropUrl] = useState<string | undefined>(undefined);
  const [webglHasBackdrop, setWebglHasBackdrop] = useState(false);
  const [webglHasScreenBackdrop, setWebglHasScreenBackdrop] = useState(false);
  const [webglReady, setWebglReady] = useState(false);
  const [backdropRect, setBackdropRect] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const webglDrawsUnifiedFill =
    webglReady && (webglHasBackdrop || webglHasScreenBackdrop || isElectronStandaloneLiquid);

  useEffect(() => {
    onWebglReadyChange?.(webglReady);
  }, [webglReady, onWebglReadyChange]);

  useEffect(() => {
    onUnifiedSdfChange?.(webglDrawsUnifiedFill);
  }, [webglDrawsUnifiedFill, onUnifiedSdfChange]);

  useEffect(() => {
    if (!isStandaloneGlass) return;
    const unsubBackdrop = ipcService.onBackdropChange(v => setBackdropVersion(v));
    const unsubScreen = ipcService.onScreenBackdropChange(v => setScreenBackdropVersion(v));
    const unsubPos = ipcService.onWindowPosChange(pos => {
      windowPosRef.current = pos;
      if (isDraggingRef.current || preferScreenRef.current) {
        glRenderFnRef.current?.();
      }
    });
    return () => {
      unsubBackdrop();
      unsubScreen();
      unsubPos();
    };
  }, [isStandaloneGlass]);

  const bridgeOrigin =
    typeof window !== 'undefined' &&
    window.location.hostname === '127.0.0.1' &&
    window.location.port
      ? window.location.origin
      : 'http://127.0.0.1:8765';
  const rawParam = useWebGLGlass ? 'mode=raw&' : '';

  const loadScreenSnapshot = (signal?: AbortSignal) => {
    const url = `${bridgeOrigin}/api/backdrop?mode=screen&v=${screenBackdropVersion}`;
    fetch(url, { signal })
      .then(async res => {
        if (!res.ok) return;
        const metaHeader = res.headers.get('X-Backdrop-Meta');
        if (metaHeader) {
          try {
            const meta = JSON.parse(metaHeader);
            if (typeof meta.screenX === 'number' && typeof meta.screenW === 'number') {
              screenRectRef.current = {
                x: meta.screenX,
                y: meta.screenY,
                w: meta.screenW,
                h: meta.screenH,
              };
            }
            if (!windowPosRef.current && typeof meta.winX === 'number' && typeof meta.winY === 'number') {
              windowPosRef.current = { x: meta.winX, y: meta.winY };
            }
          } catch {}
        }
        const blob = await res.blob();
        if (signal?.aborted) return;
        const objUrl = URL.createObjectURL(blob);
        const loader = new window.Image();
        loader.onload = () => {
          URL.revokeObjectURL(objUrl);
          if (signal?.aborted) return;
          const renderer = glRendererRef.current;
          if (renderer && renderer.isReady() && renderer.uploadScreenImage(loader)) {
            setWebglHasScreenBackdrop(true);
            glRenderFnRef.current?.();
          }
        };
        loader.onerror = () => URL.revokeObjectURL(objUrl);
        loader.src = objUrl;
      })
      .catch(() => {});
  };

  // Preload monitor-wide backdrop whenever screenBackdropVersion advances (0ms ready when drag begins)
  useEffect(() => {
    if (!isStandaloneGlass || !useWebGLGlass) return;
    const ctrl = new AbortController();
    loadScreenSnapshot(ctrl.signal);
    return () => ctrl.abort();
  }, [isStandaloneGlass, useWebGLGlass, screenBackdropVersion, bridgeOrigin]);

  // Zero-HTTP-roundtrip GPU screen-crop during drag: only refreshes once on drag start if needed, then renders at 120Hz from __verseWindowPos
  useEffect(() => {
    if (!isStandaloneGlass) {
      wasDraggingRef.current = false;
      preferScreenRef.current = false;
      return;
    }
    if (!isDragging) {
      if (wasDraggingRef.current) {
        wasDraggingRef.current = false;
        setPostDragSeq(s => s + 1);
        const settleId = window.setTimeout(() => setPostDragSeq(s => s + 1), 65);
        return () => window.clearTimeout(settleId);
      }
      return;
    }

    wasDraggingRef.current = true;
    preferScreenRef.current = true;
    glRenderFnRef.current?.();

    const renderer = glRendererRef.current;
    if (renderer && renderer.hasScreenBackdrop()) {
      return;
    }
    const ctrl = new AbortController();
    loadScreenSnapshot(ctrl.signal);
    return () => ctrl.abort();
  }, [isStandaloneGlass, isDragging, bridgeOrigin]);

  const targetBackdropUrl =
    isStandaloneGlass && !isDragging
      ? `${bridgeOrigin}/api/backdrop?${rawParam}v=${backdropVersion}${postDragSeq > 0 ? `&p=${postDragSeq}` : ''}`
      : undefined;

  // Preload next idle backdrop offscreen before swapping CSS/WebGL texture so WebKitGTK never flashes transparent
  useEffect(() => {
    if (!targetBackdropUrl) {
      if (!isStandaloneGlass) {
        setDisplayedBackdropUrl(undefined);
        setWebglHasBackdrop(false);
      }
      return;
    }
    let cancelled = false;
    const loader = new window.Image();
    loader.crossOrigin = 'anonymous';
    loader.onload = () => {
      if (cancelled) return;
      const renderer = glRendererRef.current;
      if (renderer && renderer.isReady()) {
        if (renderer.uploadBackdropImage(loader)) {
          setWebglHasBackdrop(true);
          if (!isDraggingRef.current) {
            preferScreenRef.current = false;
          }
          glRenderFnRef.current?.();
        }
      }
      setDisplayedBackdropUrl(targetBackdropUrl);
    };
    loader.src = targetBackdropUrl;
    return () => {
      cancelled = true;
    };
  }, [targetBackdropUrl]);

  // Initialize & drive WebGL Liquid Glass shader + FBO blur pipeline
  useEffect(() => {
    if (!useWebGLGlass) {
      setWebglReady(false);
      setWebglHasBackdrop(false);
      return;
    }
    const canvas = glCanvasRef.current;
    if (!canvas) return;
    const renderer = new WebGLLiquidGlassRenderer(canvas);
    if (!renderer.isReady()) {
      renderer.destroy();
      setWebglReady(false);
      return;
    }
    glRendererRef.current = renderer;
    setWebglReady(true);

    let rafId: number | null = null;
    let lastW = 0;
    let lastH = 0;
    let morphUntilMs = 0;
    const renderFrame = () => {
      rafId = null;
      const el = hostRef.current;
      if (!el || !glRendererRef.current) return;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const nowMs = performance.now();
      if (Math.abs(r.width - lastW) > 0.25 || Math.abs(r.height - lastH) > 0.25) {
        lastW = r.width;
        lastH = r.height;
        morphUntilMs = nowMs + 420;
      }
      rectRef.current = { left: r.left, top: r.top, width: r.width, height: r.height };

      const ps = pointerStateRef.current;
      ps.x += (ps.targetX - ps.x) * 0.42;
      ps.y += (ps.targetY - ps.y) * 0.42;
      ps.hover += (ps.targetHover - ps.hover) * 0.36;

      const rp = renderParamsRef.current;
      const minHalf = Math.min(r.width, r.height) * 0.5;
      const effectiveRadius = Math.min(rp.cornerRadius, minHalf);
      const isElectronPill = rp.isElectronHost && rp.variant === 'standalone';
      const isLiquid = rp.glassStyle === 'liquid';
      const isElectronLiquidBody = isElectronPill && isLiquid;
      const rendererInstance = glRendererRef.current;
      const sr = screenRectRef.current;
      const wp = windowPosRef.current;
      const useScreen = Boolean(
        isStandaloneGlass &&
          preferScreenRef.current &&
          rendererInstance.hasScreenBackdrop() &&
          sr &&
          wp,
      );

      rendererInstance.render({
        width: r.width,
        height: r.height,
        dpr: typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1,
        cornerRadius: effectiveRadius,
        blurAmount: rp.blurAmount,
        refraction: 0.62,
        chromAberration: isLiquid ? 0.08 : isElectronPill ? 0.08 : 0.06,
        edgeHighlight: isLiquid ? 0.90 : isElectronPill ? 0.58 : 0.40,
        specular: isLiquid ? 1.15 : isElectronPill ? 0.48 : 0.34,
        fresnel: isLiquid ? 0.92 : isElectronPill ? 0.84 : 0.68,
        saturation: Math.max(0.20, (rp.saturation - 100) / 100),
        brightness: rp.backdropBrightness,
        tintStrength: rp.tintStrength,
        zRadius: Math.min(11, Math.max(5, effectiveRadius * 0.62)),
        pointerX: ps.x,
        pointerY: ps.y,
        hoverBoost: ps.hover,
        hasBackdrop: isStandaloneGlass,
        preferScreenBackdrop: useScreen,
        glassStyle: rp.glassStyle,
        topFlat: rp.topFlat,
        shoulderPx: rp.shoulderPx,
        scrimTopAlpha: rp.scrimTopAlpha,
        scrimBottomAlpha: rp.scrimBottomAlpha,
        bodyFillAlpha: isElectronLiquidBody ? 0.72 : 0,
        ior: rp.ior,
        profileN: rp.profileN,
        displacementPx: rp.displacementPx,
        rimWidth: rp.rimWidth,
        shininess: rp.shininess,
        lightAngleDeg: rp.lightAngleDeg,
        aoIntensity: rp.aoIntensity,
        aoRadius: rp.aoRadius,
        contrast: rp.contrast,
        sheenIntensity: rp.sheenIntensity,
        edgeSmoothing: rp.edgeSmoothing,
        maxZ: rp.maxZ,
        panelRect: useScreen && sr && wp
          ? { left: wp.x + r.left - sr.x, top: wp.y + r.top - sr.y, width: r.width, height: r.height }
          : { left: r.left, top: r.top, width: r.width, height: r.height },
        viewportSize: useScreen && sr
          ? { width: sr.w, height: sr.h }
          : {
              width: typeof window !== 'undefined' ? window.innerWidth || r.width : r.width,
              height: typeof window !== 'undefined' ? window.innerHeight || r.height : r.height,
            },
      });

      const settled =
        nowMs >= morphUntilMs &&
        Math.abs(ps.targetX - ps.x) < 0.003 &&
        Math.abs(ps.targetY - ps.y) < 0.003 &&
        Math.abs(ps.targetHover - ps.hover) < 0.005;
      if (!settled) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const scheduleRender = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };
    glRenderFnRef.current = scheduleRender;

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleRender) : null;
    if (ro && hostRef.current) ro.observe(hostRef.current);
    window.addEventListener('resize', scheduleRender);
    scheduleRender();

    return () => {
      glRenderFnRef.current = null;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', scheduleRender);
      renderer.destroy();
      glRendererRef.current = null;
      setWebglReady(false);
      setWebglHasScreenBackdrop(false);
    };
  }, [useWebGLGlass, isStandaloneGlass]);

  // Repaint existing WebGL context cleanly when optical props animate (no context teardown/flicker)
  useEffect(() => {
    glRenderFnRef.current?.();
  }, [
    cornerRadius,
    blurAmount,
    saturation,
    tintStrength,
    backdropBrightness,
    glassStyle,
    topFlat,
    shoulderPx,
    scrimTopAlpha,
    scrimBottomAlpha,
    ior,
    profileN,
    displacementPx,
    rimWidth,
    shininess,
    lightAngleDeg,
    aoIntensity,
    aoRadius,
    contrast,
    sheenIntensity,
    edgeSmoothing,
    maxZ,
    isElectronStandaloneLiquid,
  ]);

  useLayoutEffect(() => {
    // WebGL unified SDF paints directly from live bounding rect inside rAF with zero React re-renders.
    if (!isStandaloneGlass || webglDrawsUnifiedFill) return;
    const measure = () => {
      const el = hostRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setBackdropRect(prev =>
        Math.abs(prev.left - r.left) < 0.5 && Math.abs(prev.top - r.top) < 0.5
          ? prev
          : { left: r.left, top: r.top },
      );
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && hostRef.current) ro.observe(hostRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [isStandaloneGlass, backdropVersion, webglDrawsUnifiedFill]);

  useEffect(() => {
    if (!enabled || isReducedMotionPreferred()) return;
    const el = hostRef.current;
    if (!el) return;

    let rafId: number | null = null;
    let pendingEvent: MouseEvent | null = null;

    const applyCssPointer = () => {
      rafId = null;
      const ev = pendingEvent;
      if (!ev || !hostRef.current) return;
      const cached = rectRef.current;
      const rect = cached.width > 0 && cached.height > 0 ? cached : hostRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const relX = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const relY = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
      const angle = Math.round(115 + (relX - 0.5) * 60 + (relY - 0.5) * 30);

      hostRef.current.style.setProperty('--lg-x', `${(relX * 100).toFixed(1)}%`);
      hostRef.current.style.setProperty('--lg-y', `${(relY * 100).toFixed(1)}%`);
      hostRef.current.style.setProperty('--lg-angle', `${angle}deg`);
    };

    const handleMove = (e: MouseEvent) => {
      pendingEvent = e;
      const cached = rectRef.current;
      const rect =
        cached.width > 0 && cached.height > 0
          ? cached
          : hostRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        pointerStateRef.current.targetX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        pointerStateRef.current.targetY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        pointerStateRef.current.targetHover = 1;
        glRenderFnRef.current?.();
      }
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyCssPointer);
      }
    };

    const handleLeave = () => {
      pendingEvent = null;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (hostRef.current) {
        hostRef.current.style.setProperty('--lg-x', '50%');
        hostRef.current.style.setProperty('--lg-y', '18%');
        hostRef.current.style.setProperty('--lg-angle', '135deg');
      }
      pointerStateRef.current.targetX = 0.5;
      pointerStateRef.current.targetY = 0.25;
      pointerStateRef.current.targetHover = 0;
      glRenderFnRef.current?.();
    };

    el.addEventListener('mousemove', handleMove, { passive: true });
    el.addEventListener('mouseleave', handleLeave, { passive: true });
    return () => {
      el.removeEventListener('mousemove', handleMove);
      el.removeEventListener('mouseleave', handleLeave);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [enabled, elasticity]);

  if (!enabled) {
    return (
      <div
        ref={hostRef}
        onMouseDown={onMouseDown}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onClick={onClick}
        className={className}
        style={style}
      >
        <div
          className={contentClassName}
          style={{ borderRadius: `${cornerRadius}px` }}
        >
          {children}
        </div>
      </div>
    );
  }

  const blurPx = Math.round((overLight ? 10 : isLiquidStyle ? 9 : 7) + blurAmount * 36);
  const backdropCss = isWindowsIslandWindow
    ? undefined
    : isLiquidStyle
    ? `blur(${blurPx}px) saturate(${Math.max(175, saturation)}%) contrast(105%) brightness(104%)`
    : `blur(${blurPx}px) saturate(${Math.max(155, saturation)}%) brightness(102%)`;
  const defaultTint = isWindowsIslandWindow
    ? 'linear-gradient(155deg, rgb(24, 28, 40) 0%, rgb(15, 18, 28) 55%, rgb(28, 34, 48) 100%)'
    : isElectronHost && variant === 'standalone'
    ? 'linear-gradient(155deg, rgba(28, 34, 52, 0.34) 0%, rgba(12, 16, 26, 0.44) 55%, rgba(36, 44, 66, 0.28) 100%)'
    : isLiquidStyle
    ? 'linear-gradient(165deg, rgba(255, 255, 255, 0.11) 0%, rgba(18, 24, 38, 0.08) 52%, rgba(255, 255, 255, 0.06) 100%)'
    : 'linear-gradient(155deg, rgba(255, 255, 255, 0.09) 0%, rgba(16, 22, 32, 0.04) 50%, rgba(255, 255, 255, 0.05) 100%)';
  const resolvedTint = isWindowsIslandWindow && tintColor
    ? 'linear-gradient(155deg, rgb(20, 22, 32) 0%, rgb(13, 15, 22) 100%)'
    : tintColor || defaultTint;

  const hasCustomPosition =
    /\b(fixed|absolute|sticky)\b/.test(className) ||
    Boolean(style?.position && style.position !== 'relative');

  const interactiveScaleClass =
    interactive || Boolean(onClick)
      ? 'active:scale-[0.985] transition-transform duration-150 ease-out'
      : '';

  const omitOuterShadow = isWindowsIslandWindow;
  const backdropUrl = displayedBackdropUrl;

  return (
    <div
      ref={hostRef}
      onMouseDown={onMouseDown}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={onClick}
      className={`aura-liquid-glass ${hasCustomPosition ? '' : 'relative'} ${interactiveScaleClass} ${className}`}
      style={{
        borderRadius:
          shoulderPx > 0 && topFlat && webglDrawsUnifiedFill
            ? '0px'
            : topFlat
            ? `0px 0px ${cornerRadius}px ${cornerRadius}px`
            : `${cornerRadius}px`,
        border: style?.border || (!tintColor && !webglReady ? '1px solid rgba(255, 255, 255, 0.54)' : undefined),
        borderTop: topFlat && !style?.borderTop ? 'none' : style?.borderTop,
        boxShadow:
          style?.boxShadow ||
          (omitOuterShadow || (shoulderPx > 0 && topFlat && webglDrawsUnifiedFill)
            ? (webglReady
                ? undefined
                : topFlat
                ? 'inset 0 -1.5px 1.5px rgba(255, 255, 255, 0.34), inset 1px 0 1px rgba(255, 255, 255, 0.24), inset -1px 0 1px rgba(255, 255, 255, 0.24)'
                : 'inset 0 1.5px 1px rgba(255, 255, 255, 0.72), inset 0 -1.5px 1.5px rgba(255, 255, 255, 0.34)')
            : webglReady
            ? '0 10px 24px -4px rgba(0, 0, 0, 0.32), 0 3px 10px -2px rgba(0, 0, 0, 0.18)'
            : topFlat
            ? '0 10px 24px -4px rgba(0, 0, 0, 0.28), 0 3px 10px -2px rgba(0, 0, 0, 0.16), inset 0 -1.5px 1.5px rgba(255, 255, 255, 0.34), inset 1px 0 1px rgba(255, 255, 255, 0.26), inset -1px 0 1px rgba(255, 255, 255, 0.26)'
            : '0 10px 24px -4px rgba(0, 0, 0, 0.28), 0 3px 10px -2px rgba(0, 0, 0, 0.16), inset 0 1.5px 1px rgba(255, 255, 255, 0.74), inset 0 -1.5px 1.5px rgba(255, 255, 255, 0.36)'),
        ...style,
      }}
    >
      {/* Optional Chromium-only subtle SVG displacement backdrop filter (skipped in liquid mode and on tinted popovers so Blink/Metal backdrop compositing never bleeds through) */}
      {canSvgRefract && !tintColor && !isWindowsIslandWindow && !isLiquidStyle && (
        <svg
          width="0"
          height="0"
          aria-hidden="true"
          className="pointer-events-none absolute w-0 h-0 overflow-hidden"
        >
          <defs>
            <filter id={`aura-lg-${filterUid}`} x="-10%" y="-10%" width="120%" height="120%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.012 0.018"
                numOctaves="2"
                seed="7"
                result="noise"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="noise"
                scale={Math.min(18, Math.max(4, displacementScale * 0.22))}
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>
        </svg>
      )}

      {/* Live WebGL Liquid Glass shader canvas (biconvex refraction, Gaussian FBO blur, chromatic aberration & Blinn-Phong specular) */}
      {useWebGLGlass && (
        <canvas
          ref={glCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full"
          style={{
            borderRadius: 'inherit',
            zIndex: 1,
          }}
        />
      )}

      {/* CSS backdrop fallback while WebGL backdrop texture initializes or when WebGL is unavailable */}
      {backdropUrl && !webglDrawsUnifiedFill && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{
            borderRadius: 'inherit',
            zIndex: 0,
            backgroundImage: `url(${backdropUrl})`,
            backgroundSize: '100vw 100vh',
            backgroundPosition: `${-backdropRect.left}px ${-backdropRect.top}px`,
            backgroundRepeat: 'no-repeat',
            filter: useWebGLGlass ? 'blur(16px)' : undefined,
          }}
        />
      )}

      {/* Optical glass backdrop & translucent body fill (clipped to corner radius) */}
      {!webglDrawsUnifiedFill && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{
            borderRadius: 'inherit',
            zIndex: 0,
            background: resolvedTint,
            backdropFilter: backdropUrl ? undefined : backdropCss,
            WebkitBackdropFilter: backdropUrl ? undefined : backdropCss,
            ...(canSvgRefract && !tintColor && !backdropUrl && !isWindowsIslandWindow && !isLiquidStyle ? { filter: `url(#aura-lg-${filterUid})` } : {}),
          }}
        />
      )}

      {/* CSS fallback sheen/rim layers when WebGL glass shader is not active */}
      {!webglReady && !tintColor && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{
            borderRadius: 'inherit',
            zIndex: 1,
            background: topFlat
              ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.04) 0%, rgba(255, 255, 255, 0.02) 48%, rgba(255, 255, 255, 0.0) 78%)'
              : 'linear-gradient(180deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.02) 42%, rgba(255, 255, 255, 0.0) 65%)',
          }}
        />
      )}

      {!webglReady && (
        <>
          <div
            aria-hidden="true"
            className="aura-liquid-sheen pointer-events-none absolute inset-0 overflow-hidden"
            style={{
              borderRadius: 'inherit',
              zIndex: 1,
            }}
          />

          <div
            aria-hidden="true"
            className="aura-liquid-rim pointer-events-none absolute inset-0 overflow-hidden"
            style={{
              borderRadius: 'inherit',
              zIndex: 2,
              ...(topFlat
                ? {
                    boxShadow:
                      'inset 1px 0 1.5px rgba(255, 255, 255, 0.36), inset 0 -1.5px 1.5px rgba(255, 255, 255, 0.34), inset -1px 0 1.5px rgba(255, 255, 255, 0.28)',
                  }
                : {}),
            }}
          />
        </>
      )}

      {/* Normal-flow content container (determines intrinsic width/height of pills & popovers!) */}
      <div
        className={`relative z-10 ${contentClassName}`}
        style={{
          borderRadius: 'inherit',
          textShadow: !tintColor ? '0 1px 2px rgba(0, 0, 0, 0.36)' : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
};
