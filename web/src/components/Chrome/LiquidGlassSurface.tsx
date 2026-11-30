import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ipcService } from '../../services/ipc';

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
  const filterUid = useId().replace(/:/g, '');
  const canSvgRefract = enabled && supportsSvgBackdropRefraction();
  const isElectronHost =
    typeof navigator !== 'undefined' && /\bElectron\//i.test(navigator.userAgent || '');
  const isWindowsHost =
    typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent || '') && !isElectronHost;
  const isStandaloneGlass = enabled && variant === 'standalone' && !tintColor && !isWindowsHost && !isElectronHost;
  const [backdropVersion, setBackdropVersion] = useState(0);
  const [dragTick, setDragTick] = useState(0);
  const [displayedBackdropUrl, setDisplayedBackdropUrl] = useState<string | undefined>(undefined);
  const [backdropRect, setBackdropRect] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useEffect(() => {
    if (!isStandaloneGlass) return;
    return ipcService.onBackdropChange(v => setBackdropVersion(v));
  }, [isStandaloneGlass]);

  useEffect(() => {
    if (!isStandaloneGlass || !isDragging) return;
    const id = window.setInterval(() => setDragTick(Date.now()), 80);
    return () => window.clearInterval(id);
  }, [isStandaloneGlass, isDragging]);

  const bridgeOrigin =
    typeof window !== 'undefined' &&
    window.location.hostname === '127.0.0.1' &&
    window.location.port
      ? window.location.origin
      : 'http://127.0.0.1:8765';
  const targetBackdropUrl = isStandaloneGlass
    ? `${bridgeOrigin}/api/backdrop?v=${backdropVersion}${isDragging ? `&d=${dragTick}` : ''}`
    : undefined;

  // Preload next backdrop offscreen before swapping CSS backgroundImage so WebKitGTK never flashes transparent
  useEffect(() => {
    if (!targetBackdropUrl) {
      setDisplayedBackdropUrl(undefined);
      return;
    }
    let cancelled = false;
    const loader = new window.Image();
    loader.onload = () => {
      if (!cancelled) {
        setDisplayedBackdropUrl(targetBackdropUrl);
      }
    };
    loader.src = targetBackdropUrl;
    return () => {
      cancelled = true;
    };
  }, [targetBackdropUrl]);

  useLayoutEffect(() => {
    if (!isStandaloneGlass) return;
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
  }, [isStandaloneGlass, backdropVersion]);

  useEffect(() => {
    if (!enabled || isReducedMotionPreferred()) return;
    const el = hostRef.current;
    if (!el) return;

    let rafId: number | null = null;
    let pendingEvent: MouseEvent | null = null;

    const applyPointer = () => {
      rafId = null;
      const ev = pendingEvent;
      if (!ev || !hostRef.current) return;
      const rect = hostRef.current.getBoundingClientRect();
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
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyPointer);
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

  const blurPx = Math.round((overLight ? 16 : 14) + blurAmount * 70);
  const isWindowsIslandWindow =
    isWindowsHost &&
    (variant === 'standalone' ||
      (typeof window !== 'undefined' && /[?&]view=island(?:&|$)/.test(window.location.search)));
  const backdropCss = isWindowsIslandWindow
    ? undefined
    : `blur(${blurPx}px) saturate(${Math.max(165, saturation)}%) brightness(106%)`;
  const defaultTint = isWindowsIslandWindow
    ? 'linear-gradient(155deg, rgb(24, 28, 40) 0%, rgb(15, 18, 28) 55%, rgb(28, 34, 48) 100%)'
    : isElectronHost && variant === 'standalone'
    ? 'linear-gradient(155deg, rgba(20, 24, 34, 0.78) 0%, rgba(11, 14, 22, 0.86) 55%, rgba(26, 32, 46, 0.74) 100%)'
    : 'linear-gradient(155deg, rgba(255, 255, 255, 0.16) 0%, rgba(16, 22, 32, 0.10) 50%, rgba(255, 255, 255, 0.10) 100%)';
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
        borderRadius: `${cornerRadius}px`,
        border: style?.border || (!tintColor ? '1px solid rgba(255, 255, 255, 0.54)' : undefined),
        boxShadow:
          style?.boxShadow ||
          (omitOuterShadow
            ? 'inset 0 1.5px 1px rgba(255, 255, 255, 0.72), inset 0 -1.5px 1.5px rgba(255, 255, 255, 0.34)'
            : '0 10px 24px -4px rgba(0, 0, 0, 0.28), 0 3px 10px -2px rgba(0, 0, 0, 0.16), inset 0 1.5px 1px rgba(255, 255, 255, 0.74), inset 0 -1.5px 1.5px rgba(255, 255, 255, 0.36)'),
        ...style,
      }}
    >
      {/* Optional Chromium-only subtle SVG displacement backdrop filter */}
      {canSvgRefract && !isWindowsIslandWindow && (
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

      {/* Live X11 desktop blurred backdrop layer for standalone desktop widgets */}
      {backdropUrl && (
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
          }}
        />
      )}

      {/* Optical glass backdrop & translucent body fill (clipped to corner radius) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{
          borderRadius: 'inherit',
          zIndex: 0,
          background: resolvedTint,
          backdropFilter: backdropUrl ? undefined : backdropCss,
          WebkitBackdropFilter: backdropUrl ? undefined : backdropCss,
          ...(canSvgRefract && !backdropUrl && !isWindowsIslandWindow ? { filter: `url(#aura-lg-${filterUid})` } : {}),
        }}
      />

      {/* Seamless top-to-middle optical sheen */}
      {!tintColor && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{
            borderRadius: 'inherit',
            zIndex: 1,
            background:
              'linear-gradient(180deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.02) 42%, rgba(255, 255, 255, 0.0) 65%)',
          }}
        />
      )}

      {/* Top optical highlight & cursor-tracking liquid sheen */}
      <div
        aria-hidden="true"
        className="aura-liquid-sheen pointer-events-none absolute inset-0 overflow-hidden"
        style={{
          borderRadius: 'inherit',
          zIndex: 1,
        }}
      />

      {/* Crisp Fresnel glass lip & angled specular top highlight */}
      <div
        aria-hidden="true"
        className="aura-liquid-rim pointer-events-none absolute inset-0 overflow-hidden"
        style={{
          borderRadius: 'inherit',
          zIndex: 2,
        }}
      />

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
