#!/usr/bin/env bash
# Needle Linux 1:1 Counterpart Installer
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="${HOME}/.local/bin"
DATA_DIR="${HOME}/.local/share/needle-linux"
SYSTEMD_USER_DIR="${HOME}/.config/systemd/user"
APPS_DIR="${HOME}/.local/share/applications"
ICONS_DIR="${HOME}/.local/share/icons/hicolor/256x256/apps"

echo "=== Installing Needle for Linux (1:1 Native Counterpart) ==="

# 1. Build release binaries
echo "-> Building needled daemon..."
cd "${SCRIPT_DIR}"
cargo build --release --bin needled

# 2. Create target directories
mkdir -p "${BIN_DIR}" "${DATA_DIR}" "${SYSTEMD_USER_DIR}" "${APPS_DIR}" "${ICONS_DIR}"

# 3. Install daemon binary
echo "-> Installing needled to ${BIN_DIR}/needled..."
cp -f "${SCRIPT_DIR}/target/release/needled" "${BIN_DIR}/needled"
chmod +x "${BIN_DIR}/needled"

# 4. Copy assets & key sounds
echo "-> Installing application assets & audio packs..."
cp -r "${SCRIPT_DIR}/ui/assets/"* "${DATA_DIR}/"

# 5. Install UI runner script
echo "-> Creating needle-ui runner at ${BIN_DIR}/needle-ui..."
cat > "${BIN_DIR}/needle-ui" << 'EOF'
#!/usr/bin/env bash
SCRIPT_PATH="$(dirname "$(readlink -f "$0")")/../share/needle-linux"
if [ ! -d "${SCRIPT_PATH}" ]; then
    SCRIPT_PATH="${HOME}/.local/share/needle-linux"
fi
export PYTHONPATH="${SCRIPT_PATH}:${SCRIPT_PATH}/ui:${PYTHONPATH:-}"
exec python3 "${SCRIPT_PATH}/ui/needle_stage.py" "$@"
EOF
chmod +x "${BIN_DIR}/needle-ui"

# Copy python UI code and compiled web dist to data directory
mkdir -p "${DATA_DIR}/ui" "${DATA_DIR}/web"
cp -r "${SCRIPT_DIR}/ui/"*.py "${DATA_DIR}/ui/"
cp -r "${SCRIPT_DIR}/web/dist" "${DATA_DIR}/web/"

# 6. Install desktop entry and icon
echo "-> Installing desktop entry and icon..."
cp -f "${SCRIPT_DIR}/needle.desktop" "${APPS_DIR}/needle.desktop"
if [ -f "${SCRIPT_DIR}/assets/icons/256.png" ]; then
    cp -f "${SCRIPT_DIR}/assets/icons/256.png" "${ICONS_DIR}/needle.png"
fi

# 7. Install and enable systemd user service
echo "-> Installing systemd user service..."
cp -f "${SCRIPT_DIR}/systemd/needled.service" "${SYSTEMD_USER_DIR}/needled.service"
systemctl --user daemon-reload || true
systemctl --user enable --now needled.service || true

# 8. Setup Chrome / Chromium / Brave native messaging host
CHROME_NM_DIR="${HOME}/.config/google-chrome/NativeMessagingHosts"
mkdir -p "${CHROME_NM_DIR}"
cat > "${CHROME_NM_DIR}/app.needle.mac.json" << EOF
{
  "name": "app.needle.mac",
  "description": "Needle Linux Browser Media Relay",
  "path": "${BIN_DIR}/needled",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://*/"
  ]
}
EOF

echo ""
echo "=== Needle Linux Installation Complete! ==="
echo "You can now launch Needle from your application menu, or run:"
echo "  needle-ui"
echo ""
echo "Status of needled daemon:"
systemctl --user status needled.service --no-pager || true
