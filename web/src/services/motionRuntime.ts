/**
 * Motion Runtime Hooks (Zero-Idle-Churn rAF Spring Hooks)
 *
 * Drives smooth VSync springs for numeric values and morphing pill rectangles,
 * halting the rAF loop completely as soon as springs settle or the tab is hidden.
 */
import { useEffect, useRef, useState } from 'react';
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
