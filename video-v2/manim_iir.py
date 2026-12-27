"""
Pure 2D Manim IIR Bandpass Signal Visual for Beat 8 ("Under the Hood" Flex).
STRICT UNSLOP RULE: ZERO boxes, ZERO arrows, ZERO PowerPoint flowcharts!
Pure glowing 3-band IIR bandpass waveforms (20-250 Hz Bass ember, 250-4k Hz Mid violet,
4-20 kHz Treble cyan) rendered at 1920x1080 @ 60fps on pure #000000 black.
"""

from manim import *
import numpy as np

config.background_color = "#000000"
config.pixel_width = 1920
config.pixel_height = 1080
config.frame_rate = 60

EMBER = "#FF5500"
EMBER_GLOW = "#FF8C42"
VIOLET = "#7B2CBF"
CYAN = "#00F0FF"
MUTED = "#6E7A8E"


class IIRBandpassWave(Scene):
    def construct(self):
        phase = ValueTracker(0.0)
        amp_scale = ValueTracker(0.0)

        # Ultra-clean horizontal reference baseline
        baseline = Line([-6.8, -0.4, 0], [6.8, -0.4, 0], color="#1C1F2B", stroke_width=1.5)
        self.add(baseline)

        # 3 pure IIR bandpass waves (Bass hero glowing thick, Mid + Treble delicate harmonic layers)
        def bass_fn(x):
            p = phase.get_value()
            a = amp_scale.get_value()
            env = np.exp(-0.045 * x * x)
            pulse = 0.72 + 0.28 * np.sin(p * 1.5)
            return -0.4 + a * 1.45 * pulse * env * np.sin(0.95 * x - p)

        def mid_fn(x):
            p = phase.get_value()
            a = amp_scale.get_value()
            env = np.exp(-0.06 * x * x)
            return -0.4 + a * 0.72 * env * np.sin(2.45 * x - p * 1.65 + 0.8)

        def treb_fn(x):
            p = phase.get_value()
            a = amp_scale.get_value()
            env = np.exp(-0.075 * x * x)
            return -0.4 + a * 0.36 * env * np.sin(5.2 * x - p * 2.4 + 1.9)

        # Layered glow halo for the 20-250 Hz hero bass curve
        bass_halo_wide = always_redraw(
            lambda: FunctionGraph(bass_fn, x_range=[-6.6, 6.6, 0.04], color=EMBER, stroke_width=18, stroke_opacity=0.14)
        )
        bass_halo_mid = always_redraw(
            lambda: FunctionGraph(bass_fn, x_range=[-6.6, 6.6, 0.04], color=EMBER_GLOW, stroke_width=8, stroke_opacity=0.35)
        )
        bass_core = always_redraw(
            lambda: FunctionGraph(bass_fn, x_range=[-6.6, 6.6, 0.04], color=EMBER, stroke_width=4.0, stroke_opacity=0.98)
        )

        mid_wave = always_redraw(
            lambda: FunctionGraph(mid_fn, x_range=[-6.4, 6.4, 0.04], color=VIOLET, stroke_width=2.6, stroke_opacity=0.68)
        )
        treb_wave = always_redraw(
            lambda: FunctionGraph(treb_fn, x_range=[-6.2, 6.2, 0.04], color=CYAN, stroke_width=1.8, stroke_opacity=0.62)
        )

        # Minimal frequency-band legend along the bottom (zero boxes, zero clutter)
        lbl_bass = Text("20-250 Hz  BASS", font="Monospace", weight=BOLD, font_size=22, color=EMBER).move_to([-4.2, -2.95, 0])
        lbl_mid = Text("250-4k Hz  MID", font="Monospace", font_size=20, color=VIOLET).move_to([0.0, -2.95, 0])
        lbl_treb = Text("4-20 kHz  TREBLE", font="Monospace", font_size=20, color=CYAN).move_to([4.2, -2.95, 0])

        self.add(bass_halo_wide, bass_halo_mid, mid_wave, treb_wave, bass_core)

        # Rise smoothly from silence (0.0 -> 1.0 over 0.6s), flow live for 7.4s (8.0s total)
        self.play(
            amp_scale.animate.set_value(1.0),
            phase.animate.set_value(2.4),
            FadeIn(lbl_bass, shift=UP * 0.15),
            FadeIn(lbl_mid, shift=UP * 0.15),
            FadeIn(lbl_treb, shift=UP * 0.15),
            run_time=0.65,
            rate_func=rush_from,
        )
        self.play(
            phase.animate.set_value(28.0),
            run_time=7.35,
            rate_func=linear,
        )
