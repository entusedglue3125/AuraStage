import React, { memo, useRef } from 'react';
import gsap from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { useGSAP } from '@gsap/react';
import { ArrowUpRight } from 'lucide-react';
import { RollingText } from '@/components/ui/danilo-effects';

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText, DrawSVGPlugin, CustomEase);

interface EditorialManifestoSectionProps {
  primaryColor: string;
  onJumpToSection: (id: string) => void;
  onOpenGuide: () => void;
}

const MANIFESTO_PILLS: Array<{
  src: string;
  label: string;
  meta: string;
  action: 'styles' | 'widgets' | 'guide';
  cursor: 'VIEW' | 'OPEN';
}> = [
  {
    src: './assets/screenshots/studio_preview.png',
    label: 'Rust Studio',
    meta: 'Install & Creator',
    action: 'guide',
    cursor: 'OPEN',
  },
  {
    src: './assets/screenshots/lyrics_ship.jpg',
    label: 'Kinetic Styles',
    meta: '11 Lyric Engines',
    action: 'styles',
    cursor: 'VIEW',
  },
  {
    src: './assets/screenshots/widget_minimal_pill.png',
    label: 'Screen Widgets',
    meta: 'Desktop Modes',
    action: 'widgets',
    cursor: 'VIEW',
  },
];

const POSTER_COLUMNS = [
  {
    speed: -38,
    items: [
      {
        src: './assets/screenshots/lyrics_big_words.jpg',
        alt: 'Big Words synchronized lyric stage',
      },
      {
        src: './assets/screenshots/widget_vinyl_corner.png',
        alt: 'Vinyl corner widget mode',
      },
    ],
  },
  {
    speed: 44,
    items: [
      {
        src: './assets/screenshots/lyrics_branches.jpg',
        alt: 'Branches spline kinetic lyrics',
      },
      {
        src: './assets/screenshots/island_expanded.png',
        alt: 'Expanded Dynamic Island player',
      },
    ],
  },
  {
    speed: -30,
    items: [
      {
        src: './assets/screenshots/lyrics_terminal.jpg',
        alt: 'Codestyle terminal lyric mode',
      },
      {
        src: './assets/screenshots/lyrics_stars.jpg',
        alt: 'Stars space constellation lyrics',
      },
    ],
  },
];

export const EditorialManifestoSection: React.FC<EditorialManifestoSectionProps> = memo(
  ({ primaryColor, onJumpToSection, onOpenGuide }) => {
    const sectionRef = useRef<HTMLElement | null>(null);
    const quoteRef = useRef<HTMLParagraphElement | null>(null);
    const stampRef = useRef<HTMLButtonElement | null>(null);
    const stampRingRef = useRef<SVGCircleElement | null>(null);

    useGSAP(
      () => {
        const mm = gsap.matchMedia();
        let split: SplitText | null = null;

        mm.add('(prefers-reduced-motion: no-preference)', () => {
          const silkEase = CustomEase.create('verse-silk', '0.16, 1, 0.3, 1');

          // Horizontal opposite-direction display headline drift
          gsap.fromTo(
            '[data-manifesto-line="left"]',
            { xPercent: -4 },
            {
              xPercent: 4,
              ease: 'none',
              scrollTrigger: {
                trigger: '.editorial-headline-wrap',
                start: 'top bottom',
                end: 'bottom top',
                scrub: 0.7,
              },
            }
          );

          gsap.fromTo(
            '[data-manifesto-line="right"]',
            { xPercent: 4 },
            {
              xPercent: -4,
              ease: 'none',
              scrollTrigger: {
                trigger: '.editorial-headline-wrap',
                start: 'top bottom',
                end: 'bottom top',
                scrub: 0.7,
              },
            }
          );

          // SplitText masked word entrance on the sky-blue manifesto statement
          if (quoteRef.current) {
            split = SplitText.create(quoteRef.current, {
              type: 'lines,words',
              mask: 'words',
            });
            gsap.from(split.words, {
              yPercent: 110,
              opacity: 0,
              duration: 0.75,
              stagger: 0.025,
              ease: silkEase,
              scrollTrigger: {
                trigger: quoteRef.current,
                start: 'top 85%',
                once: true,
              },
            });
          }

          // DrawSVG ring reveal + continuous slow stamp rotation
          if (stampRingRef.current) {
            gsap.fromTo(
              stampRingRef.current,
              { drawSVG: '0% 0%' },
              {
                drawSVG: '0% 100%',
                duration: 1.1,
                ease: 'power2.out',
                scrollTrigger: {
                  trigger: stampRef.current,
                  start: 'top 90%',
                  once: true,
                },
              }
            );
          }

          if (stampRef.current) {
            gsap.to(stampRef.current, {
              rotation: 360,
              duration: 18,
              repeat: -1,
              ease: 'none',
            });
          }

          // Multi-speed vertical parallax + scroll-velocity skew via gsap.quickTo
          document.querySelectorAll<HTMLElement>('[data-parallax-col]').forEach((col) => {
            const delta = Number(col.dataset.parallaxCol || 0);
            gsap.fromTo(
              col,
              { y: -delta * 0.5 },
              {
                y: delta,
                ease: 'none',
                scrollTrigger: {
                  trigger: '.editorial-parallax-grid',
                  start: 'top bottom',
                  end: 'bottom top',
                  scrub: 0.65,
                },
              }
            );
          });

          const skewTo = gsap.quickTo('.editorial-poster-card', 'skewY', {
            duration: 0.35,
            ease: 'power3.out',
          });
          ScrollTrigger.create({
            trigger: '.editorial-parallax-grid',
            start: 'top bottom',
            end: 'bottom top',
            onUpdate: (self) => {
              const clamped = Math.max(-2.4, Math.min(2.4, self.getVelocity() / 450));
              skewTo(clamped);
            },
            onLeave: () => skewTo(0),
            onLeaveBack: () => skewTo(0),
          });
        });

        return () => {
          split?.revert();
          mm.revert();
        };
      },
      { scope: sectionRef }
    );

    return (
      <section ref={sectionRef} className="relative overflow-x-clip py-16 md:py-24">
        {/* Giant Uppercase Manifesto + Interactive Media Pills */}
        <div className="editorial-headline-wrap mx-auto max-w-[1440px] px-4 md:px-10">
          <div className="flex select-none flex-col gap-2 text-[clamp(2.1rem,6.1vw,5.6rem)] font-semibold uppercase leading-[0.95] tracking-[-0.03em] text-zinc-900 dark:text-zinc-100">
            <div
              data-manifesto-line="left"
              className="flex flex-wrap items-baseline gap-x-[0.26em] gap-y-1 sm:whitespace-nowrap"
            >
              <span>Rooted in</span>
              <span>Rust Precision</span>
            </div>

            <div
              data-manifesto-line="right"
              className="flex flex-wrap items-baseline justify-end gap-x-[0.26em] gap-y-1 text-right text-zinc-500 dark:text-zinc-400 sm:whitespace-nowrap"
            >
              <span>Built for</span>
              <span className="text-zinc-950 dark:text-white">Kinetic Sound</span>
            </div>

            <div
              data-manifesto-line="left"
              className="flex flex-wrap items-baseline gap-x-[0.26em] gap-y-1 sm:whitespace-nowrap"
            >
              <span className="text-zinc-500 dark:text-zinc-400">Live Across</span>
              <span>Every Screen</span>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3 md:mt-10">
            {MANIFESTO_PILLS.map((pill) => (
              <button
                key={pill.src}
                type="button"
                data-cursor={pill.cursor}
                onClick={() =>
                  pill.action === 'guide' ? onOpenGuide() : onJumpToSection(pill.action)
                }
                className="verse-glass-inset group inline-flex items-center gap-3 rounded-full py-1.5 pl-1.5 pr-4 text-left backdrop-blur-md transition-transform duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950/35 dark:focus-visible:ring-white/35"
              >
                <span className="h-9 w-16 shrink-0 overflow-hidden rounded-full border border-zinc-950/15 bg-zinc-950/5 dark:border-white/15 dark:bg-white/5">
                  <img
                    src={pill.src}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                  />
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                    {pill.label}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                    {pill.meta}
                  </span>
                </span>
                <ArrowUpRight
                  className="ml-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform duration-200 ease-out group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-zinc-900 dark:text-zinc-400 dark:group-hover:text-white"
                  strokeWidth={2}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Contrast Sky-Blue Manifesto Band (danilodemarco.com polarity shift) */}
        <div data-reveal="up" className="mt-16 border-y border-white/10 bg-[#4d9cff] text-zinc-950">
          <div className="mx-auto grid w-full max-w-[1360px] grid-cols-1 items-center gap-8 px-6 py-14 md:grid-cols-12 md:px-10 md:py-16">
            <div className="md:col-span-3">
              <span className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-zinc-950/80">
                Designing for Audio Motion
              </span>
            </div>

            <div className="md:col-span-6">
              <p
                ref={quoteRef}
                className="text-2xl font-medium leading-tight tracking-tight text-zinc-950 sm:text-3xl"
              >
                Software is also craft: every FFT bin, glass bezel, and syllable curve moves with intention.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  data-cursor="OPEN"
                  onClick={onOpenGuide}
                  className="inline-flex items-center gap-2 rounded-full border border-zinc-950/25 bg-zinc-950 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-zinc-900"
                >
                  <RollingText text="Install Creator" />
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex justify-start md:col-span-3 md:justify-end">
              <button
                ref={stampRef}
                type="button"
                data-cursor="VIEW"
                onClick={() => onJumpToSection('styles')}
                aria-label="Inspect 11 lyric engines"
                className="relative flex h-28 w-28 items-center justify-center rounded-full border border-zinc-950/35 bg-zinc-950/10 font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-zinc-950 transition-transform hover:scale-105"
              >
                <svg viewBox="0 0 120 120" className="h-full w-full p-1" aria-hidden="true">
                  <defs>
                    <path
                      id="verse-stamp-circle"
                      d="M 60, 60 m -44, 0 a 44,44 0 1,1 88,0 a 44,44 0 1,1 -88,0"
                    />
                  </defs>
                  <circle
                    ref={stampRingRef}
                    cx="60"
                    cy="60"
                    r="56"
                    fill="none"
                    stroke="rgba(9,9,11,0.45)"
                    strokeWidth="1.5"
                  />
                  <text className="fill-zinc-950 text-[9.5px] font-semibold uppercase tracking-[2.4px]">
                    <textPath href="#verse-stamp-circle">
                      View Lyric Engines
                    </textPath>
                  </text>
                </svg>
                <ArrowUpRight
                  className="absolute h-5 w-5 text-zinc-950"
                  strokeWidth={2}
                />
              </button>
            </div>
          </div>
        </div>

        {/* 3-Column Multi-Speed Scroll Parallax Showcase */}
        <div className="editorial-parallax-grid mx-auto mt-16 w-full max-w-[1360px] px-6 md:px-10">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {POSTER_COLUMNS.map((col, ci) => (
              <div
                key={ci}
                data-parallax-col={col.speed}
                className={`flex flex-col gap-6 ${ci === 1 ? 'md:pt-12' : ''}`}
              >
                {col.items.map((item) => (
                  <div key={item.src} data-reveal="pop">
                    <button
                      type="button"
                      data-cursor="VIEW"
                      onClick={() => onJumpToSection('styles')}
                      className="editorial-poster-card group relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-white/15 bg-[#09090b] text-left shadow-xl transition-transform duration-300 ease-out hover:-translate-y-1"
                      style={{
                        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.16), 0 18px 40px -16px ${primaryColor}33`,
                      }}
                    >
                      <img
                        src={item.src}
                        alt={item.alt}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                      />
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }
);
