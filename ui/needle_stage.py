#!/usr/bin/env python3
"""
Needle Linux: Native GPU-Accelerated Desktop Stage.
Runs the 1:1 motion graphics lyrics & turntable engine inside a movable,
resizable GTK4 + WebKitGTK 6.0 native window.
"""

import os
import signal
import sys

# Ensure project root is on PYTHONPATH
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from ui.bridge_server import PORT, start_bridge_server


def run_webkit_gtk_stage():
    import gi

    gi.require_version("Gtk", "4.0")
    gi.require_version("WebKit", "6.0")
    from gi.repository import GLib, Gtk, WebKit

    # Start local REST & static bridge server
    start_bridge_server(PORT)
    stage_url = f"http://127.0.0.1:{PORT}/index.html"

    app = Gtk.Application(application_id="com.needlemac.needle-linux")

    def on_activate(application):
        # Create movable, resizable GTK4 window
        window = Gtk.ApplicationWindow(application=application)
        window.set_title("Needle — Ambient Music Companion")
        window.set_default_size(1200, 800)

        # WebKit 6.0 configuration with hardware acceleration & WebGL
        settings = WebKit.Settings()
        settings.set_enable_webgl(True)
        settings.set_enable_developer_extras(True)
        settings.set_enable_smooth_scrolling(True)
        settings.set_hardware_acceleration_policy(
            WebKit.HardwareAccelerationPolicy.ALWAYS
        )

        web_view = WebKit.WebView(settings=settings)
        web_view.load_uri(stage_url)

        window.set_child(web_view)
        window.present()

    app.connect("activate", on_activate)
    # Handle Ctrl+C gracefully
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGINT, lambda: app.quit())
    app.run(sys.argv)


def run_browser_fallback():
    import webbrowser

    start_bridge_server(PORT)
    stage_url = f"http://127.0.0.1:{PORT}/index.html"
    print(f"Launching Needle in desktop browser at {stage_url}")
    webbrowser.open(stage_url)


if __name__ == "__main__":
    try:
        run_webkit_gtk_stage()
    except Exception as e:
        print(f"WebKitGTK launch failed ({e}), falling back to desktop browser...")
        run_browser_fallback()
