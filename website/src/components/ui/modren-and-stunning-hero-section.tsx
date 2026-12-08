import * as React from "react";
import { createScope, createTimeline, stagger, svg } from "animejs";
import { ArrowRight, Play } from "lucide-react";
import { RollingText } from "@/components/ui/danilo-effects";
import { cn } from "@/lib/utils";

export interface VerseHeroAccentProps {
  primaryColor?: string;
  secondaryColor?: string;
  isPlaying?: boolean;
  onPrimaryAction?: () => void;
  onSecondaryAction?: () => void;
  onCompilePhrase?: (phrase: string) => void;
  className?: string;
}

const STAGE_PHRASES = [
  "dynamic island",
  "lumn edge glow",
  "vinyl turntable",
  "kinetic lyric stage",
  "pipewire fft tap",
  "silk dither backdrop",
];

export const Component: React.FC<VerseHeroAccentProps> = React.memo(({
  primaryColor = "#ff5500",
  secondaryColor = "#ec4899",
  isPlaying = false,
  onPrimaryAction,
  onSecondaryAction,
  onCompilePhrase,
  className,
}) => {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const underlinePathRef = React.useRef<SVGPathElement>(null);
  const typedElRef = React.useRef<HTMLElement>(null);
  const phraseIdxRef = React.useRef(0);
  const [reducedMotion, setReducedMotion] = React.useState(false);

  React.useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(media.matches);
    const updateMotion = () => setReducedMotion(media.matches);
    media.addEventListener("change", updateMotion);
    return () => media.removeEventListener("change", updateMotion);
  }, []);

  React.useEffect(() => {
    const root = rootRef.current;
    const line = underlinePathRef.current;
    if (!root || reducedMotion) return;

    const scope = createScope({ root }).add(() => {
      const tl = createTimeline({ defaults: { ease: "outQuart" } });
      tl.add("[data-anime-hero]", {
        opacity: [0, 1],
        translateY: [16, 0],
        duration: 620,
        delay: stagger(65),
      });
      if (line) {
        tl.add(
          svg.createDrawable(line),
          {
            draw: ["0 0", "0 1"],
            duration: 850,
            ease: "outExpo",
          },
          220
        );
      }
    });

    return () => scope.revert();
  }, [reducedMotion]);

  React.useEffect(() => {
    if (reducedMotion) {
      if (typedElRef.current) typedElRef.current.textContent = STAGE_PHRASES[0];
      return;
    }

    let ti = 0;
    let ci = STAGE_PHRASES[0].length;
    let deleting = false;

    const timer = window.setInterval(() => {
      const word = STAGE_PHRASES[ti];
      if (!deleting) {
        ci++;
        if (ci > word.length) {
          deleting = true;
          ci = word.length + 10;
        }
      } else {
        ci--;
        if (ci < 0) {
          deleting = false;
          ti = (ti + 1) % STAGE_PHRASES.length;
          phraseIdxRef.current = ti;
          ci = 0;
        }
      }
      if (typedElRef.current) {
        typedElRef.current.textContent = word.slice(0, Math.max(0, Math.min(ci, word.length)));
      }
    }, 68);

    return () => window.clearInterval(timer);
  }, [reducedMotion]);

  return (
    <div ref={rootRef} className={cn("relative flex flex-col items-center text-center", className)}>
      {/* Ambient top radial glow (GPU-cheap radial gradient inside responsive bounds, zero blur(120px) reflow) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[-140px] -z-10 h-[320px] w-full max-w-[540px] -translate-x-1/2 rounded-full opacity-[0.26]"
        style={{
          background: `radial-gradient(closest-side, ${primaryColor}55 0%, ${secondaryColor}33 48%, transparent 100%)`,
        }}
      />

      <p data-anime-hero className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
        Linux (MPRIS2 · PipeWire) · Windows 10/11 (SMTC · WASAPI) · Rust Daemon
      </p>

      <h1 data-anime-hero className="mx-auto mt-3 max-w-4xl text-balance text-3xl font-semibold leading-[1.04] tracking-tight text-foreground sm:text-5xl md:text-[3.5rem]">
        Dynamic Island &amp;{" "}
        <span className="relative inline-block">
          kinetic lyrics.
          <svg
            viewBox="0 0 520 22"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="absolute -bottom-2.5 left-[-1%] h-[16px] w-[102%] overflow-visible"
          >
            <defs>
              <linearGradient id="verse-underline-gradient" x1="0" x2="1">
                <stop stopColor={primaryColor} />
                <stop offset="0.55" stopColor={secondaryColor} />
                <stop offset="1" stopColor="#38bdf8" />
              </linearGradient>
            </defs>
            <path
              ref={underlinePathRef}
              d="M6 14C120 4 300 3 514 12"
              className="fill-none stroke-[5] [stroke:url(#verse-underline-gradient)] [stroke-linecap:round]"
            />
          </svg>
        </span>
      </h1>

      <p data-anime-hero className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
        Verse pairs the async <code className="font-mono text-xs text-foreground">aurastaged</code> Rust daemon with WebGL Liquid Glass chrome, 11 word-synced lyric engines, and Lumn perimeter edge lighting.
      </p>

      {/* Primary Specular Sweep CTA + Secondary Action */}
      <div data-anime-hero className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
        <button
          type="button"
          data-cursor="PLAY"
          onClick={onPrimaryAction}
          className="group relative inline-flex h-11 items-center justify-center gap-2 overflow-hidden rounded-xl bg-foreground px-6 text-xs font-semibold text-background shadow-lg transition-transform duration-150 hover:scale-[1.02] active:translate-y-[1px]"
        >
          <span className="pointer-events-none absolute inset-y-0 -left-[45%] w-[36%] animate-button-sweep bg-gradient-to-r from-transparent via-white/40 to-transparent" />
          <Play className="relative h-3.5 w-3.5" />
          <RollingText
            text={isPlaying ? "Pause Live Stage" : "Launch Audio Stage"}
            className="relative"
          />
          <ArrowRight className="relative h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </button>

        <button
          type="button"
          data-cursor="DOCS"
          onClick={onSecondaryAction}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-background/80 px-5 text-xs font-medium text-foreground backdrop-blur-md transition-colors hover:bg-muted/70"
        >
          <RollingText text="Install for Linux & Windows" />
        </button>
      </div>

      {/* Live Typing Stage Composer */}
      <div data-anime-hero className="relative mx-auto mt-5 w-full max-w-[560px]">
        <div className="relative rounded-2xl border border-white/10 bg-[#0d0e12]/90 p-2 pl-4 text-left shadow-[0_20px_50px_-15px_rgba(0,0,0,0.85)]">
          <div className="pointer-events-none absolute -inset-px rounded-[17px] border-gradient-animated" />
          <div className="relative flex items-center gap-3 [contain:layout_style]">
            <div className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-400 sm:text-sm">
              Stage mode:{" "}
              <strong ref={typedElRef} className="font-medium text-zinc-100">
                {STAGE_PHRASES[0]}
              </strong>
              <i
                aria-hidden="true"
                className="ml-0.5 inline-block h-[14px] w-[2px] animate-caret-blink align-[-2px]"
                style={{ backgroundColor: primaryColor }}
              />
            </div>

            <button
              type="button"
              onClick={() => onCompilePhrase?.(STAGE_PHRASES[phraseIdxRef.current])}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-zinc-100 px-3 font-mono text-[11px] font-semibold text-zinc-950 transition hover:bg-white"
            >
              <span>Apply</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

export default Component;
