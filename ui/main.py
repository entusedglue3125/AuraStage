"""
AuraStage Desktop Client: Main entry point.
"""

import os
import subprocess
import sys
import time

from PyQt6.QtCore import QTimer
from PyQt6.QtWidgets import QApplication

from desktop_widget import DesktopWidgetWindow
from ipc_client import AuraStageIpcClient
from island import IslandHUDWindow
from lyrics import LyricsWindow
from settings_dialog import SettingsDialog
from tray import AuraStageSystemTray


def ensure_daemon_running(ipc: AuraStageIpcClient):
    """Ensure aurastaged daemon is running; if not, spawn it in the background."""
    if ipc.is_daemon_running():
        return

    # Path to aurastaged binary in target/debug or target/release
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    aurastaged_path = os.path.join(repo_root, "target", "debug", "aurastaged")
    if not os.path.exists(aurastaged_path):
        aurastaged_path = os.path.join(repo_root, "target", "release", "aurastaged")

    if os.path.exists(aurastaged_path):
        subprocess.Popen(
            [aurastaged_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
        # Give daemon a brief moment to bind Unix socket
        time.sleep(0.5)


import fcntl


def acquire_single_instance_lock():
    """Ensure only a single instance of AuraStage UI runs at any time."""
    runtime_dir = os.environ.get("XDG_RUNTIME_DIR", "/tmp")
    lock_file = os.path.join(runtime_dir, "aurastage.lock")
    try:
        fd = os.open(lock_file, os.O_CREAT | os.O_RDWR, 0o600)
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return fd
    except (IOError, BlockingIOError, OSError):
        print("AuraStage UI is already running.")
        sys.exit(0)


def main():
    _lock = acquire_single_instance_lock()
    app = QApplication(sys.argv)
    app.setApplicationName("AuraStage")
    app.setQuitOnLastWindowClosed(False)

    ipc = AuraStageIpcClient()
    ensure_daemon_running(ipc)

    desktop_widget = DesktopWidgetWindow(ipc, mode="turntable")
    lyrics_window = LyricsWindow(ipc, style="big_words")

    def toggle_settings():
        if settings_dialog.isVisible():
            settings_dialog.hide()
        else:
            settings_dialog.show()

    def toggle_lyrics():
        if lyrics_window.isVisible():
            lyrics_window.hide()
        else:
            screen = QApplication.primaryScreen()
            if screen:
                geom = screen.geometry()
                lyrics_window.move(
                    geom.x() + (geom.width() - lyrics_window.width()) // 2,
                    geom.y() + (geom.height() - lyrics_window.height()) // 2 + 120,
                )
            lyrics_window.show()

    def toggle_widget():
        if desktop_widget.isVisible():
            desktop_widget.hide()
        else:
            desktop_widget.show()

    # Instantiate Island HUD with lyrics toggle and settings callback
    island = IslandHUDWindow(
        ipc,
        on_toggle_lyrics=toggle_lyrics,
        on_open_settings=toggle_settings,
    )
    island.show()

    def on_settings_applied(settings: dict):
        """Immediately apply user settings across all active UI components."""
        island.apply_settings(settings)
        desktop_widget.set_mode(settings.get("desktop_mode", "turntable"))
        if settings.get("desktop_widget_visible", False):
            desktop_widget.show()
        else:
            desktop_widget.hide()

        lyrics_window.set_style(settings.get("lyrics_style", "big_words"))
        if settings.get("lyrics_enabled", False):
            if not lyrics_window.isVisible():
                toggle_lyrics()
        else:
            lyrics_window.hide()

    settings_dialog = SettingsDialog(ipc, on_apply=on_settings_applied)

    # Apply saved settings on launch
    initial_settings = ipc.get_settings()
    if initial_settings:
        island.apply_settings(initial_settings)
        desktop_widget.set_mode(initial_settings.get("desktop_mode", "turntable"))
        if initial_settings.get("desktop_widget_visible", False):
            desktop_widget.show()
        lyrics_window.set_style(initial_settings.get("lyrics_style", "big_words"))

    tray = AuraStageSystemTray(
        ipc=ipc,
        on_open_settings=toggle_settings,
        on_open_lyrics=toggle_lyrics,
        on_open_widget=toggle_widget,
    )
    tray.show()

    # Periodic tray track title sync
    def sync_tray():
        state = ipc.get_state()
        if state and state.get("track"):
            t = state["track"]
            tray.update_track(
                t.get("title", ""), t.get("artist", ""), t.get("playing", False)
            )
        else:
            tray.update_track("", "", False)

    sync_timer = QTimer()
    sync_timer.timeout.connect(sync_tray)
    sync_timer.start(500)

    sys.exit(app.exec())


if __name__ == "__main__":
    main()
