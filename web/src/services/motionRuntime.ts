/**
 * Motion Runtime Hooks (Zero-Idle-Churn rAF Spring Hooks)
 *
 * Drives smooth VSync springs for numeric values and morphing pill rectangles,
 * halting the rAF loop completely as soon as springs settle or the tab is hidden.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DEFAULT_WORD_SPRING,
  PILL_MORPH_SPRING,
  type RectBounds,
  type RectSpringState,
  type SpringConfig,
  type SpringState,
  createRectSpringState,
  createSpringState,
  stepRectSpring,
  stepSpring,
} from './springEngine';

export function useSpringValue(
  target: number,
  config: SpringConfig = DEFAULT_WORD_SPRING,
): number {
  const [value, setValue] = useState<number>(target);
  const stateRef = useRef<SpringState>(createSpringState(target));
  const targetRef = useRef<number>(target);
  const configRef = useRef<SpringConfig>(config);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  targetRef.current = target;
  configRef.current = config;

  useEffect(() => {
    const curConfig = configRef.current;
    const precision = curConfig.precision ?? 0.01;
    if (Math.abs(target - stateRef.current.value) <= precision && Math.abs(stateRef.current.velocity) <= precision * 10) {
      if (stateRef.current.value !== target) {
        stateRef.current = { value: target, velocity: 0, settled: true };
        setValue(target);
      }
      return;
    }

    if (typeof document !== 'undefined' && document.hidden) {
      stateRef.current = { value: target, velocity: 0, settled: true };
      setValue(target);
      return;
    }

    if (rafRef.current !== null) return;
    lastTsRef.current = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTsRef.current) / 1000));
      lastTsRef.current = now;
      const next = stepSpring(stateRef.current, targetRef.current, configRef.current, dtSec);
      stateRef.current = next;
      setValue(next.value);

      if (!next.settled && !(typeof document !== 'undefined' && document.hidden)) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, [target, config.stiffness, config.damping, config.mass, config.precision]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  return value;
}

export function useMorphingRect(
  targetRect: RectBounds | null,
  config: SpringConfig = PILL_MORPH_SPRING,
): RectBounds | null {
  const [rect, setRect] = useState<RectBounds | null>(targetRect);
  const stateRef = useRef<RectSpringState | null>(
    targetRect ? createRectSpringState(targetRect) : null,
  );
  const targetRef = useRef<RectBounds | null>(targetRect);
  const configRef = useRef<SpringConfig>(config);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  targetRef.current = targetRect;
  configRef.current = config;

  useEffect(() => {
    if (!targetRect) {
      stateRef.current = null;
      setRect(null);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    // First valid measurement snaps cleanly instead of flying from (0,0)
    if (!stateRef.current) {
      const init = createRectSpringState(targetRect);
      stateRef.current = init;
      setRect({ x: init.x, y: init.y, width: init.width, height: init.height });
      return;
    }

    if (typeof document !== 'undefined' && document.hidden) {
      const snapped = createRectSpringState(targetRect);
      stateRef.current = snapped;
      setRect(targetRect);
      return;
    }

    if (rafRef.current !== null) return;
    lastTsRef.current = performance.now();

    const step = (now: number) => {
      if (!targetRef.current || !stateRef.current) {
        rafRef.current = null;
        return;
      }
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTsRef.current) / 1000));
      lastTsRef.current = now;
      const next = stepRectSpring(stateRef.current, targetRef.current, configRef.current, dtSec);
      stateRef.current = next;
      setRect({ x: next.x, y: next.y, width: next.width, height: next.height });

      if (!next.settled && !(typeof document !== 'undefined' && document.hidden)) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, [
    targetRect?.x,
    targetRect?.y,
    targetRect?.width,
    targetRect?.height,
    config.stiffness,
    config.damping,
    config.mass,
    config.precision,
  ]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  return rect;
}

export interface MorphingPillOptions {
  tiltDeg: number;
  zPx?: number;
  liveScale: number;
  scaleMultiplier?: number;
  config?: SpringConfig;
}

/**
 * Zero-React-re-render GPU FLIP pill morpher.
 * Sets element width/height only when `targetRect` changes and drives all motion
 * via `translate3d(...) rotate(...) scale3d(...)` directly on the DOM node.
 */
export function useMorphingPillRef(
  elRef: React.RefObject<HTMLDivElement | null>,
  targetRect: RectBounds | null,
  opts: MorphingPillOptions,
): void {
  const {
    tiltDeg,
    zPx = 0,
    liveScale,
    scaleMultiplier = 1,
    config = PILL_MORPH_SPRING,
  } = opts;
  const stateRef = useRef<RectSpringState | null>(null);
  const targetRef = useRef<RectBounds | null>(targetRect);
  const optsRef = useRef({ tiltDeg, zPx, liveScale, scaleMultiplier, config });
  const prevGeomRef = useRef<{ opacity: string; width: string; height: string } | null>(null);
  const prevTransformRef = useRef<string>('');
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  targetRef.current = targetRect;
  optsRef.current = { tiltDeg, zPx, liveScale, scaleMultiplier, config };

  const applyGpuTransform = (cur: RectBounds, target: RectBounds) => {
    const el = elRef.current;
    if (!el) return;
    const { tiltDeg: tilt, zPx: z, liveScale: s, scaleMultiplier: mult } = optsRef.current;
    const tw = Math.max(1, target.width);
    const th = Math.max(1, target.height);
    const effectiveScale = s * mult;
    const sx = (cur.width / tw) * effectiveScale;
    const sy = (cur.height / th) * effectiveScale;
    const dx = cur.x + (cur.width - tw) * 0.5;
    const dy = cur.y + (cur.height - th) * 0.5;
    const nextTransform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, ${z}px) rotate(${tilt}deg) scale3d(${sx.toFixed(4)}, ${sy.toFixed(4)}, 1)`;
    if (nextTransform !== prevTransformRef.current) {
      prevTransformRef.current = nextTransform;
      el.style.transform = nextTransform;
    }
  };

  // Sync target box dimensions only when pill geometry actually changes
  useLayoutEffect(() => {
    const el = elRef.current;
    if (!el) return;
    if (!targetRect) {
      if (prevGeomRef.current?.opacity !== '0') {
        el.style.opacity = '0';
        prevGeomRef.current = { opacity: '0', width: prevGeomRef.current?.width ?? '', height: prevGeomRef.current?.height ?? '' };
      }
      return;
    }
    const nextW = `${targetRect.width.toFixed(1)}px`;
    const nextH = `${targetRect.height.toFixed(1)}px`;
    const prev = prevGeomRef.current;
    if (!prev || prev.opacity !== '1') {
      el.style.opacity = '1';
    }
    if (!prev || prev.width !== nextW) {
      el.style.width = nextW;
    }
    if (!prev || prev.height !== nextH) {
      el.style.height = nextH;
    }
    prevGeomRef.current = { opacity: '1', width: nextW, height: nextH };
    if (!stateRef.current) {
      stateRef.current = createRectSpringState(targetRect);
    }
    applyGpuTransform(stateRef.current, targetRect);
  }, [elRef, targetRect?.x, targetRect?.y, targetRect?.width, targetRect?.height]);

  // Apply live audio-reactive scale/tilt via transform only when spring loop is idle
  useLayoutEffect(() => {
    if (!targetRect || !stateRef.current || rafRef.current !== null) return;
    applyGpuTransform(stateRef.current, targetRect);
  }, [elRef, targetRect?.x, targetRect?.y, targetRect?.width, targetRect?.height, tiltDeg, zPx, liveScale, scaleMultiplier]);

  useEffect(() => {
    if (!targetRect) {
      stateRef.current = null;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    if (!stateRef.current) {
      const init = createRectSpringState(targetRect);
      stateRef.current = init;
      applyGpuTransform(init, targetRect);
      return;
    }

    if (typeof document !== 'undefined' && document.hidden) {
      const snapped = createRectSpringState(targetRect);
      stateRef.current = snapped;
      applyGpuTransform(snapped, targetRect);
      return;
    }

    if (rafRef.current !== null) return;
    lastTsRef.current = performance.now();

    const step = (now: number) => {
      const target = targetRef.current;
      const cur = stateRef.current;
      if (!target || !cur) {
        rafRef.current = null;
        return;
      }
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTsRef.current) / 1000));
      lastTsRef.current = now;
      const next = stepRectSpring(cur, target, optsRef.current.config, dtSec);
      stateRef.current = next;
      applyGpuTransform(next, target);

      if (!next.settled && !(typeof document !== 'undefined' && document.hidden)) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, [
    targetRect?.x,
    targetRect?.y,
    targetRect?.width,
    targetRect?.height,
    config.stiffness,
    config.damping,
    config.mass,
    config.precision,
  ]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);
}

const DEFAULT_CAMERA_SPRING: SpringConfig = {
  stiffness: 185,
  damping: 26,
  precision: 0.25,
};

/**
 * Zero-React-re-render 2D camera spring driving `translate3d(...) scale(...)` directly on a DOM node.
 */
export function useCameraSpringRef(
  elRef: React.RefObject<HTMLDivElement | null>,
  targetX: number,
  targetY: number,
  safeScale: number,
  config: SpringConfig = DEFAULT_CAMERA_SPRING,
): void {
  const stateRef = useRef<{ x: SpringState; y: SpringState } | null>(null);
  const targetRef = useRef({ x: targetX, y: targetY, scale: safeScale });
  const configRef = useRef(config);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  targetRef.current = { x: targetX, y: targetY, scale: safeScale };
  configRef.current = config;

  const applyTransform = (x: number, y: number, scale: number) => {
    const el = elRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
  };

  useLayoutEffect(() => {
    if (!stateRef.current) {
      stateRef.current = {
        x: createSpringState(targetX),
        y: createSpringState(targetY),
      };
    }
    if (rafRef.current === null) {
      applyTransform(stateRef.current.x.value, stateRef.current.y.value, safeScale);
    }
  }, [elRef, targetX, targetY, safeScale]);

  useEffect(() => {
    if (!stateRef.current) {
      stateRef.current = {
        x: createSpringState(targetX),
        y: createSpringState(targetY),
      };
      applyTransform(targetX, targetY, safeScale);
      return;
    }

    const precision = configRef.current.precision ?? 0.25;
    const dx = Math.abs(targetX - stateRef.current.x.value);
    const dy = Math.abs(targetY - stateRef.current.y.value);
    if (
      dx <= precision &&
      dy <= precision &&
      Math.abs(stateRef.current.x.velocity) <= precision * 10 &&
      Math.abs(stateRef.current.y.velocity) <= precision * 10
    ) {
      stateRef.current = {
        x: { value: targetX, velocity: 0, settled: true },
        y: { value: targetY, velocity: 0, settled: true },
      };
      applyTransform(targetX, targetY, safeScale);
      return;
    }

    if (typeof document !== 'undefined' && document.hidden) {
      stateRef.current = {
        x: { value: targetX, velocity: 0, settled: true },
        y: { value: targetY, velocity: 0, settled: true },
      };
      applyTransform(targetX, targetY, safeScale);
      return;
    }

    if (rafRef.current !== null) return;
    lastTsRef.current = performance.now();

    const step = (now: number) => {
      if (!stateRef.current) {
        rafRef.current = null;
        return;
      }
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTsRef.current) / 1000));
      lastTsRef.current = now;
      const cfg = configRef.current;
      const tgt = targetRef.current;
      const nextX = stepSpring(stateRef.current.x, tgt.x, cfg, dtSec);
      const nextY = stepSpring(stateRef.current.y, tgt.y, cfg, dtSec);
      stateRef.current = { x: nextX, y: nextY };
      applyTransform(nextX.value, nextY.value, tgt.scale);

      if ((!nextX.settled || !nextY.settled) && !(typeof document !== 'undefined' && document.hidden)) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, [targetX, targetY, safeScale, config.stiffness, config.damping, config.mass, config.precision]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);
}
