"""
AuraStage Desktop Widget: Turntable, Sleeve, and Aura desktop companion modes.
"""

import math
from typing import Optional
from PyQt6.QtCore import QPoint, QRect, QSize, Qt, QTimer
from PyQt6.QtGui import QColor, QFont, QPainter, QPen, QRadialGradient
from PyQt6.QtWidgets import QHBoxLayout, QLabel, QVBoxLayout, QWidget
from ipc_client import AuraStageIpcClient


class DesktopWidgetWindow(QWidget):
    """Floating transparent desktop music widget with Turntable, Sleeve, and Aura modes."""

    def __init__(self, ipc: AuraStageIpcClient, mode: str = "turntable"):
        super().__init__()
        self.ipc = ipc
        self.mode = mode
        self.angle = 0.0
        self.drag_pos: Optional[QPoint] = None

        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.SubWindow
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setFixedSize(260, 260)

        # Bottom right desktop position default
        self.move(100, 100)

        self.timer = QTimer(self)
        self.timer.timeout.connect(self.on_tick)
        self.timer.start(50)

    def on_tick(self):
        state = self.ipc.get_state()
        if state and state.get("track") and state["track"].get("playing"):
            self.angle = (self.angle + 1.2) % 360.0
            self.update()

    def set_mode(self, mode: str):
        self.mode = mode.lower()
        self.update()

    def mousePressEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self.drag_pos = event.globalPosition().toPoint() - self.frameGeometry().topLeft()
            event.accept()

    def mouseMoveEvent(self, event):
        if event.buttons() == Qt.MouseButton.LeftButton and self.drag_pos:
            self.move(event.globalPosition().toPoint() - self.drag_pos)
            event.accept()

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)

        center = QPoint(130, 130)

        if self.mode == "aura":
            # Soft atmospheric glow radiating album colors
            grad = QRadialGradient(center, 120)
            grad.setColorAt(0.0, QColor(255, 85, 0, 120))
            grad.setColorAt(0.5, QColor(255, 120, 40, 50))
            grad.setColorAt(1.0, QColor(0, 0, 0, 0))
            painter.setBrush(grad)
            painter.setPen(Qt.PenStyle.NoPen)
            painter.drawEllipse(center, 120, 120)

        # Sleeve mode: Album jacket with vinyl sliding out
        if self.mode == "sleeve":
            # Vinyl disc peeking out towards the right
            vinyl_center = QPoint(155, 130)
            painter.save()
            painter.translate(vinyl_center)
            painter.rotate(self.angle)
            painter.setBrush(QColor(14, 14, 16))
            painter.setPen(QPen(QColor(30, 30, 34), 2))
            painter.drawEllipse(QPoint(0, 0), 75, 75)
            for r in [65, 55, 45]:
                painter.setPen(QPen(QColor(24, 24, 28), 1))
                painter.drawEllipse(QPoint(0, 0), r, r)
            painter.setBrush(QColor(255, 85, 0))
            painter.setPen(Qt.PenStyle.NoPen)
            painter.drawEllipse(QPoint(0, 0), 24, 24)
            painter.restore()

            # Front cardboard album sleeve
            sleeve_rect = QRect(20, 45, 170, 170)
            painter.setBrush(QColor(22, 22, 26))
            painter.setPen(QPen(QColor(255, 255, 255, 30), 1))
            painter.drawRoundedRect(sleeve_rect, 10, 10)

            # Sleeve artwork accent
            art_rect = QRect(30, 55, 150, 150)
            painter.setBrush(QColor(15, 15, 18))
            painter.setPen(Qt.PenStyle.NoPen)
            painter.drawRoundedRect(art_rect, 6, 6)

            # Sleeve title
            painter.setPen(QPen(QColor(255, 255, 255, 200), 1))
            painter.setFont(QFont("Geist", 10, QFont.Weight.Bold))
            painter.drawText(art_rect.adjusted(12, 12, -12, -12), Qt.AlignmentFlag.AlignTop | Qt.AlignmentFlag.AlignLeft, "AuraStage\nVinyl")
            return

        # Vinyl Record Disc (180px diameter for turntable & aura)
        painter.save()
        painter.translate(center)
        painter.rotate(self.angle)

        painter.setBrush(QColor(14, 14, 16))
        painter.setPen(QPen(QColor(30, 30, 34), 2))
        painter.drawEllipse(QPoint(0, 0), 90, 90)

        # Vinyl Grooves
        for r in [80, 72, 64, 56]:
            painter.setPen(QPen(QColor(24, 24, 28), 1))
            painter.drawEllipse(QPoint(0, 0), r, r)

        # Center Album Art / Label
        painter.setBrush(QColor(255, 85, 0))
        painter.setPen(Qt.PenStyle.NoPen)
        painter.drawEllipse(QPoint(0, 0), 32, 32)

        # Spindle
        painter.setBrush(QColor(5, 5, 6))
        painter.drawEllipse(QPoint(0, 0), 4, 4)

        painter.restore()

        # AuraStage Arm (turntable mode)
        if self.mode == "turntable":
            painter.setPen(QPen(QColor(200, 200, 200), 3))
            painter.drawLine(220, 30, 150, 100)
            painter.setBrush(QColor(255, 85, 0))
            painter.drawEllipse(QPoint(150, 100), 4, 4)
