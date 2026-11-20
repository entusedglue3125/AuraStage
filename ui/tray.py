"""
AuraStage System Tray: Status icon and context menu.
"""

from PyQt6.QtWidgets import QSystemTrayIcon, QMenu
from PyQt6.QtGui import QIcon, QPixmap, QPainter, QColor
from PyQt6.QtCore import Qt, QPoint
from ipc_client import AuraStageIpcClient


class AuraStageSystemTray(QSystemTrayIcon):
    """System tray icon and interactive menu."""

    def __init__(self, ipc: AuraStageIpcClient, on_open_settings, on_open_lyrics, on_open_widget, parent=None):
        super().__init__(parent)
        self.ipc = ipc
        self.on_open_settings = on_open_settings
        self.on_open_lyrics = on_open_lyrics
        self.on_open_widget = on_open_widget

        self.setIcon(self.create_tray_icon())
        self.setToolTip("AuraStage — a record player for your Linux desktop")

        self.menu = QMenu()
        self.init_menu()
        self.setContextMenu(self.menu)
        self.activated.connect(self.on_tray_activated)

    def on_tray_activated(self, reason):
        if reason in (
            QSystemTrayIcon.ActivationReason.Trigger,
            QSystemTrayIcon.ActivationReason.DoubleClick,
        ):
            if callable(self.on_open_settings):
                self.on_open_settings()

    def create_tray_icon(self) -> QIcon:
        """Create a crisp 22x22 record player icon."""
        pixmap = QPixmap(22, 22)
        pixmap.fill(Qt.GlobalColor.transparent)

        painter = QPainter(pixmap)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)

        # Vinyl outer
        painter.setBrush(QColor(18, 18, 18))
        painter.setPen(QColor(60, 60, 60))
        painter.drawEllipse(QPoint(11, 11), 9, 9)

        # Center label
        painter.setBrush(QColor(255, 85, 0))  # #FF5500
        painter.setPen(Qt.PenStyle.NoPen)
        painter.drawEllipse(QPoint(11, 11), 3, 3)

        painter.end()
        return QIcon(pixmap)

    def init_menu(self):
        self.track_action = self.menu.addAction("AuraStage: Not Playing")
        self.track_action.setEnabled(False)

        self.menu.addSeparator()
        self.play_action = self.menu.addAction("Play / Pause")
        self.play_action.triggered.connect(lambda: self.ipc.player_action("play_pause"))

        self.next_action = self.menu.addAction("Next Track")
        self.next_action.triggered.connect(lambda: self.ipc.player_action("next"))

        self.prev_action = self.menu.addAction("Previous Track")
        self.prev_action.triggered.connect(lambda: self.ipc.player_action("previous"))

        self.menu.addSeparator()
        self.lyrics_action = self.menu.addAction("Show Lyrics Overlay")
        self.lyrics_action.triggered.connect(self.on_open_lyrics)

        self.widget_action = self.menu.addAction("Toggle Desktop Turntable")
        self.widget_action.triggered.connect(self.on_open_widget)

        self.settings_action = self.menu.addAction("Settings...")
        self.settings_action.triggered.connect(self.on_open_settings)

        self.menu.addSeparator()
        self.quit_action = self.menu.addAction("Quit AuraStage")
        self.quit_action.triggered.connect(self.parent().close if self.parent() else lambda: None)

    def update_track(self, title: str, artist: str, playing: bool):
        if title:
            self.track_action.setText(f"{title} — {artist}")
            self.play_action.setText("Pause" if playing else "Play")
        else:
            self.track_action.setText("AuraStage: Not Playing")
            self.play_action.setText("Play")
