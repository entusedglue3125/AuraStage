#!/usr/bin/env bash
# AuraStage 1:1 Counterpart Installer
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="${HOME}/.local/bin"
DATA_DIR="${HOME}/.local/share/aurastage"
SYSTEMD_USER_DIR="${HOME}/.config/systemd/user"
APPS_DIR="${HOME}/.local/share/applications"
ICONS_DIR="${HOME}/.local/share/icons/hicolor/256x256/apps"

echo "=== Installing AuraStage for Linux (1:1 Native Counterpart) ==="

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
cp -f "${SCRIPT_DIR}/target/release/aurastaged" "${BIN_DIR}/aurastaged"
chmod +x "${BIN_DIR}/aurastaged"

# 4. Copy assets & key sounds
echo "-> Installing application assets & audio packs..."
cp -r "${SCRIPT_DIR}/ui/assets/"* "${DATA_DIR}/"

# 5. Install UI runner script
echo "-> Creating aurastage runner at ${BIN_DIR}/aurastage..."
cat > "${BIN_DIR}/aurastage" << 'EOF'
#!/usr/bin/env bash
SCRIPT_PATH="$(dirname "$(readlink -f "$0")")/../share/aurastage"
if [ ! -d "${SCRIPT_PATH}" ]; then
    SCRIPT_PATH="${HOME}/.local/share/aurastage"
fi
export PYTHONPATH="${SCRIPT_PATH}:${SCRIPT_PATH}/ui:${PYTHONPATH:-}"
exec python3 "${SCRIPT_PATH}/ui/aurastage.py" "$@"
EOF
chmod +x "${BIN_DIR}/aurastage"

# Copy python UI code and compiled web dist to data directory
mkdir -p "${DATA_DIR}/ui" "${DATA_DIR}/web"
cp -r "${SCRIPT_DIR}/ui/"*.py "${DATA_DIR}/ui/"
rm -rf "${DATA_DIR}/web/dist"
cp -r "${SCRIPT_DIR}/web/dist" "${DATA_DIR}/web/"

# 6. Install desktop entry and icon
echo "-> Installing desktop entry and icon..."
cp -f "${SCRIPT_DIR}/aurastage.desktop" "${APPS_DIR}/aurastage.desktop"
sed -i "s|^Exec=.*|Exec=${BIN_DIR}/aurastage|" "${APPS_DIR}/aurastage.desktop"
if [ -f "${SCRIPT_DIR}/assets/icons/256.png" ]; then
    cp -f "${SCRIPT_DIR}/assets/icons/256.png" "${ICONS_DIR}/aurastage.png"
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

echo ""
echo "=== AuraStage Installation Complete! ==="
echo "You can now launch AuraStage from your application menu, or run:"
echo "  aurastage"
echo ""
echo "Status of aurastaged daemon:"
systemctl --user status aurastaged.service --no-pager || true
