import React, { useEffect, useId, useRef } from 'react';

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
function supportsSvgBackdropRefraction(): boolean {
  if (typeof navigator === 'undefined') return false;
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
  onMouseDown,
  onMouseEnter,
  onMouseLeave,
  onClick,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const filterUid = useId().replace(/:/g, '');
  const canSvgRefract = enabled && supportsSvgBackdropRefraction();

  useEffect(() => {
    if (!enabled) return;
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

  const blurPx = Math.round((overLight ? 14 : 8) + blurAmount * 80);
  const backdropCss = `blur(${blurPx}px) saturate(${saturation}%) contrast(106%)`;
  const defaultTint =
    variant === 'standalone'
      ? 'linear-gradient(165deg, rgba(26, 28, 38, 0.80) 0%, rgba(12, 13, 20, 0.88) 100%)'
      : 'linear-gradient(165deg, rgba(22, 24, 34, 0.56) 0%, rgba(12, 13, 20, 0.66) 100%)';

  const hasCustomPosition =
    /\b(fixed|absolute|sticky)\b/.test(className) ||
    Boolean(style?.position && style.position !== 'relative');

  const interactiveScaleClass =
    interactive || Boolean(onClick)
      ? 'active:scale-[0.985] transition-transform duration-150 ease-out'
      : '';

  const isWindowsHost =
    typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent || '');
  const omitOuterShadow = variant === 'standalone' && isWindowsHost;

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
        boxShadow:
          style?.boxShadow ||
          (omitOuterShadow
            ? 'inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 -1px 0 rgba(255, 255, 255, 0.08)'
            : '0 18px 44px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 -1px 0 rgba(255, 255, 255, 0.08)'),
        ...style,
      }}
    >
      {/* Optional Chromium-only subtle SVG displacement backdrop filter */}
      {canSvgRefract && (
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

      {/* Optical glass backdrop & translucent body fill (clipped to corner radius) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{
          borderRadius: 'inherit',
          zIndex: 0,
          background: tintColor || defaultTint,
          backdropFilter: backdropCss,
          WebkitBackdropFilter: backdropCss,
          ...(canSvgRefract ? { filter: `url(#aura-lg-${filterUid})` } : {}),
        }}
      />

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
        style={{ borderRadius: 'inherit' }}
      >
        {children}
      </div>
    </div>
  );
};
