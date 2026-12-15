import { RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP, ScrollTrigger);

export type RevealVariant = 'up' | 'header' | 'left' | 'right' | 'pop';

function getInitialOffsets(variant: string | undefined): gsap.TweenVars {
  switch (variant) {
    case 'header':
      return { opacity: 0, y: 20 };
    case 'left':
      return { opacity: 0, x: -26, y: 12 };
    case 'right':
      return { opacity: 0, x: 26, y: 12 };
    case 'pop':
      return { opacity: 0, y: 22, scale: 0.96 };
    case 'up':
    default:
      return { opacity: 0, y: 26, scale: 0.985 };
  }
}

/**
 * Animates every `[data-reveal]` block within `scopeRef` into view as the user scrolls,
 * synced with GSAP ScrollTrigger + Lenis while respecting reduced-motion preferences.
 */
export function useBlockReveal(
  scopeRef: RefObject<HTMLElement | null>,
  deps: unknown[] = []
) {
  useGSAP(
    () => {
      const scope = scopeRef.current;
      if (!scope) return;

      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const blocks = Array.from(
          scope.querySelectorAll<HTMLElement>('[data-reveal]')
        );
        if (!blocks.length) return;

        const vh = window.innerHeight || 900;
        const alreadyAbove: HTMLElement[] = [];
        const inFirstView: HTMLElement[] = [];
        const belowFold: HTMLElement[] = [];

        for (const el of blocks) {
          const rect = el.getBoundingClientRect();
          if (rect.bottom < 0) {
            alreadyAbove.push(el);
          } else if (rect.top < vh * 0.9) {
            inFirstView.push(el);
          } else {
            belowFold.push(el);
          }
        }

        if (alreadyAbove.length) {
          gsap.set(alreadyAbove, { opacity: 1, x: 0, y: 0, scale: 1, clearProps: 'transform' });
        }

        if (inFirstView.length) {
          for (const el of inFirstView) {
            gsap.set(el, getInitialOffsets(el.dataset.reveal));
          }
          gsap.to(inFirstView, {
            opacity: 1,
            x: 0,
            y: 0,
            scale: 1,
            duration: 0.65,
            stagger: 0.06,
            ease: 'power3.out',
            clearProps: 'transform',
            overwrite: 'auto',
          });
        }

        if (!belowFold.length) return;

        for (const el of belowFold) {
          gsap.set(el, getInitialOffsets(el.dataset.reveal));
        }

        const revealBatch = (batch: Element[]) => {
          gsap.to(batch, {
            opacity: 1,
            x: 0,
            y: 0,
            scale: 1,
            duration: 0.72,
            stagger: 0.075,
            ease: 'power3.out',
            clearProps: 'transform',
            overwrite: 'auto',
          });
        };

        ScrollTrigger.batch(belowFold, {
          start: 'top 92%',
          once: true,
          onEnter: revealBatch,
          onEnterBack: revealBatch,
        });
      });

      return () => mm.revert();
    },
    { scope: scopeRef, dependencies: deps, revertOnUpdate: true }
  );
}
