import React, { useEffect, useRef, useState } from 'react';
import { animate, stagger } from 'animejs';

/**
 * mix-blend-mode: difference lagging magnetic cursor dot that expands cleanly
 * over interactive controls, links, and [data-cursor] surfaces.
 */
export const DifferenceCursor: React.FC = () => {
  const dotRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const dot = dotRef.current;
    const labelEl = labelRef.current;
    if (!dot || !labelEl) return;

    const finePointer =
      window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer) return;

    let mouseX = -100;
    let mouseY = -100;
    let curX = -100;
    let curY = -100;
    let curScale = 1;
    let targetScale = 1;
    let visible = false;
    let rafId = 0;

    const onMove = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      if (!visible) {
        curX = mouseX;
        curY = mouseY;
        visible = true;
        dot.style.opacity = '1';
      }

      const target = (e.target as HTMLElement | null)?.closest(
        'a, button, [data-cursor], input, textarea, [role="tab"]'
      ) as HTMLElement | null;

      if (target) {
        const customText = target.getAttribute('data-cursor') || '';
        targetScale = customText ? 5.4 : 3.8;
        labelEl.textContent = customText;
        labelEl.style.opacity = customText ? '1' : '0';
      } else {
        targetScale = 1;
        labelEl.style.opacity = '0';
      }
    };

    const onLeave = () => {
      visible = false;
      dot.style.opacity = '0';
    };

    const tick = () => {
      curX += (mouseX - curX) * 0.2;
      curY += (mouseY - curY) * 0.2;
      curScale += (targetScale - curScale) * 0.18;
      dot.style.transform = `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0) translate(-50%, -50%) scale(${curScale.toFixed(3)})`;
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  return (
    <div
      ref={dotRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[100] hidden h-3 w-3 items-center justify-center rounded-full bg-white opacity-0 mix-blend-difference md:flex"
      style={{ willChange: 'transform, opacity' }}
    >
      <span
        ref={labelRef}
        className="font-mono text-[2.4px] font-bold uppercase tracking-[0.08em] text-black opacity-0 transition-opacity duration-150"
      />
    </div>
  );
};

/**
 * Full-screen accent curtain preloader inspired by danilodemarco.com ("ddm" sky-blue veil),
 * displaying the centered Verse monogram before sweeping cleanly offscreen.
 */
export const VerseCurtainLoader: React.FC<{ primaryColor?: string }> = ({
  primaryColor = '#38bdf8',
}) => {
  const [done, setDone] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const curtainRef = useRef<HTMLDivElement | null>(null);
  const wordRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (done) return;
    const curtain = curtainRef.current;
    const word = wordRef.current;
    if (!curtain || !word) return;

    const chars = word.querySelectorAll('[data-loader-char]');
    const animIn = animate(chars, {
      opacity: [0, 1],
      translateY: [26, 0],
      duration: 420,
      delay: stagger(45),
      ease: 'outExpo',
    });

    const timer = window.setTimeout(() => {
      animate(curtain, {
        translateY: ['0%', '-100%'],
        duration: 680,
        ease: 'inOutExpo',
        onComplete: () => setDone(true),
      });
    }, 520);

    return () => {
      animIn.pause();
      window.clearTimeout(timer);
    };
  }, [done]);

  if (done) return null;

  return (
    <div
      ref={curtainRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[90] flex flex-col items-center justify-center overflow-hidden bg-[#4d9cff] text-white"
      style={{
        background: `linear-gradient(150deg, #4f9cff 0%, ${primaryColor} 100%)`,
        willChange: 'transform',
      }}
    >
      <div
        ref={wordRef}
        className="flex items-center gap-3 text-4xl font-semibold tracking-tight sm:text-6xl"
      >
        <img
          data-loader-char
          src="./assets/icons/verse-logo.svg"
          alt=""
          className="h-10 w-10 rounded-xl opacity-0 sm:h-12 sm:w-12"
        />
        <span className="flex">
          {'verse'.split('').map((ch, idx) => (
            <span
              key={idx}
              data-loader-char
              className="inline-block opacity-0"
            >
              {ch}
            </span>
          ))}
        </span>
      </div>
      <div className="mt-3 font-mono text-[11px] uppercase tracking-[0.26em] text-white/85">
        Dynamic Island · Kinetic Audio Stage
      </div>
    </div>
  );
};

/**
 * Splitting-style dual-layer vertical character roll hover effect for nav links & CTAs.
 * Preserves clean screen-reader and selector text via .sr-only while rolling visual chars.
 */
export const RollingText: React.FC<{
  text: string;
  className?: string;
}> = ({ text, className = '' }) => {
  return (
    <span className={`group/roll inline-flex items-center overflow-hidden ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex">
        {Array.from(text).map((ch, i) => {
          const display = ch === ' ' ? '\u00A0' : ch;
          return (
            <span
              key={i}
              className="relative inline-block overflow-hidden leading-[1.15]"
            >
              <span
                className="inline-block transition-transform duration-300 ease-out group-hover/roll:-translate-y-full"
                style={{ transitionDelay: `${Math.min(i * 16, 180)}ms` }}
              >
                {display}
              </span>
              <span
                className="absolute left-0 top-full inline-block transition-transform duration-300 ease-out group-hover/roll:-translate-y-full"
                style={{ transitionDelay: `${Math.min(i * 16, 180)}ms` }}
              >
                {display}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
};
