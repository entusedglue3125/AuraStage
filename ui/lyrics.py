"""
AuraStage Lyrics Viewer: Word-by-word synchronized lyrics display with 5 visual styles.
Styles: Lines, Big Words, Lens, Stars, Terminal.
"""

from typing import Optional
from PyQt6.QtCore import Qt, QTimer
from PyQt6.QtGui import QColor, QFont, QPainter
from PyQt6.QtWidgets import QLabel, QVBoxLayout, QWidget
from ipc_client import AuraStageIpcClient


class LyricsWindow(QWidget):
    """Full-screen or floating synchronized lyrics overlay window."""

    def __init__(self, ipc: AuraStageIpcClient, style: str = "big_words"):
        super().__init__()
        self.ipc = ipc
        self.style = style

        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.WindowStaysOnTopHint
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setFixedSize(600, 300)

        self.layout = QVBoxLayout(self)
        self.layout.setAlignment(Qt.AlignmentFlag.AlignCenter)

        self.label = QLabel("♪", self)
        self.label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.label.setWordWrap(True)
        self.apply_style()

        self.layout.addWidget(self.label)
        self.setCursor(Qt.CursorShape.OpenHandCursor)
        self._drag_pos = None

        self.timer = QTimer(self)
        self.timer.timeout.connect(self.on_tick)
        self.timer.start(150)

    def mousePressEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self._drag_pos = event.globalPosition().toPoint() - self.pos()
            self.setCursor(Qt.CursorShape.ClosedHandCursor)
            event.accept()

    def mouseMoveEvent(self, event):
        if event.buttons() & Qt.MouseButton.LeftButton and self._drag_pos is not None:
            self.move(event.globalPosition().toPoint() - self._drag_pos)
            event.accept()

    def mouseReleaseEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self.setCursor(Qt.CursorShape.OpenHandCursor)
            self._drag_pos = None
            event.accept()

    def mouseDoubleClickEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self.hide()
            event.accept()

    def set_style(self, style: str):
        self.style = style
        self.apply_style()

    def apply_style(self):
        if self.style == "terminal":
            self.label.setStyleSheet("""
                color: #00FF66;
                font-family: 'JetBrains Mono', 'Courier New', monospace;
                font-size: 20px;
                background: rgba(0, 0, 0, 0.85);
                border: 1px solid #00AA44;
                border-radius: 8px;
                padding: 16px;
            """)
        elif self.style == "stars":
            self.label.setStyleSheet("""
                color: #BBE1FA;
                font-family: 'Geist', sans-serif;
                font-size: 26px;
                font-weight: 300;
                background: rgba(10, 15, 30, 0.85);
                border-radius: 16px;
                padding: 16px;
            """)
        elif self.style == "lines":
            self.label.setStyleSheet("""
                color: #FFFFFF;
                font-family: 'Geist', sans-serif;
                font-size: 22px;
                font-weight: 500;
                background: rgba(15, 15, 18, 0.85);
                border-radius: 14px;
                padding: 14px;
            """)
        else:  # big_words or lens
            self.label.setStyleSheet("""
                color: #FFFFFF;
                font-family: 'Instrument Sans', 'Geist', sans-serif;
                font-size: 34px;
                font-weight: 700;
                background: rgba(15, 15, 18, 0.85);
                border-radius: 16px;
                padding: 20px;
            """)

    def on_tick(self):
        data = self.ipc.get_lyrics()
        line = data.get("current_line")
        if line:
            if self.style == "terminal":
                self.label.setText(f"> {line}_")
            else:
                self.label.setText(line)
        else:
            state = self.ipc.get_state()
            if state and state.get("track") and state["track"].get("title"):
                self.label.setText(state["track"]["title"])
            else:
                self.label.setText("♪")
