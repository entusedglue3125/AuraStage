"""
AuraStage Island HUD: 1:1 floating, draggable notch companion window.
Featuring live Spotify MPRIS media controls, synchronized lyrics, and weather.
"""

import hashlib
import math
import os
import threading
import urllib.request
from typing import Any, Callable, Dict, Optional

from PyQt6.QtCore import (
    QPoint,
    QRect,
    Qt,
    QTimer,
)
from PyQt6.QtGui import (
    QColor,
    QFont,
    QPainter,
    QPainterPath,
    QPen,
    QPixmap,
)
from PyQt6.QtWidgets import (
    QApplication,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QSlider,
    QStackedWidget,
    QVBoxLayout,
    QWidget,
)

from ipc_client import AuraStageIpcClient

ART_CACHE_DIR = os.path.expanduser("~/.cache/aurastage/artwork")
os.makedirs(ART_CACHE_DIR, exist_ok=True)


def fetch_artwork_async(url: str, callback: Callable[[str], None]):
    """Download album artwork in a background thread and cache it."""
    if not url:
        return
    url_hash = hashlib.sha256(url.encode()).hexdigest()
    cache_path = os.path.join(ART_CACHE_DIR, f"{url_hash}.png")
    if os.path.exists(cache_path):
        callback(cache_path)
        return

    def _worker():
        try:
            req = urllib.request.Request(
                url, headers={"User-Agent": "AuraStageLinux/1.0"}
            )
            with urllib.request.urlopen(req, timeout=3) as resp:
                data = resp.read()
                with open(cache_path, "wb") as f:
                    f.write(data)
                callback(cache_path)
        except Exception:
            pass

    threading.Thread(target=_worker, daemon=True).start()


def make_rounded_pixmap(image_path: str, size: int = 44, radius: int = 8) -> Optional[QPixmap]:
    """Return a scaled, rounded QPixmap from an image file."""
    pix = QPixmap(image_path)
    if pix.isNull():
        return None
    scaled = pix.scaled(
        size,
        size,
        Qt.AspectRatioMode.KeepAspectRatioByExpanding,
        Qt.TransformationMode.SmoothTransformation,
    )
    x_crop = (scaled.width() - size) // 2
    y_crop = (scaled.height() - size) // 2
    cropped = scaled.copy(x_crop, y_crop, size, size)

    target = QPixmap(size, size)
    target.fill(Qt.GlobalColor.transparent)

    painter = QPainter(target)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing)
    path = QPainterPath()
    path.addRoundedRect(0, 0, size, size, radius, radius)
    painter.setClipPath(path)
    painter.drawPixmap(0, 0, cropped)
    painter.end()
    return target


class MiniVinylWidget(QWidget):
    """Spinning mini vinyl record widget for closed island."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setFixedSize(22, 22)
        self.angle = 0.0
        self.is_playing = False

    def set_playing(self, playing: bool):
        self.is_playing = playing
        if playing:
            self.angle = (self.angle + 7.5) % 360.0
            self.update()

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)

        center = QPoint(11, 11)
        radius = 10.0

        # Outer vinyl disc
        painter.setBrush(QColor(18, 18, 20))
        painter.setPen(QPen(QColor(50, 50, 55), 1))
        painter.drawEllipse(center, int(radius), int(radius))

        # Grooves
        painter.setPen(QPen(QColor(36, 36, 40), 0.8))
        painter.drawEllipse(center, int(radius * 0.75), int(radius * 0.75))
        painter.drawEllipse(center, int(radius * 0.5), int(radius * 0.5))

        # Center label with aura orange accent
        painter.save()
        painter.translate(center)
        painter.rotate(self.angle)
        painter.setBrush(QColor(255, 85, 0))  # #FF5500 AuraStage accent
        painter.setPen(Qt.PenStyle.NoPen)
        painter.drawEllipse(QPoint(0, 0), 4, 4)

        # Center spindle hole
        painter.setBrush(QColor(5, 5, 6))
        painter.drawEllipse(QPoint(0, 0), 1, 1)
        painter.restore()


class WaveBarsWidget(QWidget):
    """Animated audio wave bars."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setFixedSize(28, 16)
        self.phase = 0.0
        self.is_playing = False

    def update_phase(self, playing: bool):
        self.is_playing = playing
        if playing:
            self.phase += 0.25
            self.update()

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        painter.setBrush(
            QColor(255, 85, 0, 220) if self.is_playing else QColor(255, 255, 255, 140)
        )
        painter.setPen(Qt.PenStyle.NoPen)

        bars = 4
        bar_w = 2.5
        spacing = 3.5

        for i in range(bars):
            if self.is_playing:
                h = 4.0 + 8.0 * (0.5 + 0.5 * math.sin(self.phase + i * 1.3))
            else:
                h = 3.0
            x = i * (bar_w + spacing) + 2
            y = 8 - (h / 2.0)
            painter.drawRoundedRect(QRect(int(x), int(y), int(bar_w), int(h)), 1, 1)


class IslandHUDWindow(QWidget):
    """The 1:1 Notch Island HUD window with full drag & move capability."""

    def __init__(
        self,
        ipc: AuraStageIpcClient,
        on_toggle_lyrics: Optional[Callable[[], None]] = None,
        on_open_settings: Optional[Callable[[], None]] = None,
    ):
        super().__init__()
        self.ipc = ipc
        self.on_toggle_lyrics = on_toggle_lyrics
        self.on_open_settings = on_open_settings
        self.is_open = False
        self.current_page = "music"
        self.current_art_url = ""
        self.custom_position: Optional[QPoint] = None
        self.track_duration = 0.0
        self.track_position = 0.0
        self._is_seeking = False

        # Live Settings
        self.island_look = "glass"
        self.island_shape = "classic"
        self.beat_glow_enabled = True
        self.weather_enabled = True
        self.glow_phase = 0.0
        self.is_playing_track = False

        # Drag tracking
        self._drag_start_pos: Optional[QPoint] = None
        self._window_start_pos: Optional[QPoint] = None
        self._is_dragging = False

        self.init_window_flags()
        self.init_ui()
        self.position_initial()

        # Update timer: 100ms for vinyl rotation and state sync
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.on_tick)
        self.timer.start(100)

    def apply_settings(self, settings: Dict[str, Any]):
        """Apply live settings immediately to Island HUD."""
        self.island_look = settings.get("island_look", "glass")
        self.island_shape = settings.get("island_shape", "classic")
        self.beat_glow_enabled = settings.get("beat_glow_enabled", True)
        self.weather_enabled = settings.get("weather_enabled", True)
        if hasattr(self, "switch_to_weather_btn"):
            self.switch_to_weather_btn.setVisible(self.weather_enabled)
        self.update()

    def init_window_flags(self):
        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.Tool
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setMouseTracking(True)
        self.setCursor(Qt.CursorShape.OpenHandCursor)

    def init_ui(self):
        self.root_layout = QVBoxLayout(self)
        self.root_layout.setContentsMargins(6, 6, 6, 6)
        self.root_layout.setSpacing(0)

        # Stacked pages: 0 = Closed, 1 = Open Music, 2 = Open Weather
        self.stack = QStackedWidget(self)
        self.stack.setStyleSheet("background: transparent;")

        self.closed_view = self.build_closed_view()
        self.open_music_view = self.build_open_music_view()
        self.open_weather_view = self.build_open_weather_view()

        self.stack.addWidget(self.closed_view)
        self.stack.addWidget(self.open_music_view)
        self.stack.addWidget(self.open_weather_view)

        self.root_layout.addWidget(self.stack)
        self.set_closed_dimensions()

    def paintEvent(self, event):
        """Paint zero-artifact, crisp translucent dark glass or OLED black pill."""
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)

        # Cleanly clear buffer to avoid ghost overlapping
        painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_Clear)
        painter.eraseRect(self.rect())
        painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_SourceOver)

        rect = self.rect().adjusted(2, 2, -2, -2)
        radius = 16 if not self.is_open else 18
        if self.island_shape == "floating":
            radius = 21 if not self.is_open else 24

        # Beat glow pulse when playing
        if self.beat_glow_enabled and self.is_playing_track:
            glow_rect = rect.adjusted(-2, -2, 2, 2)
            glow_alpha = int(45 + 35 * math.sin(self.glow_phase))
            painter.setPen(QPen(QColor(255, 85, 0, glow_alpha), 2))
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawRoundedRect(glow_rect, radius + 2, radius + 2)

        if self.island_look == "black":
            # Pitch Black OLED aesthetic
            painter.setBrush(QColor(0, 0, 0, 255))
            painter.setPen(QPen(QColor(55, 55, 62, 220), 1))
        else:
            # Deep dark translucent glass background (96% opacity)
            painter.setBrush(QColor(13, 13, 16, 246))
            painter.setPen(QPen(QColor(255, 255, 255, 34), 1))

        painter.drawRoundedRect(rect, radius, radius)

    # Mouse drag and move handling
    def mousePressEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self._drag_start_pos = event.globalPosition().toPoint()
            self._window_start_pos = self.pos()
            self._is_dragging = False
            event.accept()

    def mouseMoveEvent(self, event):
        if event.buttons() & Qt.MouseButton.LeftButton and self._drag_start_pos is not None:
            delta = event.globalPosition().toPoint() - self._drag_start_pos
            if delta.manhattanLength() > 3:
                self._is_dragging = True
                self.setCursor(Qt.CursorShape.ClosedHandCursor)
                new_pos = self._window_start_pos + delta
                self.move(new_pos)
                self.custom_position = new_pos
                event.accept()

    def mouseReleaseEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self.setCursor(Qt.CursorShape.OpenHandCursor)
            if not self._is_dragging:
                if not self.is_open:
                    self.set_open_dimensions()
            self._is_dragging = False
            event.accept()

    def mouseDoubleClickEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            if self.is_open:
                self.set_closed_dimensions()
            else:
                self.set_open_dimensions()
            event.accept()

    def position_initial(self):
        """Position centered on primary monitor initially."""
        screen = QApplication.primaryScreen()
        if screen:
            geom = screen.geometry()
            avail = screen.availableGeometry()
            x = geom.x() + (geom.width() - self.width()) // 2
            y = avail.y() + 6
            self.move(x, y)
            self.custom_position = QPoint(x, y)

    def set_closed_dimensions(self):
        """Transition to compact closed island pill."""
        prev_center_x = self.x() + self.width() // 2
        new_w, new_h = 240, 42
        self.setFixedSize(new_w, new_h)
        if self.custom_position is not None:
            self.move(prev_center_x - new_w // 2, self.y())
            self.custom_position = self.pos()
        self.stack.setCurrentIndex(0)
        self.is_open = False
        self.update()

    def set_open_dimensions(self):
        """Transition to expanded HUD card with synced lyrics."""
        prev_center_x = self.x() + self.width() // 2
        new_w, new_h = 368, 164
        self.setFixedSize(new_w, new_h)
        if self.custom_position is not None:
            self.move(prev_center_x - new_w // 2, self.y())
            self.custom_position = self.pos()
        self.stack.setCurrentIndex(2 if self.current_page == "weather" else 1)
        self.is_open = True
        self.update()

    # Views
    def build_closed_view(self) -> QWidget:
        w = QWidget()
        w.setStyleSheet("background: transparent;")
        layout = QHBoxLayout(w)
        layout.setContentsMargins(6, 0, 6, 0)
        layout.setSpacing(8)

        self.mini_vinyl = MiniVinylWidget(w)
        layout.addWidget(self.mini_vinyl)

        self.closed_title = QLabel("AuraStage", w)
        self.closed_title.setStyleSheet(
            "color: #FFFFFF; font-weight: 600; font-size: 11px; background: transparent;"
        )
        layout.addWidget(self.closed_title)

        layout.addStretch()

        self.wave_bars = WaveBarsWidget(w)
        layout.addWidget(self.wave_bars)

        # Subtle drag grip icon
        drag_hint = QLabel("⋮⋮", w)
        drag_hint.setStyleSheet(
            "color: rgba(255, 255, 255, 0.28); font-size: 10px; font-weight: bold; background: transparent;"
        )
        drag_hint.setToolTip("Drag to move • Click to expand")
        layout.addWidget(drag_hint)

        return w

    def build_open_music_view(self) -> QWidget:
        w = QWidget()
        w.setStyleSheet("background: transparent;")
        layout = QVBoxLayout(w)
        layout.setContentsMargins(6, 4, 6, 6)
        layout.setSpacing(4)

        # Top row: Cover Art + Titles + Page Switcher + Collapse
        top_row = QHBoxLayout()
        top_row.setSpacing(10)

        self.art_label = QLabel()
        self.art_label.setFixedSize(44, 44)
        self.art_label.setStyleSheet(
            "background: #1C1C22; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.1);"
        )
        self.art_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.art_label.setText("♫")
        top_row.addWidget(self.art_label)

        titles_layout = QVBoxLayout()
        titles_layout.setSpacing(2)

        self.open_title = QLabel("Not Playing")
        self.open_title.setStyleSheet(
            "color: #FFFFFF; font-weight: 700; font-size: 13px; background: transparent;"
        )
        self.open_artist = QLabel("—")
        self.open_artist.setStyleSheet(
            "color: rgba(255, 255, 255, 0.65); font-size: 11px; background: transparent;"
        )

        titles_layout.addWidget(self.open_title)
        titles_layout.addWidget(self.open_artist)
        top_row.addLayout(titles_layout)
        top_row.addStretch()

        # Lyrics Overlay Toggle Button
        self.lyrics_toggle_btn = QPushButton("𝄢")
        self.lyrics_toggle_btn.setToolTip("Toggle Desktop Synced Lyrics Overlay")
        self.lyrics_toggle_btn.setFixedSize(28, 28)
        self.lyrics_toggle_btn.setStyleSheet("""
            QPushButton {
                background: rgba(255, 255, 255, 0.08);
                border: 1px solid rgba(255, 255, 255, 0.06);
                border-radius: 6px;
                color: #FFFFFF;
                font-size: 14px;
            }
            QPushButton:hover {
                background: rgba(255, 85, 0, 0.3);
                border-color: #FF5500;
            }
        """)
        self.lyrics_toggle_btn.clicked.connect(self.handle_toggle_lyrics)
        top_row.addWidget(self.lyrics_toggle_btn)

        # Switch to Weather Button
        self.switch_to_weather_btn = QPushButton("☀")
        self.switch_to_weather_btn.setToolTip("Weather Forecast")
        self.switch_to_weather_btn.setFixedSize(28, 28)
        self.switch_to_weather_btn.setStyleSheet("""
            QPushButton {
                background: rgba(255, 255, 255, 0.08);
                border: 1px solid rgba(255, 255, 255, 0.06);
                border-radius: 6px;
                color: #FFFFFF;
                font-size: 15px;
            }
            QPushButton:hover {
                background: rgba(255, 255, 255, 0.18);
            }
        """)
        self.switch_to_weather_btn.clicked.connect(self.show_weather_page)
        top_row.addWidget(self.switch_to_weather_btn)

        # Settings Button
        self.settings_btn = QPushButton("⚙")
        self.settings_btn.setToolTip("Open AuraStage Settings")
        self.settings_btn.setFixedSize(28, 28)
        self.settings_btn.setStyleSheet("""
            QPushButton {
                background: rgba(255, 255, 255, 0.08);
                border: 1px solid rgba(255, 255, 255, 0.06);
                border-radius: 6px;
                color: #FFFFFF;
                font-size: 13px;
            }
            QPushButton:hover {
                background: rgba(255, 255, 255, 0.18);
            }
        """)
        self.settings_btn.clicked.connect(self.handle_open_settings)
        top_row.addWidget(self.settings_btn)

        # Collapse Button
        self.collapse_btn = QPushButton("▼")
        self.collapse_btn.setToolTip("Collapse Island HUD (or double-click background)")
        self.collapse_btn.setFixedSize(28, 28)
        self.collapse_btn.setStyleSheet("""
            QPushButton {
                background: rgba(255, 255, 255, 0.08);
                border: 1px solid rgba(255, 255, 255, 0.06);
                border-radius: 6px;
                color: #FFFFFF;
                font-size: 11px;
                font-weight: bold;
            }
            QPushButton:hover {
                background: rgba(255, 255, 255, 0.18);
            }
        """)
        self.collapse_btn.clicked.connect(self.set_closed_dimensions)
        top_row.addWidget(self.collapse_btn)

        layout.addLayout(top_row)

        # Progress row: elapsed / slider / total
        prog_row = QHBoxLayout()
        prog_row.setSpacing(6)

        self.time_now = QLabel("0:00")
        self.time_now.setStyleSheet(
            "color: rgba(255, 255, 255, 0.6); font-size: 10px; background: transparent;"
        )
        prog_row.addWidget(self.time_now)

        self.slider = QSlider(Qt.Orientation.Horizontal)
        self.slider.setRange(0, 100)
        self.slider.setValue(0)
        self.slider.setStyleSheet("""
            QSlider::groove:horizontal {
                height: 3px;
                background: rgba(255, 255, 255, 0.16);
                border-radius: 1px;
            }
            QSlider::sub-page:horizontal {
                background: #FF5500;
                border-radius: 1px;
            }
            QSlider::handle:horizontal {
                width: 0px;
            }
        """)
        self.slider.sliderMoved.connect(self.on_slider_moved)
        self.slider.sliderReleased.connect(self.on_slider_released)
        prog_row.addWidget(self.slider)

        self.time_total = QLabel("0:00")
        self.time_total.setStyleSheet(
            "color: rgba(255, 255, 255, 0.6); font-size: 10px; background: transparent;"
        )
        prog_row.addWidget(self.time_total)

        layout.addLayout(prog_row)

        # Live Synced Lyric Line Display inside HUD
        self.lyric_line = QLabel("", w)
        self.lyric_line.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.lyric_line.setStyleSheet(
            "color: #FFB380; font-size: 11px; font-weight: 500; font-style: italic; background: transparent; padding: 1px 0px;"
        )
        layout.addWidget(self.lyric_line)

        # Controls row: Like, Prev, Play/Pause, Next
        ctrl_row = QHBoxLayout()
        ctrl_row.setSpacing(12)
        ctrl_row.setAlignment(Qt.AlignmentFlag.AlignCenter)

        self.like_btn = QPushButton("♥")
        self.like_btn.setFixedSize(26, 26)
        self.like_btn.setStyleSheet(
            "background: transparent; border: none; color: rgba(255,255,255,0.7); font-size: 14px;"
        )

        self.prev_btn = QPushButton("◀◀")
        self.prev_btn.setFixedSize(26, 26)
        self.prev_btn.setToolTip("Previous Track")
        self.prev_btn.setStyleSheet(
            "background: transparent; border: none; color: #FFFFFF; font-size: 12px;"
        )
        self.prev_btn.clicked.connect(self.on_prev_clicked)

        self.play_btn = QPushButton("▶")
        self.play_btn.setFixedSize(30, 30)
        self.play_btn.setToolTip("Play / Pause")
        self.play_btn.setStyleSheet("""
            QPushButton {
                background: rgba(255, 255, 255, 0.14);
                border: none;
                border-radius: 15px;
                color: #FFFFFF;
                font-size: 13px;
            }
            QPushButton:hover {
                background: #FF5500;
                color: #FFFFFF;
            }
        """)
        self.play_btn.clicked.connect(self.on_play_pause_clicked)

        self.next_btn = QPushButton("▶▶")
        self.next_btn.setFixedSize(26, 26)
        self.next_btn.setToolTip("Next Track")
        self.next_btn.setStyleSheet(
            "background: transparent; border: none; color: #FFFFFF; font-size: 12px;"
        )
        self.next_btn.clicked.connect(self.on_next_clicked)

        ctrl_row.addWidget(self.like_btn)
        ctrl_row.addWidget(self.prev_btn)
        ctrl_row.addWidget(self.play_btn)
        ctrl_row.addWidget(self.next_btn)

        layout.addLayout(ctrl_row)
        return w

    def build_open_weather_view(self) -> QWidget:
        w = QWidget()
        w.setStyleSheet("background: transparent;")
        layout = QVBoxLayout(w)
        layout.setContentsMargins(6, 4, 6, 6)
        layout.setSpacing(8)

        header = QHBoxLayout()
        header.setSpacing(10)

        self.wx_icon = QLabel("☀")
        self.wx_icon.setStyleSheet("font-size: 26px; color: #FFB300; background: transparent;")
        header.addWidget(self.wx_icon)

        wx_titles = QVBoxLayout()
        wx_titles.setSpacing(2)

        self.wx_temp = QLabel("—°")
        self.wx_temp.setStyleSheet(
            "color: #FFFFFF; font-size: 20px; font-weight: 700; background: transparent;"
        )
        self.wx_cond = QLabel("Weather")
        self.wx_cond.setStyleSheet(
            "color: rgba(255, 255, 255, 0.65); font-size: 11px; background: transparent;"
        )
        wx_titles.addWidget(self.wx_temp)
        wx_titles.addWidget(self.wx_cond)
        header.addLayout(wx_titles)
        header.addStretch()

        # Back to Music Button
        back_to_music = QPushButton("♫")
        back_to_music.setToolTip("Now Playing")
        back_to_music.setFixedSize(28, 28)
        back_to_music.setStyleSheet("""
            QPushButton {
                background: rgba(255, 255, 255, 0.08);
                border: 1px solid rgba(255, 255, 255, 0.06);
                border-radius: 6px;
                color: #FFFFFF;
                font-size: 15px;
            }
            QPushButton:hover {
                background: rgba(255, 255, 255, 0.18);
            }
        """)
        back_to_music.clicked.connect(self.show_music_page)
        header.addWidget(back_to_music)

        # Collapse Button
        collapse_btn = QPushButton("▼")
        collapse_btn.setToolTip("Collapse Island HUD")
        collapse_btn.setFixedSize(28, 28)
        collapse_btn.setStyleSheet("""
            QPushButton {
                background: rgba(255, 255, 255, 0.08);
                border: 1px solid rgba(255, 255, 255, 0.06);
                border-radius: 6px;
                color: #FFFFFF;
                font-size: 11px;
                font-weight: bold;
            }
            QPushButton:hover {
                background: rgba(255, 255, 255, 0.18);
            }
        """)
        collapse_btn.clicked.connect(self.set_closed_dimensions)
        header.addWidget(collapse_btn)

        layout.addLayout(header)

        # 5-hour forecast timeline strip
        self.hours_strip = QHBoxLayout()
        self.hours_strip.setSpacing(6)
        self.hour_labels = []
        for i in range(5):
            lbl = QLabel(f"+{i+1}h\n—°")
            lbl.setAlignment(Qt.AlignmentFlag.AlignCenter)
            lbl.setStyleSheet("""
                QLabel {
                    color: rgba(255,255,255,0.85);
                    font-size: 10px;
                    background: rgba(255,255,255,0.06);
                    padding: 4px;
                    border-radius: 6px;
                    border: 1px solid rgba(255,255,255,0.04);
                }
            """)
            self.hours_strip.addWidget(lbl)
            self.hour_labels.append(lbl)
        layout.addLayout(self.hours_strip)

        return w

    def handle_toggle_lyrics(self):
        if callable(self.on_toggle_lyrics):
            self.on_toggle_lyrics()

    def handle_open_settings(self):
        if callable(self.on_open_settings):
            self.on_open_settings()

    def on_play_pause_clicked(self):
        self.ipc.player_action("play_pause")
        # Immediate optimistic UI update
        curr = self.play_btn.text()
        self.play_btn.setText("▶" if curr == "❚❚" else "❚❚")

    def on_prev_clicked(self):
        self.ipc.player_action("previous")

    def on_next_clicked(self):
        self.ipc.player_action("next")

    def on_slider_moved(self, val: int):
        self._is_seeking = True

    def on_slider_released(self):
        self._is_seeking = False
        if self.track_duration > 0:
            target_pos = (self.slider.value() / 100.0) * self.track_duration
            delta_us = int((target_pos - self.track_position) * 1_000_000)
            self.ipc.seek(delta_us)

    def show_weather_page(self):
        self.current_page = "weather"
        self.stack.setCurrentIndex(2)
        self.update()

    def show_music_page(self):
        self.current_page = "music"
        self.stack.setCurrentIndex(1)
        self.update()

    def update_cover_art(self, art_url: str):
        if not art_url:
            self.art_label.setText("♫")
            self.art_label.setPixmap(QPixmap())
            return
        if art_url == self.current_art_url:
            return
        self.current_art_url = art_url

        def _on_loaded(path: str):
            pix = make_rounded_pixmap(path, 44, 8)
            if pix and not pix.isNull():
                self.art_label.setPixmap(pix)
                self.art_label.setText("")

        fetch_artwork_async(art_url, _on_loaded)

    def on_tick(self):
        state = self.ipc.get_state()
        if not state:
            return

        track = state.get("track")
        is_playing = bool(track and track.get("playing"))

        self.is_playing_track = is_playing
        if is_playing and self.beat_glow_enabled:
            self.glow_phase = (self.glow_phase + 0.2) % (2 * math.pi)
            self.update()

        self.mini_vinyl.set_playing(is_playing)
        self.wave_bars.update_phase(is_playing)

        if track:
            title = track.get("title") or "Unknown Title"
            artist = track.get("artist") or "—"
            pos = track.get("position", 0.0)
            dur = track.get("duration", 0.0)
            art_url = track.get("artwork_url", "")

            self.track_position = pos
            self.track_duration = dur

            # Compact closed format: title • artist
            closed_text = f"{title} • {artist}"
            if len(closed_text) > 30:
                closed_text = closed_text[:28] + "…"
            self.closed_title.setText(closed_text)

            self.open_title.setText(title)
            self.open_artist.setText(artist)

            m_pos, s_pos = int(pos // 60), int(pos % 60)
            m_dur, s_dur = int(dur // 60), int(dur % 60)
            self.time_now.setText(f"{m_pos}:{s_pos:02d}")
            self.time_total.setText(f"{m_dur}:{s_dur:02d}" if dur > 0 else "—:——")

            if dur > 0 and not self._is_seeking:
                self.slider.setValue(int((pos / dur) * 100))

            self.play_btn.setText("❚❚" if is_playing else "▶")
            self.update_cover_art(art_url)

            # Live Synced Lyrics update
            lyrics_data = self.ipc.get_lyrics()
            current_line = lyrics_data.get("current_line")
            if current_line:
                self.lyric_line.setText(f"♪  {current_line}")
            else:
                self.lyric_line.setText("")
        else:
            self.closed_title.setText("AuraStage")
            self.open_title.setText("Not Playing")
            self.open_artist.setText("—")
            self.play_btn.setText("▶")
            self.art_label.setText("♫")
            self.art_label.setPixmap(QPixmap())
            self.lyric_line.setText("")

        # Weather periodic update
        weather = self.ipc.get_weather()
        if weather:
            temp = weather.get("current_temp_c", 0.0)
            symbol = weather.get("current_symbol", "clearsky_day")
            sym_glyph = self._map_symbol(symbol)
            self.wx_icon.setText(sym_glyph)
            if "night" in symbol:
                self.wx_icon.setStyleSheet("font-size: 24px; color: #82AAFF; background: transparent;")
            else:
                self.wx_icon.setStyleSheet("font-size: 26px; color: #FFB300; background: transparent;")
            self.wx_temp.setText(f"{temp:.1f}°C")
            self.wx_cond.setText(symbol.replace("_", " ").title())

            hours = weather.get("hours", [])
            for idx, h in enumerate(hours[:5]):
                if idx < len(self.hour_labels):
                    h_temp = h.get("temp_c", 0.0)
                    h_sym = self._map_symbol(h.get("symbol", ""))
                    self.hour_labels[idx].setText(f"+{idx+1}h {h_sym}\n{h_temp:.1f}°")

    def _map_symbol(self, symbol: str) -> str:
        s = symbol.lower()
        if "rain" in s or "drizzle" in s:
            return "☂"
        if "snow" in s:
            return "❄"
        if "cloud" in s:
            return "☁"
        if "night" in s:
            return "☾"
        if "thunder" in s:
            return "⚡"
        return "☀"
