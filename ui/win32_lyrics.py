"""Native Win32 UpdateLayeredWindow (ULW_ALPHA) Desktop Lyrics Overlay for Windows.

Renders synced lyrics directly into a 32-bit premultiplied ARGB DIB with pure
alpha=0 transparency outside glyphs, shadows, and message bubbles — avoiding
WinForms + WebView2 LWA_COLORKEY / Dark Mode gray-screen compositing bugs.
"""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import math
import os
import re
import sys
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

from ui.win32_compositor import Win32DragController, apply_click_through_win32, get_hwnd_rect_win32
from ui.win32_edge_glow import parse_hex_rgb
from ui.win32_layered import (
    MSG,
    PM_REMOVE,
    SW_HIDE,
    WS_EX_LAYERED,
    WS_EX_NOACTIVATE,
    WS_EX_TOOLWINDOW,
    WS_EX_TOPMOST,
    WS_EX_TRANSPARENT,
    WS_POPUP,
    blit_layered_bgra,
    configure_layered_win32_apis,
    ensure_dib_surface,
    free_dib_surface,
    pil_rgba_to_premultiplied_bgra,
)

_LRC_LINE_RE = re.compile(r"^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)$")
_LRC_WORD_RE = re.compile(r"<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>([^<]+)")
_SHORT_PARTICLES = frozenset({
    "a", "an", "the", "in", "on", "at", "to", "for", "of", "and", "or", "but",
    "is", "it", "my", "me", "we", "so", "if", "up", "no", "oh", "i",
})

WM_LBUTTONDOWN = 0x0201
MK_LBUTTON = 0x0001

_FONT_CACHE: Dict[Tuple[str, int, bool], Any] = {}


def _to_ms(m_s: str, s_s: str, ms_s: Optional[str]) -> int:
    mins = int(m_s)
    secs = int(s_s)
    if not ms_s:
        ms = 0
    elif len(ms_s) == 1:
        ms = int(ms_s) * 100
    elif len(ms_s) == 2:
        ms = int(ms_s) * 10
    else:
        ms = int(ms_s[:3])
    return mins * 60000 + secs * 1000 + ms


def parse_lyrics_lines(
    raw_lrc: str = "",
    wordsync_lines: Optional[List[Dict[str, Any]]] = None,
    duration_s: float = 240.0,
) -> List[Dict[str, Any]]:
    """Parse word-sync YAML lines or LRC text into timestamped word lists."""
    if wordsync_lines:
        valid: List[Dict[str, Any]] = []
        for line in wordsync_lines:
            if not isinstance(line, dict):
                continue
            raw_words = line.get("words") or []
            clean_words: List[Dict[str, Any]] = []
            for idx, w in enumerate(raw_words):
                txt = str(w.get("text", "")).strip()
                if not txt:
                    continue
                ws = int(w.get("start_ms", 0))
                we = int(w.get("end_ms", 0))
                if we <= ws:
                    nxt = int(raw_words[idx + 1].get("start_ms", ws + 300)) if idx + 1 < len(raw_words) else ws + 400
                    we = max(ws + 100, nxt)
                clean_words.append({"text": txt, "start_ms": ws, "end_ms": max(ws + 100, we)})
            if clean_words:
                valid.append({
                    "text": str(line.get("text") or " ".join(w["text"] for w in clean_words)),
                    "timestamp_ms": int(line.get("timestamp_ms") or clean_words[0]["start_ms"]),
                    "words": clean_words,
                })
        if valid:
            valid.sort(key=lambda x: x["timestamp_ms"])
            return valid

    if not raw_lrc or not raw_lrc.strip():
        return []

    parsed: List[Dict[str, Any]] = []
    plain_lines: List[str] = []
    for raw in raw_lrc.splitlines():
        s = raw.strip()
        if not s:
            continue
        m = _LRC_LINE_RE.match(s)
        if m:
            ts_ms = _to_ms(m.group(1), m.group(2), m.group(3))
            body = m.group(4).strip()
            if not body:
                continue
            explicit_words: List[Dict[str, Any]] = []
            for wm in _LRC_WORD_RE.finditer(body):
                w_start = _to_ms(wm.group(1), wm.group(2), wm.group(3))
                wt = wm.group(4).strip()
                if wt:
                    explicit_words.append({"text": wt, "start_ms": w_start, "end_ms": w_start + 350})
            clean_body = _LRC_WORD_RE.sub(lambda mm: mm.group(4), body).strip()
            if clean_body:
                parsed.append({
                    "timestamp_ms": ts_ms,
                    "text": clean_body,
                    "explicit": explicit_words,
                })
        elif not (s.startswith("[") and s.endswith("]")):
            plain_lines.append(s)

    dur_ms = max(10000, int((duration_s or 240.0) * 1000))
    if not parsed and plain_lines:
        step = max(2200, dur_ms // max(1, len(plain_lines)))
        for idx, txt in enumerate(plain_lines):
            parsed.append({"timestamp_ms": idx * step, "text": txt, "explicit": []})

    parsed.sort(key=lambda x: x["timestamp_ms"])
    result: List[Dict[str, Any]] = []
    for i, item in enumerate(parsed):
        start_ms = item["timestamp_ms"]
        next_start = parsed[i + 1]["timestamp_ms"] if i + 1 < len(parsed) else dur_ms
        span = max(800, min(9000, next_start - start_ms - 80))
        if item["explicit"]:
            words = item["explicit"]
            for j in range(len(words)):
                nxt_w = words[j + 1]["start_ms"] if j + 1 < len(words) else start_ms + span
                words[j]["end_ms"] = max(words[j]["start_ms"] + 100, nxt_w)
        else:
            tokens = [t for t in item["text"].split() if t]
            if not tokens:
                continue
            weights = [
                0.65 if t.lower().strip(".,!?;:\"'") in _SHORT_PARTICLES else max(1.0, len(t) * 0.35)
                for t in tokens
            ]
            total_w = sum(weights) or 1.0
            cur = float(start_ms)
            words = []
            for tok, wt in zip(tokens, weights):
                w_dur = (wt / total_w) * span
                words.append({
                    "text": tok,
                    "start_ms": int(round(cur)),
                    "end_ms": int(round(cur + max(100.0, w_dur))),
                })
                cur += w_dur
        result.append({"timestamp_ms": start_ms, "text": item["text"], "words": words})
    return result


def resolve_lyrics_palette(settings: Dict[str, Any], palette: Dict[str, str]) -> Tuple[Tuple[int, int, int], Tuple[int, int, int], Tuple[int, int, int]]:
    """Return `(primary_rgb, highlight_rgb, secondary_rgb)` honoring matchAlbumCover."""
    if bool(settings.get("matchAlbumCover", True)):
        p_rgb = (255, 255, 255)
        h_rgb = parse_hex_rgb(palette.get("accent"), (255, 85, 0))
        s_rgb = parse_hex_rgb(palette.get("secondary"), (184, 196, 212))
        return (p_rgb, h_rgb, s_rgb)
    return (
        parse_hex_rgb(settings.get("lyricColor"), (255, 255, 255)),
        parse_hex_rgb(settings.get("highlightColor"), (255, 85, 0)),
        parse_hex_rgb(settings.get("secondaryColor"), (184, 196, 212)),
    )


def _load_font(family: str, size_px: int, bold: bool = False) -> Any:
    from PIL import ImageFont  # type: ignore

    sz = max(10, int(size_px))
    key = (str(family or "sf_sans"), sz, bool(bold))
    if key in _FONT_CACHE:
        return _FONT_CACHE[key]

    win_fonts = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts")
    fam = key[0].lower()
    if "mono" in fam or fam == "terminal":
        candidates = ["consolab.ttf" if bold else "consola.ttf", "lucon.ttf", "DejaVuSansMono-Bold.ttf" if bold else "DejaVuSansMono.ttf"]
    elif "serif" in fam or "editorial" in fam:
        candidates = ["georgiab.ttf" if bold else "georgia.ttf", "timesbd.ttf" if bold else "times.ttf", "DejaVuSerif-Bold.ttf" if bold else "DejaVuSerif.ttf"]
    else:
        candidates = [
            "segoeuib.ttf" if bold else "segoeui.ttf",
            "arialbd.ttf" if bold else "arial.ttf",
            "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf",
        ]

    search_dirs = [win_fonts, "/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/TTF"]
    font = None
    for d in search_dirs:
        if not os.path.isdir(d):
            continue
        for fname in candidates:
            fpath = os.path.join(d, fname)
            if os.path.isfile(fpath):
                try:
                    font = ImageFont.truetype(fpath, sz)
                    break
                except Exception:
                    pass
        if font is not None:
            break
    if font is None:
        try:
            font = ImageFont.load_default(size=sz)
        except TypeError:
            font = ImageFont.load_default()
    _FONT_CACHE[key] = font
    return font


def _measure_text(draw: Any, text: str, font: Any) -> Tuple[int, int]:
    bbox = draw.textbbox((0, 0), text, font=font)
    return (max(0, int(bbox[2] - bbox[0])), max(1, int(bbox[3] - bbox[1])))


def _wrap_words(draw: Any, words: List[Dict[str, Any]], font: Any, max_w: int) -> List[List[Tuple[int, Dict[str, Any], int]]]:
    """Wrap words into lines of `(word_idx, word_dict, pixel_width)`."""
    space_w, _ = _measure_text(draw, " ", font)
    rows: List[List[Tuple[int, Dict[str, Any], int]]] = []
    cur: List[Tuple[int, Dict[str, Any], int]] = []
    cur_w = 0
    for idx, w in enumerate(words):
        ww, _ = _measure_text(draw, w["text"], font)
        add_w = ww + (space_w if cur else 0)
        if cur and cur_w + add_w > max_w:
            rows.append(cur)
            cur = [(idx, w, ww)]
            cur_w = ww
        else:
            cur.append((idx, w, ww))
            cur_w += add_w
    if cur:
        rows.append(cur)
    return rows


def _draw_shadow_text(
    draw: Any,
    x: int,
    y: int,
    text: str,
    font: Any,
    fill: Tuple[int, int, int, int],
    *,
    shadow_alpha: int = 165,
) -> None:
    if shadow_alpha > 0:
        draw.text((x, y + 2), text, font=font, fill=(0, 0, 0, shadow_alpha))
    draw.text((x, y), text, font=font, fill=fill)


def _active_line_index(lines: List[Dict[str, Any]], time_ms: int) -> int:
    if not lines:
        return -1
    t = max(0, int(time_ms)) + 70
    active = -1
    for idx, line in enumerate(lines):
        if t >= int(line.get("timestamp_ms", 0)):
            active = idx
        else:
            break
    return active


def compute_edit_toolbar_rects(width: int) -> Dict[str, Tuple[int, int, int, int]]:
    """Compute hit-test button rectangles for the floating Lyrics Edit Mode bar."""
    labels = ["compact", "medium", "large", "full", "done"]
    btn_w = 62
    gap = 6
    total_w = len(labels) * btn_w + (len(labels) - 1) * gap + 16
    x0 = max(12, (width - total_w) // 2)
    y0 = 14
    h = 30
    rects: Dict[str, Tuple[int, int, int, int]] = {}
    cx = x0 + 8
    for bid in labels:
        rects[bid] = (cx, y0 + 4, cx + btn_w, y0 + h - 4)
        cx += btn_w + gap
    rects["_bar"] = (x0, y0, x0 + total_w, y0 + h)
    return rects


def render_lyrics_frame_bgra(
    width: int,
    height: int,
    lines: List[Dict[str, Any]],
    time_ms: int,
    settings: Dict[str, Any],
    palette: Dict[str, str],
    *,
    edit_mode: bool = False,
    track_artist: str = "",
) -> Tuple[bytes, Dict[str, Tuple[int, int, int, int]]]:
    """Render synced lyrics (+ optional edit frame) to premultiplied 32-bit BGRA."""
    from PIL import Image, ImageDraw  # type: ignore

    w = max(160, int(width))
    h = max(80, int(height))
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    primary_rgb, highlight_rgb, secondary_rgb = resolve_lyrics_palette(settings, palette)
    style = str(settings.get("style", "big_words")).lower()
    font_fam = str(settings.get("fontFamily", "sf_sans"))
    try:
        scale_pct = max(60, min(160, int(settings.get("textScalePct", 100)))) / 100.0
    except (TypeError, ValueError):
        scale_pct = 1.0
    fit_scale = min(1.0, max(0.45, min(w / 860.0, h / 460.0))) if (w < 860 or h < 460) else 1.0
    total_scale = scale_pct * fit_scale

    hit_rects: Dict[str, Tuple[int, int, int, int]] = {}
    if edit_mode:
        draw.rounded_rectangle((1, 1, w - 2, h - 2), radius=16, fill=(11, 12, 18, 115), outline=(*highlight_rgb, 210), width=2)
        b_len = 14
        for (px, py, dx, dy) in [
            (4, 4, 1, 1),
            (w - 5, 4, -1, 1),
            (4, h - 5, 1, -1),
            (w - 5, h - 5, -1, -1),
        ]:
            draw.line([(px, py), (px + dx * b_len, py)], fill=(*highlight_rgb, 255), width=3)
            draw.line([(px, py), (px, py + dy * b_len)], fill=(*highlight_rgb, 255), width=3)

        hit_rects = compute_edit_toolbar_rects(w)
        bx1, by1, bx2, by2 = hit_rects["_bar"]
        draw.rounded_rectangle((bx1, by1, bx2, by2), radius=15, fill=(18, 20, 28, 230), outline=(255, 255, 255, 55), width=1)
        tb_font = _load_font("sf_sans", 11, bold=True)
        label_map = {"compact": "Compact", "medium": "Medium", "large": "Large", "full": "Full", "done": "Done"}
        for bid in ("compact", "medium", "large", "full", "done"):
            rx1, ry1, rx2, ry2 = hit_rects[bid]
            bg = (*highlight_rgb, 240) if bid == "done" else (255, 255, 255, 28)
            draw.rounded_rectangle((rx1, ry1, rx2, ry2), radius=10, fill=bg)
            txt = label_map[bid]
            tw, th = _measure_text(draw, txt, tb_font)
            draw.text((rx1 + (rx2 - rx1 - tw) // 2, ry1 + (ry2 - ry1 - th) // 2 - 1), txt, font=tb_font, fill=(255, 255, 255, 245))

    active_idx = _active_line_index(lines, time_ms)
    t_eff = max(0, int(time_ms)) + 70

    if active_idx < 0:
        if edit_mode and track_artist:
            hint_font = _load_font(font_fam, int(16 * total_scale))
            tw, th = _measure_text(draw, track_artist, hint_font)
            _draw_shadow_text(draw, (w - tw) // 2, (h - th) // 2, track_artist, hint_font, (255, 255, 255, 160))
        return (pil_rgba_to_premultiplied_bgra(canvas), hit_rects)

    if style == "bubble":
        b_font = _load_font(font_fam, int(round(20 * total_scale)), bold=False)
        b_font_bold = _load_font(font_fam, int(round(20 * total_scale)), bold=True)
        space_w, line_h = _measure_text(draw, " ", b_font)
        line_h = int(round(line_h * 1.28))
        max_col_w = min(640, int(w * 0.82))
        max_bubble_w = int(max_col_w * 0.78)
        col_x0 = (w - max_col_w) // 2

        start = max(0, active_idx - 4)
        visible_slice = lines[start : active_idx + 1]
        prepared: List[Dict[str, Any]] = []
        total_h = 0
        for offset, line in enumerate(visible_slice):
            l_idx = start + offset
            outgoing = (l_idx % 5) < 3
            words = line.get("words") or [{"text": line.get("text", ""), "start_ms": line.get("timestamp_ms", 0)}]
            wrapped = _wrap_words(draw, words, b_font_bold, max_bubble_w - 34)
            txt_w = max((sum(ww for _, _, ww in row) + max(0, len(row) - 1) * space_w) for row in wrapped) if wrapped else 60
            bw = min(max_bubble_w, txt_w + 36)
            bh = max(38, len(wrapped) * line_h + 18)
            gap = 6 if (offset > 0 and ((l_idx - 1) % 5 < 3) == outgoing) else 14
            total_h += bh + (gap if offset > 0 else 0)
            prepared.append({
                "l_idx": l_idx,
                "is_current": l_idx == active_idx,
                "outgoing": outgoing,
                "wrapped": wrapped,
                "bw": bw,
                "bh": bh,
                "gap": gap if offset > 0 else 0,
            })

        cy = max(56 if edit_mode else 16, (h - total_h) // 2)
        for item in prepared:
            cy += item["gap"]
            bw = item["bw"]
            bh = item["bh"]
            bx = (col_x0 + max_col_w - bw) if item["outgoing"] else col_x0
            by = cy
            alpha = 242 if item["is_current"] else 212
            if item["outgoing"]:
                bg = (10, 132, 255, alpha)
                outline = None
            else:
                bg = (42, 42, 46, alpha)
                outline = (255, 255, 255, 36)

            draw.rounded_rectangle((bx, by + 4, bx + bw, by + bh + 4), radius=18, fill=(0, 0, 0, 85))
            draw.rounded_rectangle((bx, by, bx + bw, by + bh), radius=18, fill=bg, outline=outline, width=1)

            ty = by + 9
            for row in item["wrapped"]:
                tx = bx + 18
                for _, wd, ww in row:
                    lit = (not item["is_current"]) or t_eff >= int(wd.get("start_ms", 0))
                    is_active_word = item["is_current"] and int(wd.get("start_ms", 0)) <= t_eff <= int(wd.get("end_ms", 0))
                    fnt = b_font_bold if is_active_word else b_font
                    col = (255, 255, 255, 255) if lit else (255, 255, 255, 155)
                    draw.text((tx, ty), wd["text"], font=fnt, fill=col)
                    tx += ww + space_w
                ty += line_h
            cy += bh

    elif style in ("lines", "terminal"):
        base_sz = int(round((24 if style == "terminal" else 28) * total_scale))
        f_norm = _load_font("mono_term" if style == "terminal" else font_fam, base_sz, bold=False)
        f_bold = _load_font("mono_term" if style == "terminal" else font_fam, int(round(base_sz * 1.12)), bold=True)
        start = max(0, active_idx - 1)
        end = min(len(lines), active_idx + 3)
        sub = lines[start:end]
        row_h = int(round(base_sz * 1.55))
        cy = max(56 if edit_mode else 16, (h - len(sub) * row_h) // 2)
        for offset, line in enumerate(sub):
            l_idx = start + offset
            is_cur = l_idx == active_idx
            words = line.get("words") or [{"text": line.get("text", ""), "start_ms": 0}]
            fnt = f_bold if is_cur else f_norm
            prefix = "> " if (style == "terminal" and is_cur) else ""
            txt = prefix + " ".join(wd["text"] for wd in words)
            tw, _ = _measure_text(draw, txt, fnt)
            if tw <= w - 48:
                tx = (w - tw) // 2
                if prefix:
                    pw, _ = _measure_text(draw, prefix, fnt)
                    _draw_shadow_text(draw, tx, cy, prefix, fnt, (*highlight_rgb, 245))
                    tx += pw
                sp, _ = _measure_text(draw, " ", fnt)
                for wd in words:
                    lit = is_cur and t_eff >= int(wd.get("start_ms", 0))
                    if is_cur:
                        col = (*highlight_rgb, 255) if lit else (*primary_rgb, 185)
                    else:
                        col = (*secondary_rgb, 145)
                    _draw_shadow_text(draw, tx, cy, wd["text"], fnt, col)
                    ww, _ = _measure_text(draw, wd["text"], fnt)
                    tx += ww + sp
            else:
                _draw_shadow_text(draw, max(24, (w - tw) // 2), cy, txt, fnt, (*primary_rgb, 245 if is_cur else 145))
            cy += row_h

    else:
        # Kinetic / Big Words / Ship / Lens / Branches / Stars / Visual unified crisp overlay
        f_big = _load_font(font_fam, int(round(40 * total_scale)), bold=True)
        f_sub = _load_font(font_fam, int(round(20 * total_scale)), bold=False)
        cur_line = lines[active_idx]
        words = cur_line.get("words") or [{"text": cur_line.get("text", ""), "start_ms": 0, "end_ms": 0}]
        space_w, line_h = _measure_text(draw, " ", f_big)
        line_h = int(round(line_h * 1.24))
        wrapped = _wrap_words(draw, words, f_big, max(240, int(w * 0.82)))
        block_h = len(wrapped) * line_h
        cy = max(64 if edit_mode else 20, (h - block_h) // 2)

        if active_idx > 0 and h >= 220:
            prev_txt = str(lines[active_idx - 1].get("text", "")).strip()
            if prev_txt:
                ptw, _ = _measure_text(draw, prev_txt, f_sub)
                _draw_shadow_text(draw, max(24, (w - ptw) // 2), max(12, cy - int(round(32 * total_scale))), prev_txt, f_sub, (*secondary_rgb, 155))

        for row in wrapped:
            row_w = sum(ww for _, _, ww in row) + max(0, len(row) - 1) * space_w
            tx = max(16, (w - row_w) // 2)
            for _, wd, ww in row:
                ws = int(wd.get("start_ms", 0))
                we = int(wd.get("end_ms", ws + 300))
                if t_eff >= ws and t_eff <= we:
                    col = (*highlight_rgb, 255)
                elif t_eff > ws:
                    col = (*primary_rgb, 255)
                else:
                    col = (*primary_rgb, 165)
                _draw_shadow_text(draw, tx, cy, wd["text"], f_big, col, shadow_alpha=190)
                tx += ww + space_w
            cy += line_h

        if active_idx + 1 < len(lines) and h >= 240:
            nxt_txt = str(lines[active_idx + 1].get("text", "")).strip()
            if nxt_txt:
                ntw, _ = _measure_text(draw, nxt_txt, f_sub)
                _draw_shadow_text(draw, max(24, (w - ntw) // 2), min(h - 32, cy + int(round(12 * total_scale))), nxt_txt, f_sub, (*secondary_rgb, 130))

    return (pil_rgba_to_premultiplied_bgra(canvas), hit_rects)


class Win32LyricsManager:
    """Dedicated-thread Win32 UpdateLayeredWindow desktop lyrics renderer."""

    def __init__(
        self,
        monitors: List[Dict[str, Any]],
        *,
        state_fn: Callable[[], Optional[Dict[str, Any]]],
        lyrics_fn: Callable[[], Dict[str, Any]],
        wordsync_fn: Callable[[Optional[str]], List[Dict[str, Any]]],
        geometry_fn: Callable[[], Dict[str, Dict[str, Any]]],
        on_drag_geometry: Optional[Callable[[Dict[str, Dict[str, int]]], None]] = None,
        on_preset: Optional[Callable[[str, str], None]] = None,
        on_done_edit: Optional[Callable[[], None]] = None,
    ) -> None:
        self._monitors: Dict[str, Dict[str, Any]] = {str(m["name"]): dict(m) for m in monitors}
        self._state_fn = state_fn
        self._lyrics_fn = lyrics_fn
        self._wordsync_fn = wordsync_fn
        self._geometry_fn = geometry_fn
        self._on_drag_geometry = on_drag_geometry
        self._on_preset = on_preset
        self._on_done_edit = on_done_edit

        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._visible_monitors: Dict[str, bool] = {}
        self._edit_mode = False
        self._settings: Dict[str, Any] = {}
        self._palette: Dict[str, str] = {"accent": "#FF5500", "secondary": "#B8C4D4"}
        self._windows: Dict[str, Dict[str, Any]] = {}
        self._own_hwnds: Set[int] = set()
        self._hit_rects: Dict[int, Dict[str, Tuple[int, int, int, int]]] = {}
        self._hwnd_to_mon: Dict[int, str] = {}
        self._drag_ctrl = Win32DragController()
        self._dragging = False
        self._thread: Optional[threading.Thread] = None

        self._cached_lyrics_key: Tuple[str, str] = ("", "")
        self._cached_lines: List[Dict[str, Any]] = []
        self._last_render_sig: Dict[str, Any] = {}

    def start(self) -> None:
        if sys.platform != "win32" or self._thread is not None:
            return
        self._thread = threading.Thread(target=self._run_loop, daemon=True, name="AuraStageWin32Lyrics")
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        self._drag_ctrl.cancel()
        if self._thread is not None:
            self._thread.join(timeout=1.5)
            self._thread = None

    def own_hwnds(self) -> Set[int]:
        with self._lock:
            return set(self._own_hwnds)

    def update_state(
        self,
        visible_monitors: Dict[str, bool],
        settings: Dict[str, Any],
        palette: Dict[str, str],
        *,
        edit_mode: bool,
    ) -> None:
        with self._lock:
            self._visible_monitors = dict(visible_monitors)
            self._settings = dict(settings)
            self._palette = dict(palette)
            self._edit_mode = bool(edit_mode)

    def _run_loop(self) -> None:
        apis = configure_layered_win32_apis()
        if apis is None:
            return
        user32, gdi32, kernel32 = apis

        WNDPROC = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)

        class _WNDCLASSEXW(ctypes.Structure):
            _fields_ = [
                ("cbSize", wintypes.UINT),
                ("style", wintypes.UINT),
                ("lpfnWndProc", WNDPROC),
                ("cbClsExtra", ctypes.c_int),
                ("cbWndExtra", ctypes.c_int),
                ("hInstance", wintypes.HINSTANCE),
                ("hIcon", wintypes.HICON),
                ("hCursor", wintypes.HANDLE),
                ("hbrBackground", wintypes.HBRUSH),
                ("lpszMenuName", wintypes.LPCWSTR),
                ("lpszClassName", wintypes.LPCWSTR),
                ("hIconSm", wintypes.HICON),
            ]

        def _save_all_geoms() -> None:
            if not self._on_drag_geometry:
                return
            meta: Dict[str, Dict[str, int]] = {}
            for mname, entry in self._windows.items():
                mon = self._monitors.get(mname)
                rect = get_hwnd_rect_win32(entry["hwnd"]) if mon else None
                if rect and mon:
                    rx, ry, rw, rh = rect
                    meta[mname] = {"x": int(rx - mon["x"]), "y": int(ry - mon["y"]), "w": int(rw), "h": int(rh)}
            if meta:
                self._on_drag_geometry(meta)

        def _detect_resize_edge(px: int, py: int, w: int, h: int) -> Optional[str]:
            pad = 12
            n = py <= pad
            s = py >= h - pad
            w_e = px <= pad
            e_e = px >= w - pad
            if n and w_e:
                return "nw"
            if n and e_e:
                return "ne"
            if s and w_e:
                return "sw"
            if s and e_e:
                return "se"
            if n:
                return "n"
            if s:
                return "s"
            if w_e:
                return "w"
            if e_e:
                return "e"
            return None

        def _wnd_proc(hwnd: Any, msg_id: int, wparam: int, lparam: int) -> int:
            if msg_id == WM_LBUTTONDOWN and self._edit_mode:
                ihwnd = int(hwnd)
                px = ctypes.c_short(lparam & 0xFFFF).value
                py = ctypes.c_short((lparam >> 16) & 0xFFFF).value
                mname = self._hwnd_to_mon.get(ihwnd)
                rects = self._hit_rects.get(ihwnd, {})
                for bid in ("compact", "medium", "large", "full", "done"):
                    r = rects.get(bid)
                    if r and r[0] <= px <= r[2] and r[1] <= py <= r[3]:
                        if bid == "done" and self._on_done_edit:
                            self._on_done_edit()
                        elif self._on_preset and mname:
                            self._on_preset(bid, mname)
                        return 0
                if mname and mname in self._windows:
                    entry = self._windows[mname]
                    mon = self._monitors[mname]
                    edge = _detect_resize_edge(px, py, entry["w"], entry["h"])
                    self._dragging = True

                    def _finish_drag(*_args: Any) -> None:
                        self._dragging = False
                        _save_all_geoms()

                    if edge:
                        bounds = (int(mon["x"]), int(mon["y"]), int(mon.get("width", mon.get("w", 1920))), int(mon.get("height", mon.get("h", 1080))))
                        self._drag_ctrl.start_resize(ihwnd, edge, bounds, on_finish=_finish_drag)
                    else:
                        def _clamp_mon(nx: int, ny: int, ww: int, hh: int, m=mon) -> Tuple[int, int]:
                            mx, my = int(m["x"]), int(m["y"])
                            mw, mh = int(m.get("width", m.get("w", 1920))), int(m.get("height", m.get("h", 1080)))
                            return (max(mx, min(mx + mw - ww, nx)), max(my, min(my + mh - hh, ny)))
                        self._drag_ctrl.start_move(ihwnd, clamp_fn=_clamp_mon, on_finish=_finish_drag)
                    return 0
            return int(user32.DefWindowProcW(hwnd, msg_id, wparam, lparam))

        wnd_proc_ref = WNDPROC(_wnd_proc)
        hinstance = kernel32.GetModuleHandleW(None)
        cls_name = f"AuraStageWin32Lyrics_{id(self)}"
        wc = _WNDCLASSEXW(
            cbSize=ctypes.sizeof(_WNDCLASSEXW),
            style=0,
            lpfnWndProc=wnd_proc_ref,
            cbClsExtra=0,
            cbWndExtra=0,
            hInstance=hinstance,
            hIcon=None,
            hCursor=None,
            hbrBackground=None,
            lpszMenuName=None,
            lpszClassName=cls_name,
            hIconSm=None,
        )
        atom = user32.RegisterClassExW(ctypes.byref(wc))
        ex_style_ct = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE
        msg = MSG()

        def _ensure_win(mname: str, x: int, y: int, w: int, h: int) -> Optional[Dict[str, Any]]:
            entry = self._windows.get(mname)
            if entry is None:
                hwnd = user32.CreateWindowExW(
                    ex_style_ct,
                    cls_name,
                    f"Verse Lyrics ({mname})",
                    WS_POPUP,
                    x,
                    y,
                    w,
                    h,
                    None,
                    None,
                    hinstance,
                    None,
                )
                if not hwnd:
                    return None
                entry = {"hwnd": int(hwnd), "visible": False, "click_through": True, "w": 0, "h": 0, "dc": None, "hbmp": None, "old_bmp": None, "bits": None}
                self._windows[mname] = entry
                self._hwnd_to_mon[int(hwnd)] = mname
                with self._lock:
                    self._own_hwnds.add(int(hwnd))
            return entry

        last_poll = 0.0
        cached_state: Optional[Dict[str, Any]] = None
        cached_lyrics: Dict[str, Any] = {}

        try:
            while not self._stop_event.is_set():
                while user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, PM_REMOVE):
                    user32.TranslateMessage(ctypes.byref(msg))
                    user32.DispatchMessageW(ctypes.byref(msg))

                with self._lock:
                    vis_map = dict(self._visible_monitors)
                    settings = dict(self._settings)
                    palette = dict(self._palette)
                    edit_mode = self._edit_mode

                if not any(vis_map.values()):
                    for mname, entry in self._windows.items():
                        if entry["visible"]:
                            entry["visible"] = False
                            user32.ShowWindow(wintypes.HWND(entry["hwnd"]), SW_HIDE)
                            self._last_render_sig.pop(mname, None)
                    self._stop_event.wait(0.20)
                    continue

                now = time.monotonic()
                if now - last_poll >= 0.12:
                    last_poll = now
                    try:
                        cached_state = self._state_fn()
                        cached_lyrics = self._lyrics_fn() or {}
                    except Exception:
                        pass

                raw_lrc = str(cached_lyrics.get("raw_lrc") or "")
                lfile = cached_lyrics.get("lyricsfile") or ""
                lkey = (raw_lrc, str(lfile))
                if lkey != self._cached_lyrics_key:
                    self._cached_lyrics_key = lkey
                    ws_lines = self._wordsync_fn(lfile) if lfile else []
                    dur_s = float((cached_state or {}).get("track", {}).get("duration") or 240.0)
                    self._cached_lines = parse_lyrics_lines(raw_lrc, ws_lines, dur_s)

                track = (cached_state or {}).get("track") or {}
                playing = bool(track.get("playing", False))
                pos_s = float(track.get("position") or 0.0)
                cap_at = float(track.get("captured_at") or 0.0)
                if playing and cap_at > 0:
                    pos_s += max(0.0, time.time() - cap_at)
                try:
                    offset_ms = int(settings.get("syncOffsetMs", 0) or 0)
                except (TypeError, ValueError):
                    offset_ms = 0
                cur_ms = max(0, int(round(pos_s * 1000.0)) + offset_ms)
                active_idx = _active_line_index(self._cached_lines, cur_ms)
                active_word = -1
                if 0 <= active_idx < len(self._cached_lines):
                    for wi, wd in enumerate(self._cached_lines[active_idx].get("words", [])):
                        if cur_ms + 70 >= int(wd.get("start_ms", 0)):
                            active_word = wi

                geoms = self._geometry_fn()
                for mname, mon in self._monitors.items():
                    want = bool(vis_map.get(mname, False))
                    entry = self._windows.get(mname)
                    if not want:
                        if entry and entry["visible"]:
                            entry["visible"] = False
                            user32.ShowWindow(wintypes.HWND(entry["hwnd"]), SW_HIDE)
                            self._last_render_sig.pop(mname, None)
                        continue

                    mx, my = int(mon["x"]), int(mon["y"])
                    mw, mh = int(mon.get("width", mon.get("w", 1920))), int(mon.get("height", mon.get("h", 1080)))
                    ov = geoms.get(mname) or {}
                    gx = mx + int(ov.get("x", 0))
                    gy = my + int(ov.get("y", 0))
                    gw = max(300, int(ov.get("w", mw)))
                    gh = max(160, int(ov.get("h", mh)))

                    if self._dragging:
                        continue
                    entry = _ensure_win(mname, gx, gy, gw, gh)
                    if not entry or not ensure_dib_surface(gdi32, entry, gw, gh):
                        continue

                    want_ct = not edit_mode
                    if entry["click_through"] != want_ct:
                        entry["click_through"] = want_ct
                        apply_click_through_win32(entry["hwnd"], click_through=want_ct, no_activate=want_ct, tool_window=True, use_color_key=True)

                    sig = (
                        gx, gy, gw, gh, edit_mode, active_idx, active_word,
                        str(settings.get("style")), str(settings.get("fontFamily")),
                        int(settings.get("textScalePct", 100) or 100),
                        bool(settings.get("matchAlbumCover", True)),
                        str(settings.get("lyricColor")), str(settings.get("highlightColor")), str(settings.get("secondaryColor")),
                        tuple(sorted(palette.items())),
                        len(self._cached_lines),
                        str(track.get("artist") or ""),
                    )
                    if self._last_render_sig.get(mname) != sig or not entry["visible"]:
                        self._last_render_sig[mname] = sig
                        bgra, rects = render_lyrics_frame_bgra(
                            gw, gh, self._cached_lines, cur_ms, settings, palette,
                            edit_mode=edit_mode, track_artist=str(track.get("artist") or ""),
                        )
                        self._hit_rects[entry["hwnd"]] = rects
                        blit_layered_bgra(user32, entry, gx, gy, gw, gh, bgra, topmost=True)

                self._stop_event.wait(0.05)
        finally:
            for entry in self._windows.values():
                free_dib_surface(gdi32, entry)
                if entry.get("hwnd"):
                    user32.DestroyWindow(wintypes.HWND(entry["hwnd"]))
            self._windows.clear()
            with self._lock:
                self._own_hwnds.clear()
            if atom:
                user32.UnregisterClassW(cls_name, hinstance)
