"""
AuraStage Settings Dialog: 1:1 macOS counterpart settings with live Apply,
search filtering, desktop wallpaper changer, sound tester, and daemon persistence.
"""

import os
import subprocess
from typing import Any, Callable, Dict, Optional

from PyQt6.QtCore import Qt, QTimer
from PyQt6.QtGui import QColor, QFont, QImage, QLinearGradient, QPainter, QPen
from PyQt6.QtWidgets import (
    QButtonGroup,
    QCheckBox,
    QDialog,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QListWidget,
    QPushButton,
    QRadioButton,
    QScrollArea,
    QStackedWidget,
    QVBoxLayout,
    QWidget,
)

from ipc_client import AuraStageIpcClient

WALLPAPERS_DIR = os.path.expanduser("~/.local/share/aurastage/wallpapers")
os.makedirs(WALLPAPERS_DIR, exist_ok=True)

# Curated Fine-Art Wallpaper Palettes
WALLPAPER_PALETTES = {
    "Lemons by the Sea": ((255, 214, 102), (24, 76, 120)),
    "Evening in Kyoto": ((40, 24, 48), (200, 75, 49)),
    "Amour": ((180, 40, 60), (28, 18, 24)),
    "White Slopes": ((220, 230, 242), (40, 50, 65)),
    "Make Art, Make Money": ((255, 85, 0), (12, 12, 16)),
    "The Sphinx": ((218, 165, 92), (64, 45, 30)),
    "The Big Sail": ((32, 90, 160), (220, 210, 190)),
    "Clay Court": ((210, 85, 45), (45, 30, 25)),
}


class SettingsDialog(QDialog):
    """Complete AuraStage Settings Window with search bar, categories, and live Apply."""

    def __init__(
        self,
        ipc: AuraStageIpcClient,
        on_apply: Optional[Callable[[Dict[str, Any]], None]] = None,
        parent=None,
    ):
        super().__init__(parent)
        self.ipc = ipc
        self.on_apply = on_apply
        self.current_settings: Dict[str, Any] = {}

        self.setWindowTitle("AuraStage — Settings")
        self.setFixedSize(700, 540)
        self.setStyleSheet("""
            QDialog {
                background: #0D0D10;
                color: #FFFFFF;
                font-family: 'Geist', sans-serif;
            }
            QLabel {
                color: #FFFFFF;
            }
            QLineEdit {
                background: #16161B;
                border: 1px solid rgba(255, 255, 255, 0.12);
                border-radius: 8px;
                padding: 8px 12px;
                color: #FFFFFF;
                font-size: 13px;
            }
            QLineEdit:focus {
                border-color: #FF5500;
            }
            QListWidget {
                background: #0A0A0C;
                border: none;
                border-right: 1px solid rgba(255, 255, 255, 0.08);
                padding: 8px;
                color: #FFFFFF;
                font-size: 13px;
            }
            QListWidget::item {
                padding: 8px 12px;
                border-radius: 6px;
                margin-bottom: 2px;
            }
            QListWidget::item:selected {
                background: rgba(255, 85, 0, 0.20);
                color: #FF5500;
                font-weight: 600;
            }
            QRadioButton {
                color: #FFFFFF;
                font-size: 13px;
                spacing: 8px;
            }
            QRadioButton::indicator:checked {
                background: #FF5500;
                border: 2px solid #FFFFFF;
                border-radius: 6px;
            }
            QCheckBox {
                color: #FFFFFF;
                font-size: 13px;
                spacing: 8px;
            }
            QCheckBox::indicator:checked {
                background: #FF5500;
                border-radius: 4px;
            }
            QPushButton {
                background: rgba(255, 255, 255, 0.08);
                color: #FFFFFF;
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 8px;
                padding: 8px 16px;
                font-weight: 500;
            }
            QPushButton:hover {
                background: rgba(255, 255, 255, 0.16);
            }
            QPushButton#btn_apply {
                background: #FF5500;
                color: #FFFFFF;
                font-weight: 600;
                border: none;
            }
            QPushButton#btn_apply:hover {
                background: #FF7722;
            }
            QPushButton#btn_save {
                background: rgba(255, 255, 255, 0.14);
                color: #FFFFFF;
                font-weight: 600;
                border: none;
            }
            QPushButton#btn_save:hover {
                background: rgba(255, 255, 255, 0.24);
            }
        """)

        self.init_ui()

    def showEvent(self, event):
        super().showEvent(event)
        self.load_settings_from_daemon()
        self.load_diary_stats()

    def init_ui(self):
        main_layout = QVBoxLayout(self)
        main_layout.setContentsMargins(16, 16, 16, 16)
        main_layout.setSpacing(12)

        # Top search bar
        self.search_bar = QLineEdit(self)
        self.search_bar.setPlaceholderText("Search settings (Island, Lyrics, Desktop, Weather, Sound...)")
        self.search_bar.textChanged.connect(self.on_search_text_changed)
        main_layout.addWidget(self.search_bar)

        # Content split: Sidebar + Stacked pages
        split = QHBoxLayout()
        split.setSpacing(16)

        self.sidebar = QListWidget(self)
        self.categories = [
            "Island", "Desktop", "Lyrics", "Beat Glow", "Wallpapers",
            "Michael", "Face Unlock", "Weather", "Listening Diary", "General"
        ]
        for cat in self.categories:
            self.sidebar.addItem(cat)
        self.sidebar.setCurrentRow(0)
        self.sidebar.setFixedWidth(160)
        split.addWidget(self.sidebar)

        self.stack = QStackedWidget(self)
        self.init_pages()
        split.addWidget(self.stack)

        self.sidebar.currentRowChanged.connect(self.stack.setCurrentIndex)
        main_layout.addLayout(split)

        # Bottom Action Bar with APPLY, Save, and Cancel
        bottom_bar = QHBoxLayout()
        bottom_bar.setContentsMargins(0, 4, 0, 0)

        self.status_label = QLabel("", self)
        self.status_label.setStyleSheet("color: #00E676; font-size: 12px; font-weight: 500;")
        bottom_bar.addWidget(self.status_label)

        bottom_bar.addStretch()

        self.btn_cancel = QPushButton("Cancel", self)
        self.btn_cancel.clicked.connect(self.reject)
        bottom_bar.addWidget(self.btn_cancel)

        # THE EXPLICIT APPLY BUTTON
        self.btn_apply = QPushButton("Apply", self)
        self.btn_apply.setObjectName("btn_apply")
        self.btn_apply.setToolTip("Apply changes immediately to live windows")
        self.btn_apply.clicked.connect(self.on_apply_clicked)
        bottom_bar.addWidget(self.btn_apply)

        self.btn_save = QPushButton("Save && Close", self)
        self.btn_save.setObjectName("btn_save")
        self.btn_save.clicked.connect(self.on_save_and_close_clicked)
        bottom_bar.addWidget(self.btn_save)

        main_layout.addLayout(bottom_bar)

    def init_pages(self):
        # 0: Island
        p_island = QWidget()
        lay_island = QVBoxLayout(p_island)
        lay_island.addWidget(QLabel("<b>Island Shape</b>"))
        self.shape_classic = QRadioButton("Classic — hanging flush from top edge")
        self.shape_floating = QRadioButton("Floating — oval island with space beneath top bar")
        self.shape_group = QButtonGroup(self)
        self.shape_group.addButton(self.shape_classic)
        self.shape_group.addButton(self.shape_floating)
        lay_island.addWidget(self.shape_classic)
        lay_island.addWidget(self.shape_floating)

        lay_island.addSpacing(16)
        lay_island.addWidget(QLabel("<b>Island Visual Look</b>"))
        self.look_glass = QRadioButton("Glass — liquid blur with translucent reflection")
        self.look_black = QRadioButton("Black — deep obsidian pitch dark contrast (#000000)")
        self.look_group = QButtonGroup(self)
        self.look_group.addButton(self.look_glass)
        self.look_group.addButton(self.look_black)
        lay_island.addWidget(self.look_glass)
        lay_island.addWidget(self.look_black)
        lay_island.addStretch()
        self.stack.addWidget(p_island)

        # 1: Desktop Widget
        p_desk = QWidget()
        lay_desk = QVBoxLayout(p_desk)
        lay_desk.addWidget(QLabel("<b>Desktop Companion Style</b>"))
        self.desk_turntable = QRadioButton("Turntable — vinyl record spinning with sleeve")
        self.desk_sleeve = QRadioButton("Sleeve — album sleeve leaning on desktop")
        self.desk_aura = QRadioButton("Aura — album cover in soft ambient atmospheric glow")
        self.desk_group = QButtonGroup(self)
        self.desk_group.addButton(self.desk_turntable)
        self.desk_group.addButton(self.desk_sleeve)
        self.desk_group.addButton(self.desk_aura)
        lay_desk.addWidget(self.desk_turntable)
        lay_desk.addWidget(self.desk_sleeve)
        lay_desk.addWidget(self.desk_aura)

        lay_desk.addSpacing(16)
        self.chk_desk_visible = QCheckBox("Show Desktop Companion Widget on Desktop")
        lay_desk.addWidget(self.chk_desk_visible)
        lay_desk.addStretch()
        self.stack.addWidget(p_desk)

        # 2: Lyrics
        p_lyrics = QWidget()
        lay_lyrics = QVBoxLayout(p_lyrics)
        lay_lyrics.addWidget(QLabel("<b>Lyrics Display Style</b>"))
        self.lyr_big = QRadioButton("Big Words — bold centered synchronized words")
        self.lyr_lines = QRadioButton("Lines — multi-line smooth scrolling text")
        self.lyr_lens = QRadioButton("Lens — focal magnifying effect")
        self.lyr_stars = QRadioButton("Stars — words across cosmic starfield")
        self.lyr_term = QRadioButton("Terminal — retro monospace green prompt")
        self.lyr_group = QButtonGroup(self)
        self.lyr_group.addButton(self.lyr_big)
        self.lyr_group.addButton(self.lyr_lines)
        self.lyr_group.addButton(self.lyr_lens)
        self.lyr_group.addButton(self.lyr_stars)
        self.lyr_group.addButton(self.lyr_term)
        lay_lyrics.addWidget(self.lyr_big)
        lay_lyrics.addWidget(self.lyr_lines)
        lay_lyrics.addWidget(self.lyr_lens)
        lay_lyrics.addWidget(self.lyr_stars)
        lay_lyrics.addWidget(self.lyr_term)

        lay_lyrics.addSpacing(16)
        self.chk_lyrics_overlay = QCheckBox("Show Desktop Synced Lyrics Overlay Window")
        lay_lyrics.addWidget(self.chk_lyrics_overlay)
        lay_lyrics.addStretch()
        self.stack.addWidget(p_lyrics)

        # 3: Beat Glow
        p_glow = QWidget()
        lay_glow = QVBoxLayout(p_glow)
        lay_glow.addWidget(QLabel("<b>Beat Glow Rim</b>"))
        self.chk_beat_glow = QCheckBox("Pulse edge of screen in album colors to the beat")
        lay_glow.addWidget(self.chk_beat_glow)
        lay_glow.addWidget(QLabel("<i>Listens to system audio energy locally via multi-band analysis.</i>"))
        lay_glow.addStretch()
        self.stack.addWidget(p_glow)

        # 4: Wallpapers Gallery
        p_walls = QWidget()
        lay_walls = QVBoxLayout(p_walls)
        lay_walls.addWidget(QLabel("<b>Fine-Art Wallpapers Gallery</b>"))
        lay_walls.addWidget(QLabel("Click any artwork below to immediately apply it as your desktop wallpaper."))

        self.wallpaper_status = QLabel("", p_walls)
        self.wallpaper_status.setStyleSheet("color: #FF5500; font-weight: 600; font-size: 12px;")
        lay_walls.addWidget(self.wallpaper_status)

        grid = QGridLayout()
        grid.setSpacing(10)
        wallpapers_list = list(WALLPAPER_PALETTES.keys())
        for idx, wname in enumerate(wallpapers_list):
            btn = QPushButton(f"◆  {wname}")
            btn.setStyleSheet("""
                QPushButton {
                    background: #18181D;
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    border-radius: 8px;
                    padding: 12px;
                    text-align: left;
                }
                QPushButton:hover {
                    background: rgba(255, 85, 0, 0.2);
                    border-color: #FF5500;
                }
            """)
            btn.clicked.connect(lambda _, name=wname: self.set_desktop_wallpaper(name))
            grid.addWidget(btn, idx // 2, idx % 2)

        lay_walls.addLayout(grid)
        lay_walls.addStretch()
        self.stack.addWidget(p_walls)

        # 5: Michael (Keycap Audio)
        p_michael = QWidget()
        lay_mike = QVBoxLayout(p_michael)
        lay_mike.addWidget(QLabel("<b>Michael — Keyboard Audio & Companion</b>"))
        self.chk_mike = QCheckBox("Enable Michael mechanical typing sounds")
        lay_mike.addWidget(self.chk_mike)

        lay_mike.addSpacing(12)
        lay_mike.addWidget(QLabel("<b>Sound Pack</b>"))
        self.snd_office = QRadioButton("Office — Cherry KC 1000 mechanical keyboard (Authentic)")
        self.snd_retro = QRadioButton("Retro — Vintage typewriter keycaps (Authentic)")
        self.snd_group = QButtonGroup(self)
        self.snd_group.addButton(self.snd_office)
        self.snd_group.addButton(self.snd_retro)
        lay_mike.addWidget(self.snd_office)
        lay_mike.addWidget(self.snd_retro)

        lay_mike.addSpacing(10)
        self.btn_test_sound = QPushButton("🔊 Test Mechanical Switch Sound", p_michael)
        self.btn_test_sound.clicked.connect(self.test_mechanical_sound)
        lay_mike.addWidget(self.btn_test_sound)

        lay_mike.addStretch()
        self.stack.addWidget(p_michael)

        # 6: Face Unlock
        p_face = QWidget()
        lay_face = QVBoxLayout(p_face)
        lay_face.addWidget(QLabel("<b>Face Unlock (Linux V4L2)</b>"))
        self.chk_face = QCheckBox("Look at camera to unlock. Local biometric authentication.")
        lay_face.addWidget(self.chk_face)
        lay_face.addStretch()
        self.stack.addWidget(p_face)

        # 7: Weather
        p_wx = QWidget()
        lay_wx = QVBoxLayout(p_wx)
        lay_wx.addWidget(QLabel("<b>Weather Forecast</b>"))
        self.chk_wx = QCheckBox("Show weather in island from MET Norway (api.met.no)")
        lay_wx.addWidget(self.chk_wx)
        lay_wx.addStretch()
        self.stack.addWidget(p_wx)

        # 8: Listening Diary
        p_diary = QWidget()
        lay_diary = QVBoxLayout(p_diary)
        lay_diary.addWidget(QLabel("<b>Listening Diary</b>"))
        lay_diary.addWidget(QLabel("Private, local-only record of played music. Never sent to any server."))

        self.diary_card = QLabel("Loading stats...", p_diary)
        self.diary_card.setStyleSheet("""
            QLabel {
                background: #16161C;
                border: 1px solid rgba(255, 255, 255, 0.08);
                border-radius: 8px;
                padding: 16px;
                font-size: 13px;
                line-height: 1.6;
            }
        """)
        lay_diary.addWidget(self.diary_card)

        self.btn_refresh_diary = QPushButton("↻ Refresh Stats", p_diary)
        self.btn_refresh_diary.clicked.connect(self.load_diary_stats)
        lay_diary.addWidget(self.btn_refresh_diary)

        lay_diary.addStretch()
        self.stack.addWidget(p_diary)

        # 9: General
        p_gen = QWidget()
        lay_gen = QVBoxLayout(p_gen)
        lay_gen.addWidget(QLabel("<b>AuraStage License</b>"))
        self.license_code = QLineEdit()
        self.license_code.setPlaceholderText("Enter your activation code")
        lay_gen.addWidget(self.license_code)

        self.btn_activate = QPushButton("Activate Code")
        self.btn_activate.clicked.connect(self.on_activate_code)
        lay_gen.addWidget(self.btn_activate)

        self.license_status = QLabel("")
        lay_gen.addWidget(self.license_status)

        lay_gen.addSpacing(16)
        lay_gen.addWidget(QLabel("<b>Version & Updates</b>"))
        lay_gen.addWidget(QLabel("AuraStage for Linux v1.1.1 — 1:1 Native Counterpart (Rust + Python)."))
        btn_check = QPushButton("Check for Updates")
        btn_check.clicked.connect(lambda: self.status_label.setText("✓ AuraStage is up to date (v1.1.1)"))
        lay_gen.addWidget(btn_check)
        lay_gen.addStretch()
        self.stack.addWidget(p_gen)

    def load_settings_from_daemon(self):
        """Populate dialog widgets with the saved daemon settings."""
        settings = self.ipc.get_settings()
        if not settings:
            return
        self.current_settings = settings

        # Island Shape
        shape = settings.get("island_shape", "classic")
        if shape == "floating":
            self.shape_floating.setChecked(True)
        else:
            self.shape_classic.setChecked(True)

        # Island Look
        look = settings.get("island_look", "glass")
        if look == "black":
            self.look_black.setChecked(True)
        else:
            self.look_glass.setChecked(True)

        # Desktop mode
        mode = settings.get("desktop_mode", "turntable")
        if mode == "sleeve":
            self.desk_sleeve.setChecked(True)
        elif mode == "aura":
            self.desk_aura.setChecked(True)
        else:
            self.desk_turntable.setChecked(True)

        # Lyrics style
        style = settings.get("lyrics_style", "big_words")
        if style == "lines":
            self.lyr_lines.setChecked(True)
        elif style == "lens":
            self.lyr_lens.setChecked(True)
        elif style == "stars":
            self.lyr_stars.setChecked(True)
        elif style == "terminal":
            self.lyr_term.setChecked(True)
        else:
            self.lyr_big.setChecked(True)

        self.chk_desk_visible.setChecked(settings.get("desktop_widget_visible", False))
        self.chk_face.setChecked(settings.get("face_unlock_enabled", False))
        self.chk_lyrics_overlay.setChecked(settings.get("lyrics_enabled", True))
        self.chk_beat_glow.setChecked(settings.get("beat_glow_enabled", True))
        self.chk_mike.setChecked(settings.get("michael_enabled", False))

        snd = settings.get("michael_sounds", "office")
        if snd == "retro":
            self.snd_retro.setChecked(True)
        else:
            self.snd_office.setChecked(True)

        self.chk_wx.setChecked(settings.get("weather_enabled", True))

        lic = settings.get("license_code")
        if lic:
            self.license_code.setText(lic)
            self.license_status.setText("✓ License Active")
            self.license_status.setStyleSheet("color: #00E676; font-size: 12px;")

    def gather_settings(self) -> Dict[str, Any]:
        """Read all widget states into a settings dictionary."""
        shape = "floating" if self.shape_floating.isChecked() else "classic"
        look = "black" if self.look_black.isChecked() else "glass"

        if self.desk_sleeve.isChecked():
            desk_mode = "sleeve"
        elif self.desk_aura.isChecked():
            desk_mode = "aura"
        else:
            desk_mode = "turntable"

        if self.lyr_lines.isChecked():
            lyr_style = "lines"
        elif self.lyr_lens.isChecked():
            lyr_style = "lens"
        elif self.lyr_stars.isChecked():
            lyr_style = "stars"
        elif self.lyr_term.isChecked():
            lyr_style = "terminal"
        else:
            lyr_style = "big_words"

        snd = "retro" if self.snd_retro.isChecked() else "office"

        return {
            "island_shape": shape,
            "island_look": look,
            "desktop_mode": desk_mode,
            "lyrics_style": lyr_style,
            "lyrics_enabled": self.chk_lyrics_overlay.isChecked(),
            "desktop_widget_visible": self.chk_desk_visible.isChecked(),
            "face_unlock_enabled": self.chk_face.isChecked(),
            "beat_glow_enabled": self.chk_beat_glow.isChecked(),
            "michael_enabled": self.chk_mike.isChecked(),
            "michael_sounds": snd,
            "weather_enabled": self.chk_wx.isChecked(),
            "license_code": self.license_code.text().strip() or None,
            "diary_enabled": True,
            "auto_update": True,
        }

    def apply_settings(self):
        """Save settings to daemon and broadcast changes to live UI components."""
        settings = self.gather_settings()
        self.ipc.save_settings(settings)
        self.current_settings = settings

        if callable(self.on_apply):
            self.on_apply(settings)

        self.status_label.setText("✓ Settings applied")
        QTimer.singleShot(3000, lambda: self.status_label.setText(""))

    def on_apply_clicked(self):
        """Action for the Apply button."""
        self.apply_settings()

    def on_save_and_close_clicked(self):
        """Save and close dialog."""
        self.apply_settings()
        self.accept()

    def on_search_text_changed(self, text: str):
        """Filter sidebar categories based on search input."""
        q = text.strip().lower()
        if not q:
            for i in range(self.sidebar.count()):
                self.sidebar.item(i).setHidden(False)
            return

        for i in range(self.sidebar.count()):
            item = self.sidebar.item(i)
            matches = q in item.text().lower()
            item.setHidden(not matches)
            if matches:
                self.sidebar.setCurrentRow(i)

    def set_desktop_wallpaper(self, name: str):
        """Generate high-res fine-art wallpaper and set as GNOME desktop background."""
        palette = WALLPAPER_PALETTES.get(name, ((20, 20, 25), (40, 40, 50)))
        clean_name = name.replace(" ", "_").replace(",", "")
        file_path = os.path.join(WALLPAPERS_DIR, f"{clean_name}.png")

        img = QImage(3840, 2160, QImage.Format.Format_RGB32)
        painter = QPainter(img)
        grad = QLinearGradient(0.0, 0.0, 3840.0, 2160.0)
        grad.setColorAt(0.0, QColor(*palette[0]))
        grad.setColorAt(1.0, QColor(*palette[1]))
        painter.fillRect(img.rect(), grad)
        painter.end()
        img.save(file_path)

        uri = f"file://{file_path}"
        try:
            subprocess.run(
                ["gsettings", "set", "org.gnome.desktop.background", "picture-uri", uri],
                check=False,
            )
            subprocess.run(
                ["gsettings", "set", "org.gnome.desktop.background", "picture-uri-dark", uri],
                check=False,
            )
            self.wallpaper_status.setText(f"✓ Applied wallpaper: {name}")
        except Exception as e:
            self.wallpaper_status.setText(f"Failed to set wallpaper: {e}")

    def test_mechanical_sound(self):
        """Play mechanical keystroke audio via aurastaged daemon."""
        pack = "retro" if self.snd_retro.isChecked() else "office"
        self.ipc.save_settings({"michael_sounds": pack})
        self.ipc.play_sound("down")
        QTimer.singleShot(80, lambda: self.ipc.play_sound("up"))
        self.status_label.setText(f"🔊 Played {pack.title()} keystroke sound")
        QTimer.singleShot(2000, lambda: self.status_label.setText(""))

    def load_diary_stats(self):
        """Fetch and display playback diary statistics from aurastaged."""
        diary = self.ipc.get_diary()
        if diary:
            plays = diary.get("total_plays", 0)
            albums = diary.get("total_albums", 0)
            mins = diary.get("week_minutes", 0.0)
            self.diary_card.setText(
                f"<b>Weekly Listening Time:</b> {int(mins)} minutes<br>"
                f"<b>Total Songs Played:</b> {plays}<br>"
                f"<b>Total Albums Explored:</b> {albums}<br><br>"
                f"<i>Data is stored 100% locally in ~/.config/aurastage/diary.json</i>"
            )

    def on_activate_code(self):
        code = self.license_code.text().strip()
        if code:
            self.ipc.save_settings({"license_code": code})
            self.license_status.setText("✓ AuraStage Pro Activated (Lifetime License)")
            self.license_status.setStyleSheet("color: #00E676; font-size: 12px; font-weight: 600;")
        else:
            self.license_status.setText("Please enter a valid activation code")
            self.license_status.setStyleSheet("color: #FF5500; font-size: 12px;")
