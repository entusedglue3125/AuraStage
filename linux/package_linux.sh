#!/usr/bin/env bash
# Verse Linux Portable & Installer Tarball Packager (.tar.xz)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
OUT_TARBALL="${SCRIPT_DIR}/Verse-Linux-x86_64.tar.xz"
SYSTEM_CONFIG_DIR="${HOME}/.config/aurastage"
BUNDLED_CONFIG_DIR="${SCRIPT_DIR}/config"

echo "=== Packaging Verse for Linux (x86_64 .tar.xz) ==="

# 1. Build Rust daemon release binary and React web bundle
cd "${REPO_ROOT}"
echo "-> Building release aurastaged..."
cargo build --release --bin aurastaged

echo "-> Building web frontend..."
(cd "${REPO_ROOT}/web" && npm run build)

# 2. Assemble clean Verse/ staging directory in /tmp
STAGE_PARENT="$(mktemp -d /tmp/verse_linux_pkg_XXXXXX)"
trap 'rm -rf "${STAGE_PARENT}"' EXIT
PKG_DIR="${STAGE_PARENT}/Verse"

mkdir -p \
    "${PKG_DIR}/bin" \
    "${PKG_DIR}/config" \
    "${PKG_DIR}/share/aurastage/ui" \
    "${PKG_DIR}/share/aurastage/web" \
    "${PKG_DIR}/share/aurastage/assets" \
    "${PKG_DIR}/share/icons/hicolor/scalable/apps" \
    "${PKG_DIR}/systemd"

# Binaries
cp -f "${REPO_ROOT}/target/release/aurastaged" "${PKG_DIR}/bin/aurastaged"
chmod +x "${PKG_DIR}/bin/aurastaged"
if command -v strip >/dev/null 2>&1; then
    strip --strip-unneeded "${PKG_DIR}/bin/aurastaged" || true
fi

# UI, VERSION metadata, compiled web bundle, audio packs, and Verse icons
cp -f "${REPO_ROOT}/ui/"*.py "${PKG_DIR}/share/aurastage/ui/"
if [ -f "${REPO_ROOT}/VERSION" ]; then
    cp -f "${REPO_ROOT}/VERSION" "${PKG_DIR}/share/aurastage/VERSION"
fi
rm -rf "${PKG_DIR}/share/aurastage/web/dist"
cp -r "${REPO_ROOT}/web/dist" "${PKG_DIR}/share/aurastage/web/dist"
if [ -d "${REPO_ROOT}/browser-extension" ]; then
    rm -rf "${PKG_DIR}/share/aurastage/browser-extension"
    cp -r "${REPO_ROOT}/browser-extension" "${PKG_DIR}/share/aurastage/browser-extension"
    find "${PKG_DIR}/share/aurastage/browser-extension" -type f -name '*.test.*' -delete
fi
if [ -d "${REPO_ROOT}/ui/assets" ]; then
    cp -r "${REPO_ROOT}/ui/assets/"* "${PKG_DIR}/share/aurastage/assets/"
fi
if [ -d "${REPO_ROOT}/assets/sounds" ]; then
    mkdir -p "${PKG_DIR}/share/aurastage/assets/sounds"
    cp -r "${REPO_ROOT}/assets/sounds/"* "${PKG_DIR}/share/aurastage/assets/sounds/"
fi
mkdir -p "${PKG_DIR}/share/aurastage/icons"
for sz in 48 96 128 256; do
    if [ -f "${REPO_ROOT}/assets/icons/${sz}.png" ]; then
        mkdir -p "${PKG_DIR}/share/icons/hicolor/${sz}x${sz}/apps"
        cp -f "${REPO_ROOT}/assets/icons/${sz}.png" "${PKG_DIR}/share/icons/hicolor/${sz}x${sz}/apps/verse.png"
        cp -f "${REPO_ROOT}/assets/icons/${sz}.png" "${PKG_DIR}/share/icons/hicolor/${sz}x${sz}/apps/aurastage.png"
        cp -f "${REPO_ROOT}/assets/icons/${sz}.png" "${PKG_DIR}/share/aurastage/icons/${sz}.png"
    fi
done
if [ -f "${REPO_ROOT}/assets/icons/256.png" ]; then
    cp -f "${REPO_ROOT}/assets/icons/256.png" "${PKG_DIR}/share/aurastage/icons/verse.png"
fi
if [ -f "${REPO_ROOT}/assets/icons/verse-logo.svg" ]; then
    cp -f "${REPO_ROOT}/assets/icons/verse-logo.svg" "${PKG_DIR}/share/icons/hicolor/scalable/apps/verse.svg"
    cp -f "${REPO_ROOT}/assets/icons/verse-logo.svg" "${PKG_DIR}/share/aurastage/icons/verse.svg"
fi

# Settings snapshot (sanitize exclusively in staging ${PKG_DIR}/config so tracked linux/config/*.json are never mutated in-place)
for cfg in motion_settings.json settings.json island.json lyrics_window.json; do
    if [ "${1:-}" = "--sync-local-config" ] && [ -f "${SYSTEM_CONFIG_DIR}/${cfg}" ]; then
        cp -f "${SYSTEM_CONFIG_DIR}/${cfg}" "${PKG_DIR}/config/${cfg}"
    elif [ -f "${BUNDLED_CONFIG_DIR}/${cfg}" ]; then
        cp -f "${BUNDLED_CONFIG_DIR}/${cfg}" "${PKG_DIR}/config/${cfg}"
    fi
done
python3 - <<PYEOF
import json, os

cfg_dir = "${PKG_DIR}/config"
ms_path = os.path.join(cfg_dir, "motion_settings.json")
if os.path.exists(ms_path):
    with open(ms_path, "r", encoding="utf-8") as f:
        ms = json.load(f)
    ms["monitorSelection"] = "all"
    ms["enabledMonitors"] = []
    ms["syncOffsetTrackKey"] = ""
    with open(ms_path, "w", encoding="utf-8") as f:
        json.dump(ms, f, indent=2)

s_path = os.path.join(cfg_dir, "settings.json")
if os.path.exists(s_path):
    with open(s_path, "r", encoding="utf-8") as f:
        s = json.load(f)
    s["monitor_selection"] = "all"
    s["enabled_monitors"] = []
    s["sync_offset_track_key"] = ""
    s["license_code"] = None
    with open(s_path, "w", encoding="utf-8") as f:
        json.dump(s, f, indent=2)

isl_path = os.path.join(cfg_dir, "island.json")
with open(isl_path, "w", encoding="utf-8") as f:
    json.dump({
        "x": 780,
        "y": 14,
        "widgets": {
            "vinyl_corner": {"x": 24, "y": 906},
            "minimal_pill": {"x": 620, "y": 940},
            "top_island": {"x": 780, "y": 14},
        },
    }, f)

lw_path = os.path.join(cfg_dir, "lyrics_window.json")
with open(lw_path, "w", encoding="utf-8") as f:
    f.write("{}\n")
PYEOF

# Systemd service & desktop entry
cp -f "${REPO_ROOT}/systemd/aurastaged.service" "${PKG_DIR}/systemd/aurastaged.service"
cp -f "${REPO_ROOT}/aurastage.desktop" "${PKG_DIR}/verse.desktop"

# Portable launcher inside bin/verse
cat > "${PKG_DIR}/bin/verse" << 'EOF'
#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
export PATH="${ROOT}/bin:${PATH}"
export AURASTAGE_DIST_DIR="${ROOT}/share/aurastage/web/dist"
export VERSE_ICON_DIR="${ROOT}/share/aurastage/icons"
export PYTHONPATH="${ROOT}/share/aurastage:${ROOT}/share/aurastage/ui:${PYTHONPATH:-}"

if ! pgrep -u "$(id -u)" -x "aurastaged" >/dev/null 2>&1; then
    "${ROOT}/bin/aurastaged" >/dev/null 2>&1 &
    DAEMON_PID=$!
    trap 'kill "${DAEMON_PID}" 2>/dev/null || true' EXIT INT TERM
    sleep 0.25
fi

exec python3 "${ROOT}/share/aurastage/ui/aurastage.py" "$@"
EOF
chmod +x "${PKG_DIR}/bin/verse"
ln -sf "verse" "${PKG_DIR}/bin/aurastage"

# Direct portable run script (seeds missing config or accepts --apply-config)
cat > "${PKG_DIR}/run.sh" << 'EOF'
#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
CFG_DIR="${HOME}/.config/aurastage"
mkdir -p "${CFG_DIR}"

APPLY_ALL=0
ARGS=()
for a in "$@"; do
    if [ "${a}" = "--apply-config" ]; then
        APPLY_ALL=1
    else
        ARGS+=("${a}")
    fi
done

for cfg in "${ROOT}"/config/*.json; do
    [ -e "${cfg}" ] || continue
    base="$(basename "${cfg}")"
    if [ "${APPLY_ALL}" -eq 1 ] || [ ! -f "${CFG_DIR}/${base}" ]; then
        cp -f "${cfg}" "${CFG_DIR}/${base}"
    fi
done

exec "${ROOT}/bin/verse" "${ARGS[@]}"
EOF
chmod +x "${PKG_DIR}/run.sh"

# Standalone installer script inside the tarball
cat > "${PKG_DIR}/install.sh" << 'EOF'
#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
BIN_DIR="${HOME}/.local/bin"
DATA_DIR="${HOME}/.local/share/aurastage"
CFG_DIR="${HOME}/.config/aurastage"
SYSTEMD_USER_DIR="${HOME}/.config/systemd/user"
APPS_DIR="${HOME}/.local/share/applications"
ICON_ROOT="${HOME}/.local/share/icons/hicolor"

KEEP_EXISTING=0
for a in "$@"; do
    if [ "${a}" = "--keep-existing-config" ]; then
        KEEP_EXISTING=1
    fi
done

echo "=== Installing Verse for Linux ==="
if ! python3 -c "import gi, PIL, yaml, cairo; gi.require_version('Gtk', '4.0'); gi.require_version('WebKit', '6.0')" 2>/dev/null; then
    echo ""
    echo "ERROR: Missing required Python/GTK4/WebKitGTK 6.0 runtime packages."
    echo "On Ubuntu / Zorin / Debian, install them first with:"
    echo "  sudo apt update && sudo apt install -y python3-gi python3-gi-cairo python3-pil python3-yaml gir1.2-gtk-4.0 gir1.2-webkit-6.0 libx11-6 libxfixes3"
    exit 1
fi

mkdir -p "${BIN_DIR}" "${DATA_DIR}/ui" "${DATA_DIR}/web" "${CFG_DIR}" "${SYSTEMD_USER_DIR}" "${APPS_DIR}" "${ICON_ROOT}"

# Stop any stray daemon before replacing binary
systemctl --user stop aurastaged.service 2>/dev/null || true
pkill -u "$(id -u)" -x "aurastaged" 2>/dev/null || true
sleep 0.2

# 1. Install daemon & runner
cp -f "${ROOT}/bin/aurastaged" "${BIN_DIR}/aurastaged"
chmod +x "${BIN_DIR}/aurastaged"

cat > "${BIN_DIR}/verse" << 'RUNNER_EOF'
#!/usr/bin/env bash
SCRIPT_PATH="$(dirname "$(readlink -f "$0")")/../share/aurastage"
if [ ! -d "${SCRIPT_PATH}" ]; then
    SCRIPT_PATH="${HOME}/.local/share/aurastage"
fi
export AURASTAGE_DIST_DIR="${SCRIPT_PATH}/web/dist"
export VERSE_ICON_DIR="${HOME}/.local/share/icons/hicolor/256x256/apps"
export PYTHONPATH="${SCRIPT_PATH}:${SCRIPT_PATH}/ui:${PYTHONPATH:-}"
if ! pgrep -u "$(id -u)" -x "aurastaged" >/dev/null 2>&1; then
    if command -v systemctl >/dev/null 2>&1 && systemctl --user start aurastaged.service >/dev/null 2>&1; then
        sleep 0.15
    elif [ -x "${HOME}/.local/bin/aurastaged" ]; then
        "${HOME}/.local/bin/aurastaged" >/dev/null 2>&1 &
        sleep 0.25
    fi
fi
exec python3 "${SCRIPT_PATH}/ui/aurastage.py" "$@"
RUNNER_EOF
chmod +x "${BIN_DIR}/verse"
ln -sf "${BIN_DIR}/verse" "${BIN_DIR}/aurastage"

# 2. Install UI, VERSION metadata, web bundle, sounds, and icons
cp -f "${ROOT}/share/aurastage/ui/"*.py "${DATA_DIR}/ui/"
if [ -f "${ROOT}/share/aurastage/VERSION" ]; then
    cp -f "${ROOT}/share/aurastage/VERSION" "${DATA_DIR}/VERSION"
fi
rm -rf "${DATA_DIR}/web/dist"
cp -r "${ROOT}/share/aurastage/web/dist" "${DATA_DIR}/web/"
if [ -d "${ROOT}/share/aurastage/browser-extension" ]; then
    rm -rf "${DATA_DIR}/browser-extension"
    cp -r "${ROOT}/share/aurastage/browser-extension" "${DATA_DIR}/browser-extension"
    find "${DATA_DIR}/browser-extension" -type f -name '*.test.*' -delete
fi
cp -rf "${ROOT}/share/aurastage/assets/"* "${DATA_DIR}/"
cp -rf "${ROOT}/share/icons/hicolor/"* "${ICON_ROOT}/"

# 3. Install Verse desktop entry & clear legacy AuraStage entry
cp -f "${ROOT}/verse.desktop" "${APPS_DIR}/verse.desktop"
rm -f "${APPS_DIR}/aurastage.desktop"
sed -i "s|^Exec=.*|Exec=${BIN_DIR}/verse|" "${APPS_DIR}/verse.desktop"
update-desktop-database "${APPS_DIR}" 2>/dev/null || true
gtk-update-icon-cache -f -t "${ICON_ROOT}" 2>/dev/null || true

# 4. Install bundled Linux settings snapshot
for cfg in "${ROOT}"/config/*.json; do
    [ -e "${cfg}" ] || continue
    base="$(basename "${cfg}")"
    if [ "${KEEP_EXISTING}" -eq 1 ] && [ -f "${CFG_DIR}/${base}" ]; then
        continue
    fi
    if [ -f "${CFG_DIR}/${base}" ]; then
        cp -f "${CFG_DIR}/${base}" "${CFG_DIR}/${base}.bak"
    fi
    cp -f "${cfg}" "${CFG_DIR}/${base}"
done

# 5. Install & restart systemd user service
cp -f "${ROOT}/systemd/aurastaged.service" "${SYSTEMD_USER_DIR}/aurastaged.service"
systemctl --user daemon-reload || true
systemctl --user enable --now aurastaged.service || true
systemctl --user restart aurastaged.service || true

# 6. Ensure ~/.local/bin is in interactive PATH (~/.bashrc)
if [ -f "${HOME}/.bashrc" ] && ! grep -q '\.local/bin' "${HOME}/.bashrc"; then
    {
        echo ''
        echo '# Added by Verse installer'
        echo 'export PATH="$HOME/.local/bin:$PATH"'
    } >> "${HOME}/.bashrc"
elif [ ! -f "${HOME}/.bashrc" ]; then
    echo 'export PATH="$HOME/.local/bin:$PATH"' > "${HOME}/.bashrc"
fi

echo ""
echo "=== Verse Installation Complete! ==="
echo "Launch Verse from your application menu or run: ${BIN_DIR}/verse"
EOF
chmod +x "${PKG_DIR}/install.sh"

cat > "${PKG_DIR}/README-LINUX.txt" << 'EOF'
Verse — Linux x86_64 Release
============================

Quick Run (Portable):
  ./run.sh
  (./run.sh --apply-config   # overwrite ~/.config/aurastage with bundled settings)

Full Install (Desktop Icon, Icons, Systemd Daemon, Bundled Settings):
  ./install.sh
  (./install.sh --keep-existing-config   # preserve existing ~/.config/aurastage files)
EOF

# 4. Compress into .tar.xz cleanly
echo "-> Compressing ${OUT_TARBALL}..."
tar --sort=name -C "${STAGE_PARENT}" -cJf "${OUT_TARBALL}" "Verse"
ls -lh "${OUT_TARBALL}"
