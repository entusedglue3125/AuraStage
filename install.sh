#!/usr/bin/env bash
# AuraStage 1:1 Counterpart Installer
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="${HOME}/.local/bin"
DATA_DIR="${HOME}/.local/share/aurastage"
SYSTEMD_USER_DIR="${HOME}/.config/systemd/user"
APPS_DIR="${HOME}/.local/share/applications"
ICONS_DIR="${HOME}/.local/share/icons/hicolor/256x256/apps"

echo "=== Installing Verse for Linux ==="

# 1. Build release binaries
echo "-> Building aurastaged daemon..."
cd "${SCRIPT_DIR}"
cargo build --release --bin aurastaged

if [ ! -d "${SCRIPT_DIR}/web/dist/assets" ] && command -v npm >/dev/null 2>&1; then
    echo "-> Building web frontend..."
    (cd "${SCRIPT_DIR}/web" && npm ci --no-audit --no-fund && npm run build)
fi

# 2. Create target directories
mkdir -p "${BIN_DIR}" "${DATA_DIR}" "${SYSTEMD_USER_DIR}" "${APPS_DIR}" "${ICONS_DIR}"

# 3. Install daemon binary
echo "-> Installing aurastaged to ${BIN_DIR}/aurastaged..."
systemctl --user stop aurastaged.service 2>/dev/null || true
pkill -u "$(id -u)" -x "aurastaged" 2>/dev/null || true
sleep 0.2
cp -f "${SCRIPT_DIR}/target/release/aurastaged" "${BIN_DIR}/aurastaged"
chmod +x "${BIN_DIR}/aurastaged"

# 4. Copy assets & key sounds
echo "-> Installing application assets & audio packs..."
cp -r "${SCRIPT_DIR}/ui/assets/"* "${DATA_DIR}/"

# 5. Install UI runner scripts (`verse` and legacy `aurastage` alias)
echo "-> Creating verse runner at ${BIN_DIR}/verse..."
cat > "${BIN_DIR}/verse" << 'EOF'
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
EOF
chmod +x "${BIN_DIR}/verse"
ln -sf "${BIN_DIR}/verse" "${BIN_DIR}/aurastage"

# Copy python UI code, VERSION metadata, and compiled web dist to data directory
mkdir -p "${DATA_DIR}/ui" "${DATA_DIR}/web"
cp -r "${SCRIPT_DIR}/ui/"*.py "${DATA_DIR}/ui/"
if [ -f "${SCRIPT_DIR}/VERSION" ]; then
    cp -f "${SCRIPT_DIR}/VERSION" "${DATA_DIR}/VERSION"
fi
rm -rf "${DATA_DIR}/web/dist"
cp -r "${SCRIPT_DIR}/web/dist" "${DATA_DIR}/web/"
if [ -d "${SCRIPT_DIR}/browser-extension" ]; then
    rm -rf "${DATA_DIR}/browser-extension"
    cp -r "${SCRIPT_DIR}/browser-extension" "${DATA_DIR}/browser-extension"
    find "${DATA_DIR}/browser-extension" -type f -name '*.test.*' -delete
fi

# 6. Install desktop entry and Verse icons
echo "-> Installing desktop entry and icons..."
cp -f "${SCRIPT_DIR}/aurastage.desktop" "${APPS_DIR}/verse.desktop"
rm -f "${APPS_DIR}/aurastage.desktop"
sed -i "s|^Exec=.*|Exec=${BIN_DIR}/verse|" "${APPS_DIR}/verse.desktop"
for sz in 48 96 128 256; do
    if [ -f "${SCRIPT_DIR}/assets/icons/${sz}.png" ]; then
         SzDir="${HOME}/.local/share/icons/hicolor/${sz}x${sz}/apps"
         mkdir -p "${SzDir}"
         cp -f "${SCRIPT_DIR}/assets/icons/${sz}.png" "${SzDir}/verse.png"
         cp -f "${SCRIPT_DIR}/assets/icons/${sz}.png" "${SzDir}/aurastage.png"
    fi
done
if [ -f "${SCRIPT_DIR}/assets/icons/verse-logo.svg" ]; then
    mkdir -p "${HOME}/.local/share/icons/hicolor/scalable/apps"
    cp -f "${SCRIPT_DIR}/assets/icons/verse-logo.svg" "${HOME}/.local/share/icons/hicolor/scalable/apps/verse.svg"
fi
update-desktop-database "${APPS_DIR}" 2>/dev/null || true
gtk-update-icon-cache -f -t "${HOME}/.local/share/icons/hicolor" 2>/dev/null || true

# 7. Install and enable systemd user service
echo "-> Installing systemd user service..."
cp -f "${SCRIPT_DIR}/systemd/aurastaged.service" "${SYSTEMD_USER_DIR}/aurastaged.service"
systemctl --user daemon-reload || true
systemctl --user enable --now aurastaged.service || true

# 8. Setup Chrome / Chromium / Brave native messaging host
CHROME_NM_DIR="${HOME}/.config/google-chrome/NativeMessagingHosts"
mkdir -p "${CHROME_NM_DIR}"
cat > "${CHROME_NM_DIR}/app.aurastage.linux.json" << EOF
{
  "name": "app.aurastage.linux",
  "description": "AuraStage Browser Media Relay",
  "path": "${BIN_DIR}/aurastaged",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://*/"
  ]
}
EOF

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
echo "You can now launch Verse from your application menu, or run:"
echo "  verse"
echo ""
echo "Status of aurastaged daemon:"
systemctl --user status aurastaged.service --no-pager || true
