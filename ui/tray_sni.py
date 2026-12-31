"""Native D-Bus StatusNotifierItem (SNI) + DBusMenu quick-menu tray for AuraStage."""

from __future__ import annotations

from typing import Any, Callable, Dict, List, Optional

STYLE_LABELS: Dict[str, str] = {
    "big_words": "Big Words",
    "lines": "Lines",
    "lens": "Fisheye",
    "stars": "Stars",
    "terminal": "Codestyle",
    "ship": "Ship",
    "flow": "Ship",
    "visual": "Visual",
    "branches": "Branches",
    "web": "Web",
    "constellation": "Cosmos",
    "bubble": "Messages",
    "glyphs": "Glyphs",
}

SNI_XML = """
<node>
  <interface name="org.kde.StatusNotifierItem">
    <property name="Category" type="s" access="read"/>
    <property name="Id" type="s" access="read"/>
    <property name="Title" type="s" access="read"/>
    <property name="Status" type="s" access="read"/>
    <property name="IconName" type="s" access="read"/>
    <property name="IconThemePath" type="s" access="read"/>
    <property name="ToolTip" type="(sa(iiay)ss)" access="read"/>
    <property name="ItemIsMenu" type="b" access="read"/>
    <property name="Menu" type="o" access="read"/>
    <method name="Activate">
      <arg name="x" type="i" direction="in"/>
      <arg name="y" type="i" direction="in"/>
    </method>
    <method name="SecondaryActivate">
      <arg name="x" type="i" direction="in"/>
      <arg name="y" type="i" direction="in"/>
    </method>
    <signal name="NewStatus">
      <arg name="status" type="s"/>
    </signal>
  </interface>
</node>
"""

DBUSMENU_XML = """
<node>
  <interface name="com.canonical.dbusmenu">
    <property name="Version" type="u" access="read"/>
    <property name="TextDirection" type="s" access="read"/>
    <property name="Status" type="s" access="read"/>
    <method name="GetLayout">
      <arg name="parentId" type="i" direction="in"/>
      <arg name="recursionDepth" type="i" direction="in"/>
      <arg name="propertyNames" type="as" direction="in"/>
      <arg name="revision" type="u" direction="out"/>
      <arg name="layout" type="(ia{sv}av)" direction="out"/>
    </method>
    <method name="GetGroupProperties">
      <arg name="ids" type="ai" direction="in"/>
      <arg name="propertyNames" type="as" direction="in"/>
      <arg name="properties" type="a(ia{sv})" direction="out"/>
    </method>
    <method name="GetProperty">
      <arg name="id" type="i" direction="in"/>
      <arg name="name" type="s" direction="in"/>
      <arg name="value" type="v" direction="out"/>
    </method>
    <method name="Event">
      <arg name="id" type="i" direction="in"/>
      <arg name="eventId" type="s" direction="in"/>
      <arg name="data" type="v" direction="in"/>
      <arg name="timestamp" type="u" direction="in"/>
    </method>
    <method name="AboutToShow">
      <arg name="id" type="i" direction="in"/>
      <arg name="needUpdate" type="b" direction="out"/>
    </method>
    <signal name="LayoutUpdated">
      <arg name="revision" type="u"/>
      <arg name="parent" type="i"/>
    </signal>
  </interface>
</node>
"""


def build_sni_menu_tree(
    settings: Dict[str, Any],
    displays: List[Dict[str, Any]],
    lyrics_edit: bool = False,
    update_state: Optional[Dict[str, Any]] = None,
    karaoke_on: bool = False,
) -> List[Dict[str, Any]]:
    """Build declarative mid-song tray quick-menu structure for SNI & tests."""
    cur_style = str(settings.get("style", "big_words"))
    raw_pinned = settings.get("pinnedStyles")
    pinned = raw_pinned if isinstance(raw_pinned, list) else ["big_words", "ship", "branches", "bubble"]
    lyrics_on = bool(settings.get("lyricsOverlayEnabled", True))
    edge_on = bool(settings.get("edgeGlowEnabled", True)) and str(settings.get("edgeGlowMode", "music_sync")) != "off"
    awake_on = bool(settings.get("keepScreenAwake", True))
    text_scale = int(settings.get("textScalePct", 100))
    mon_sel = str(settings.get("monitorSelection", "all")).lower()
    enabled_mons = [str(m) for m in (settings.get("enabledMonitors") or [])]
    cur_widget = str(settings.get("nowPlayingWidget", "top_island"))
    standby_on = bool(settings.get("standbyModeEnabled", False))
    cur_standby_design = str(settings.get("standbyDesign", "cover"))

    standby_children = [
        {
            "id": 170 + idx,
            "label": label,
            "toggle_type": "radio",
            "toggle_state": 1 if cur_standby_design == sdid else 0,
            "action": "set_standby_design",
            "payload": sdid,
        }
        for idx, (sdid, label) in enumerate((
            ("cover", "Big Cover (No Lyrics)"),
            ("turntable", "Turntable (No Lyrics)"),
            ("sleeve", "Vinyl Sleeve (No Lyrics)"),
            ("split", "Cover & Lyrics (Split)"),
        ))
    ]

    widget_children = [
        {
            "id": 150 + idx,
            "label": label,
            "toggle_type": "radio",
            "toggle_state": 1 if cur_widget == wid else 0,
            "action": "set_now_playing_widget",
            "payload": wid,
        }
        for idx, (wid, label) in enumerate((
            ("none", "None"),
            ("minimal_pill", "Minimal Pill"),
            ("vinyl_corner", "Vinyl Corner"),
            ("top_island", "Dynamic Island"),
        ))
    ]

    pinned_children: List[Dict[str, Any]] = []
    for idx, style_id in enumerate(pinned, start=100):
        label = STYLE_LABELS.get(str(style_id), str(style_id).title())
        pinned_children.append({
            "id": idx,
            "label": label,
            "toggle_type": "radio",
            "toggle_state": 1 if style_id == cur_style else 0,
            "action": "set_style",
            "payload": style_id,
        })
    if not pinned_children:
        pinned_children.append({
            "id": 100,
            "label": "Pin styles in Preview Window",
            "enabled": False,
        })

    size_children = []
    for idx, pct in enumerate((80, 100, 120, 140), start=200):
        size_children.append({
            "id": idx,
            "label": f"{pct}%{' (Default)' if pct == 100 else ''}",
            "toggle_type": "radio",
            "toggle_state": 1 if abs(text_scale - pct) <= 4 else 0,
            "action": "set_text_scale",
            "payload": pct,
        })

    display_children: List[Dict[str, Any]] = [
        {
            "id": 300,
            "label": "All Displays",
            "toggle_type": "radio",
            "toggle_state": 1 if mon_sel == "all" else 0,
            "action": "set_monitor_mode",
            "payload": "all",
        },
        {
            "id": 301,
            "label": "Primary Only",
            "toggle_type": "radio",
            "toggle_state": 1 if mon_sel == "primary" else 0,
            "action": "set_monitor_mode",
            "payload": "primary",
        },
    ]
    for idx, d in enumerate(displays or [], start=310):
        dname = str(d.get("name", f"Display-{idx}"))
        is_checked = (
            mon_sel == "all"
            or (mon_sel == "primary" and bool(d.get("primary")))
            or (mon_sel == "custom" and dname in enabled_mons)
        )
        display_children.append({
            "id": idx,
            "label": f"{dname}{' (Primary)' if d.get('primary') else ''}",
            "toggle_type": "checkmark",
            "toggle_state": 1 if is_checked else 0,
            "action": "toggle_monitor",
            "payload": dname,
        })

    return [
        {"id": 1, "label": "Open Verse", "action": "open_preview"},
        {"id": 2, "type": "separator"},
        {"id": 10, "label": "Pinned Styles", "children": pinned_children},
        {"id": 15, "label": "Now Playing Widget", "children": widget_children},
        {
            "id": 25,
            "label": "Standby Mode",
            "toggle_type": "checkmark",
            "toggle_state": 1 if standby_on else 0,
            "action": "toggle_standby",
        },
        {"id": 16, "label": "Standby Design", "children": standby_children},
        {
            "id": 27,
            "label": "Karaoke Mode",
            "toggle_type": "checkmark",
            "toggle_state": 1 if karaoke_on else 0,
            "action": "toggle_karaoke",
        },
        {
            "id": 20,
            "label": "Show/Hide Lyrics",
            "toggle_type": "checkmark",
            "toggle_state": 1 if lyrics_on else 0,
            "action": "toggle_lyrics",
        },
        {
            "id": 23,
            "label": "Move / Resize Lyrics",
            "toggle_type": "checkmark",
            "toggle_state": 1 if lyrics_edit else 0,
            "action": "toggle_lyrics_edit",
        },
        {
            "id": 24,
            "label": "Reset Lyrics Position",
            "action": "reset_lyrics_pos",
        },
        {
            "id": 21,
            "label": "Toggle Edge Glow",
            "toggle_type": "checkmark",
            "toggle_state": 1 if edge_on else 0,
            "action": "toggle_edge_glow",
        },
        {
            "id": 22,
            "label": "Keep Screen Awake",
            "toggle_type": "checkmark",
            "toggle_state": 1 if awake_on else 0,
            "action": "toggle_keep_awake",
        },
        {
            "id": 26,
            "label": "Notch Focus Mode",
            "toggle_type": "checkmark",
            "toggle_state": 1 if bool(settings.get("notchFocusMode", False)) else 0,
            "action": "toggle_notch_focus",
        },
        {"id": 30, "label": "Text Size", "children": size_children},
        {"id": 40, "label": "Displays", "children": display_children},
        {"id": 85, "type": "separator"},
        {
            "id": 86,
            "label": (
                f"Update Ready (v{update_state.get('latestVersion')})"
                if isinstance(update_state, dict)
                and update_state.get("status") in ("available", "ready")
                and update_state.get("latestVersion")
                else "Check for Updates..."
            ),
            "action": "check_updates",
        },
        {"id": 90, "type": "separator"},
        {"id": 99, "label": "Quit", "action": "quit"},
    ]


class AuraStageSniTray:
    """GDBus StatusNotifierItem + DBusMenu quick-menu tray server."""

    def __init__(
        self,
        get_settings_fn: Callable[[], Dict[str, Any]],
        get_displays_fn: Callable[[], List[Dict[str, Any]]],
        on_action_fn: Callable[[str, Any], None],
        get_lyrics_edit_fn: Optional[Callable[[], bool]] = None,
        get_update_state_fn: Optional[Callable[[], Dict[str, Any]]] = None,
        get_karaoke_enabled_fn: Optional[Callable[[], bool]] = None,
    ) -> None:
        self._get_settings = get_settings_fn
        self._get_displays = get_displays_fn
        self._on_action = on_action_fn
        self._get_lyrics_edit = get_lyrics_edit_fn or (lambda: False)
        self._get_update_state = get_update_state_fn or (lambda: {})
        self._get_karaoke_enabled = get_karaoke_enabled_fn or (lambda: False)
        self._revision = 1
        self._conn = None
        self._sni_reg_id = 0
        self._menu_reg_id = 0
        self._watch_id = 0
        self._item_map: Dict[int, Dict[str, Any]] = {}

    def _register_with_watcher(self) -> None:
        if not self._conn:
            return
        try:
            from gi.repository import Gio, GLib
            self._conn.call(
                "org.kde.StatusNotifierWatcher",
                "/StatusNotifierWatcher",
                "org.kde.StatusNotifierWatcher",
                "RegisterStatusNotifierItem",
                GLib.Variant("(s)", (self._conn.get_unique_name(),)),
                None,
                Gio.DBusCallFlags.NONE,
                1500,
                None,
                None,
            )
        except Exception:
            pass

    def start(self) -> bool:
        try:
            from gi.repository import Gio
        except Exception:
            return False

        try:
            self._conn = Gio.bus_get_sync(Gio.BusType.SESSION, None)
            sni_info = Gio.DBusNodeInfo.new_for_xml(SNI_XML).interfaces[0]
            menu_info = Gio.DBusNodeInfo.new_for_xml(DBUSMENU_XML).interfaces[0]

            self._sni_reg_id = self._conn.register_object(
                "/StatusNotifierItem",
                sni_info,
                self._on_sni_call,
                self._on_sni_prop,
                None,
            )
            self._menu_reg_id = self._conn.register_object(
                "/MenuBar",
                menu_info,
                self._on_menu_call,
                self._on_menu_prop,
                None,
            )

            self._register_with_watcher()
            self._watch_id = Gio.bus_watch_name_on_connection(
                self._conn,
                "org.kde.StatusNotifierWatcher",
                Gio.BusNameWatcherFlags.NONE,
                lambda *_args: self._register_with_watcher(),
                None,
            )
            return True
        except Exception as err:
            print(f"[AuraStage] SNI tray registration skipped: {err}")
            return False

    def stop(self) -> None:
        try:
            from gi.repository import Gio
            if self._watch_id:
                Gio.bus_unwatch_name(self._watch_id)
                self._watch_id = 0
        except Exception:
            pass
        if self._conn:
            try:
                if self._sni_reg_id:
                    self._conn.unregister_object(self._sni_reg_id)
                    self._sni_reg_id = 0
                if self._menu_reg_id:
                    self._conn.unregister_object(self._menu_reg_id)
                    self._menu_reg_id = 0
            except Exception:
                pass

    def notify_updated(self) -> None:
        self._revision += 1
        if not self._conn:
            return
        try:
            from gi.repository import GLib
            self._conn.emit_signal(
                None,
                "/MenuBar",
                "com.canonical.dbusmenu",
                "LayoutUpdated",
                GLib.Variant("(ui)", (self._revision, 0)),
            )
        except Exception:
            pass

    def _build_indexed(self) -> List[Dict[str, Any]]:
        tree = build_sni_menu_tree(
            self._get_settings() or {},
            self._get_displays() or [],
            lyrics_edit=bool(self._get_lyrics_edit()),
            update_state=self._get_update_state() or {},
            karaoke_on=bool(self._get_karaoke_enabled()),
        )
        mapping: Dict[int, Dict[str, Any]] = {}

        def _index(nodes: List[Dict[str, Any]]) -> None:
            for n in nodes:
                mapping[int(n["id"])] = n
                if "children" in n:
                    _index(n["children"])

        _index(tree)
        self._item_map = mapping
        return tree

    def _node_props(self, GLib, node: Dict[str, Any]) -> Dict[str, Any]:
        props: Dict[str, Any] = {}
        if node.get("type") == "separator":
            props["type"] = GLib.Variant("s", "separator")
        else:
            props["label"] = GLib.Variant("s", str(node.get("label", "")))
            props["enabled"] = GLib.Variant("b", bool(node.get("enabled", True)))
            props["visible"] = GLib.Variant("b", True)
            if "toggle_type" in node:
                props["toggle-type"] = GLib.Variant("s", str(node["toggle_type"]))
                props["toggle-state"] = GLib.Variant("i", int(node.get("toggle_state", 0)))
            if "children" in node:
                props["children-display"] = GLib.Variant("s", "submenu")
        return props

    def _serialize_node(self, GLib, node: Dict[str, Any], depth: int):
        props = self._node_props(GLib, node)
        children_variants = []
        if depth != 0 and "children" in node:
            next_depth = depth - 1 if depth > 0 else -1
            for child in node["children"]:
                children_variants.append(
                    GLib.Variant("(ia{sv}av)", self._serialize_node(GLib, child, next_depth))
                )
        return (int(node["id"]), props, children_variants)

    def _on_sni_prop(self, _conn, _sender, _obj, _iface, prop_name: str):
        from gi.repository import GLib
        if prop_name == "Category":
            return GLib.Variant("s", "ApplicationStatus")
        if prop_name == "Id":
            return GLib.Variant("s", "verse")
        if prop_name == "Title":
            return GLib.Variant("s", "Verse")
        if prop_name == "Status":
            return GLib.Variant("s", "Active")
        if prop_name == "IconName":
            return GLib.Variant("s", "verse")
        if prop_name == "IconThemePath":
            import os
            candidates = [
                os.environ.get("VERSE_ICON_DIR", ""),
                os.path.join(os.path.dirname(__file__), "assets", "icons"),
                os.path.expanduser("~/.local/share/icons/hicolor/256x256/apps"),
            ]
            for d in candidates:
                if d and os.path.isdir(d):
                    return GLib.Variant("s", d)
            return GLib.Variant("s", "")
        if prop_name == "ToolTip":
            return GLib.Variant("(sa(iiay)ss)", ("verse", [], "Verse", "Desktop Lyrics & Lumn Edge Lighting"))
        if prop_name == "ItemIsMenu":
            return GLib.Variant("b", False)
        if prop_name == "Menu":
            return GLib.Variant("o", "/MenuBar")
        return None

    def _on_sni_call(self, _conn, _sender, _obj, _iface, method: str, _params, invocation):
        if method in ("Activate", "SecondaryActivate"):
            self._on_action("open_preview", None)
        invocation.return_value(None)

    def _on_menu_prop(self, _conn, _sender, _obj, _iface, prop_name: str):
        from gi.repository import GLib
        if prop_name == "Version":
            return GLib.Variant("u", 3)
        if prop_name == "TextDirection":
            return GLib.Variant("s", "ltr")
        if prop_name == "Status":
            return GLib.Variant("s", "normal")
        return None

    def _on_menu_call(self, _conn, _sender, _obj, _iface, method: str, params, invocation):
        from gi.repository import GLib
        if method == "GetLayout":
            parent_id, recursion_depth, _prop_names = params.unpack()
            tree = self._build_indexed()
            if parent_id == 0:
                root_node = {"id": 0, "children": tree}
            else:
                root_node = self._item_map.get(parent_id, {"id": parent_id, "children": []})
            layout = self._serialize_node(GLib, root_node, recursion_depth)
            invocation.return_value(GLib.Variant("(u(ia{sv}av))", (self._revision, layout)))
            return

        if method == "GetGroupProperties":
            ids, _prop_names = params.unpack()
            self._build_indexed()
            res = []
            for item_id in ids:
                if item_id in self._item_map:
                    res.append((int(item_id), self._node_props(GLib, self._item_map[item_id])))
            invocation.return_value(GLib.Variant("(a(ia{sv}))", (res,)))
            return

        if method == "GetProperty":
            item_id, name = params.unpack()
            self._build_indexed()
            props = self._node_props(GLib, self._item_map.get(item_id, {}))
            val = props.get(name, GLib.Variant("s", ""))
            invocation.return_value(GLib.Variant("(v)", (val,)))
            return

        if method == "AboutToShow":
            self._build_indexed()
            invocation.return_value(GLib.Variant("(b)", (False,)))
            return

        if method == "Event":
            item_id, event_id, _data, _ts = params.unpack()
            if event_id == "clicked":
                node = self._item_map.get(int(item_id))
                if node and node.get("action"):
                    self._on_action(str(node["action"]), node.get("payload"))
            invocation.return_value(None)
            return

        invocation.return_value(None)
