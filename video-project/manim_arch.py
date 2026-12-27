"""
Phase 4 (Manim): Programmatic architecture & IIR 3-band signal flow diagram for Act 4 ("Wait, How?").
Rendered at 1280x720 @ 60fps on pure #050507 obsidian so it composites seamlessly into Remotion.
"""

from manim import *
import numpy as np

config.background_color = "#050507"
config.pixel_width = 1280
config.pixel_height = 720
config.frame_rate = 60

OBSIDIAN = "#050507"
CARD_BG = "#0D0E14"
BORDER = "#242736"
EMBER = "#FF5500"
VIOLET = "#7B2CBF"
CYAN = "#00F0FF"
INK = "#FFFFFF"
MUTED = "#94A3B8"
GREEN = "#22C55E"


def make_node(title: str, sub: str, accent: str, width: float = 3.1, height: float = 1.08) -> VGroup:
    rect = RoundedRectangle(
        corner_radius=0.16,
        width=width,
        height=height,
        fill_color=CARD_BG,
        fill_opacity=0.95,
        stroke_color=accent,
        stroke_width=2.2,
    )
    dot = Dot(radius=0.075, color=accent).move_to(rect.get_left() + RIGHT * 0.28 + UP * 0.20)
    t1 = Text(title, font="Sans", weight=BOLD, font_size=22, color=INK).next_to(dot, RIGHT, buff=0.14)
    t2 = Text(sub, font="Monospace", font_size=14, color=MUTED).next_to(t1, DOWN, aligned_edge=LEFT, buff=0.10)
    return VGroup(rect, dot, t1, t2)


class VerseArchFlow(Scene):
    def construct(self):
        # Subtle technical grid
        grid = NumberPlane(
            x_range=[-7, 7, 1],
            y_range=[-4, 4, 1],
            background_line_style={"stroke_color": "#141622", "stroke_width": 1.0, "stroke_opacity": 0.45},
            axis_config={"stroke_opacity": 0.0},
        )
        self.add(grid)

        # Header badge
        header = Text("SIGNAL & IPC PIPELINE", font="Monospace", font_size=18, color=CYAN).to_edge(UP, buff=0.32).to_edge(LEFT, buff=0.55)
        sub_hdr = Text("PipeWire / WASAPI  ->  aurastaged (Rust + Tokio)  ->  React 19 WebGL", font="Sans", font_size=16, color=MUTED).next_to(header, RIGHT, buff=0.35)
        self.play(FadeIn(header, shift=DOWN * 0.15), FadeIn(sub_hdr, shift=DOWN * 0.15), run_time=0.45)

        # Column 1 (Left): Audio Capture + 3 IIR Bandpass Waveforms
        audio_box = make_node("Audio Loopback", "PipeWire / WASAPI", EMBER, width=3.2, height=1.05).move_to([-4.6, 1.55, 0])

        # Live IIR 3-band waveforms below Audio Loopback
        axes_w = 3.0
        bass_lbl = Text("BASS  20-250 Hz", font="Monospace", font_size=13, color=EMBER).move_to([-4.6, 0.35, 0])
        mid_lbl = Text("MID   250-4k Hz", font="Monospace", font_size=13, color=VIOLET).move_to([-4.6, -0.75, 0])
        treb_lbl = Text("TREB  4-20 kHz", font="Monospace", font_size=13, color=CYAN).move_to([-4.6, -1.85, 0])

        phase = ValueTracker(0.0)

        def make_wave(y_center: float, freq: float, amp: float, color: str):
            return always_redraw(
                lambda: FunctionGraph(
                    lambda x: y_center + amp * np.sin(freq * (x + 4.6) - phase.get_value()) * np.exp(-0.18 * (x + 4.6) ** 2),
                    x_range=[-6.0, -3.2, 0.04],
                    color=color,
                    stroke_width=3.0,
                )
            )

        w_bass = make_wave(-0.12, 2.8, 0.28, EMBER)
        w_mid = make_wave(-1.22, 6.4, 0.22, VIOLET)
        w_treb = make_wave(-2.32, 12.5, 0.16, CYAN)

        # Column 2 (Center): aurastaged Rust Daemon Core
        daemon_box = make_node("aurastaged", "Rust + Tokio · 10 Crates", EMBER, width=3.5, height=1.35).move_to([0.0, 0.45, 0])
        sock_pill = VGroup(
            RoundedRectangle(corner_radius=0.14, width=3.2, height=0.52, fill_color="#11131D", fill_opacity=0.95, stroke_color=CYAN, stroke_width=1.5),
            Text("0600 Unix Socket / :8766", font="Monospace", font_size=14, color=CYAN),
        ).move_to([0.0, -0.95, 0])
        sock_pill[1].move_to(sock_pill[0])

        # Column 3 (Right): 3 Zero-Latency GPU Overlay Layers
        out_notch = make_node("Dynamic Notch", "WebGL Liquid Glass", CYAN, width=3.3, height=0.96).move_to([4.6, 1.65, 0])
        out_lyrics = make_node("Lyrics Overlay", "11 Engines · Click-Thru", VIOLET, width=3.3, height=0.96).move_to([4.6, 0.25, 0])
        out_glow = make_node("Beat Glow Rim", "Adaptive Envelope", EMBER, width=3.3, height=0.96).move_to([4.6, -1.15, 0])

        # Dashed connectors
        c_in = DashedLine(audio_box.get_right(), daemon_box.get_left() + UP * 0.25, color=EMBER, stroke_width=2.4)
        c_sock = DashedLine(daemon_box.get_bottom(), sock_pill.get_top(), color=CYAN, stroke_width=2.0)
        c_o1 = DashedLine(daemon_box.get_right() + UP * 0.25, out_notch.get_left(), color=CYAN, stroke_width=2.2)
        c_o2 = DashedLine(daemon_box.get_right(), out_lyrics.get_left(), color=VIOLET, stroke_width=2.2)
        c_o3 = DashedLine(daemon_box.get_right() + DOWN * 0.25, out_glow.get_left(), color=EMBER, stroke_width=2.2)

        bc_tag = Text("< 1ms BroadcastChannel", font="Monospace", font_size=13, color=INK).move_to([2.3, 2.25, 0])

        # Animate nodes & waves in briskly (beats synced over 8.0s)
        self.play(
            FadeIn(audio_box, scale=0.92),
            FadeIn(bass_lbl), FadeIn(mid_lbl), FadeIn(treb_lbl),
            Create(w_bass), Create(w_mid), Create(w_treb),
            run_time=0.85,
        )
        self.play(
            Create(c_in),
            FadeIn(daemon_box, scale=0.92),
            Create(c_sock),
            FadeIn(sock_pill, shift=UP * 0.15),
            phase.animate.set_value(4.5),
            run_time=1.05,
        )
        self.play(
            Create(c_o1), Create(c_o2), Create(c_o3),
            FadeIn(out_notch, shift=RIGHT * 0.2),
            FadeIn(out_lyrics, shift=RIGHT * 0.2),
            FadeIn(out_glow, shift=RIGHT * 0.2),
            FadeIn(bc_tag, shift=DOWN * 0.1),
            phase.animate.set_value(9.0),
            run_time=1.15,
        )

        # Glowing data packets traveling along underlying continuous Lines matching the DashedLines
        p_in = Line(audio_box.get_right(), daemon_box.get_left() + UP * 0.25)
        p_o1 = Line(daemon_box.get_right() + UP * 0.25, out_notch.get_left())
        p_o2 = Line(daemon_box.get_right(), out_lyrics.get_left())
        p_o3 = Line(daemon_box.get_right() + DOWN * 0.25, out_glow.get_left())

        p1 = Dot(radius=0.09, color=EMBER).move_to(p_in.get_start())
        p2 = Dot(radius=0.09, color=CYAN).move_to(p_o1.get_start())
        p3 = Dot(radius=0.09, color=VIOLET).move_to(p_o2.get_start())
        p4 = Dot(radius=0.09, color=EMBER).move_to(p_o3.get_start())
        self.add(p1, p2, p3, p4)

        self.play(
            MoveAlongPath(p1, p_in),
            MoveAlongPath(p2, p_o1),
            MoveAlongPath(p3, p_o2),
            MoveAlongPath(p4, p_o3),
            phase.animate.set_value(17.0),
            run_time=1.55,
            rate_func=linear,
        )

        # Second burst + Pause Gate callout at bottom
        gate_pill = VGroup(
            RoundedRectangle(corner_radius=0.18, width=9.4, height=0.68, fill_color="#0C1712", fill_opacity=0.95, stroke_color=GREEN, stroke_width=2.0),
            Text("PAUSED -> LOOPBACK KILLED -> 0% IDLE CPU · ZERO MIC ACCESS", font="Monospace", weight=BOLD, font_size=15, color=GREEN),
        ).move_to([0.6, -2.85, 0])
        gate_pill[1].move_to(gate_pill[0])

        self.play(
            MoveAlongPath(p1, p_in),
            MoveAlongPath(p2, p_o1),
            MoveAlongPath(p3, p_o2),
            MoveAlongPath(p4, p_o3),
            FadeIn(gate_pill, shift=UP * 0.2),
            phase.animate.set_value(24.0),
            run_time=1.45,
            rate_func=linear,
        )

        # Clean hold with gentle wave motion until 8.0s total
        self.play(
            FadeOut(p1), FadeOut(p2), FadeOut(p3), FadeOut(p4),
            phase.animate.set_value(31.0),
            run_time=1.50,
            rate_func=linear,
        )
