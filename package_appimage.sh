#!/usr/bin/env bash
# AuraStage AppImage Packaging Script
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${SCRIPT_DIR}/build/AuraStage-x86_64.AppDir"
OUT_DIR="${SCRIPT_DIR}/dist"
APPIMAGE_TOOL="${HOME}/.local/bin/appimagetool"

echo "=== Building Verse AppImage ==="

# 1. Ensure Rust release binary is built
echo "-> Building release aurastaged..."
cargo build --release --bin aurastaged

# 2. Ensure web bundle is built
echo "-> Building web bundle..."
cd "${SCRIPT_DIR}/web"
npm run build
cd "${SCRIPT_DIR}"

# 3. Clean and prepare AppDir
echo "-> Preparing AppDir structure..."
rm -rf "${APP_DIR}"
mkdir -p "${APP_DIR}/usr/bin"
mkdir -p "${APP_DIR}/usr/share/applications"
mkdir -p "${APP_DIR}/usr/share/icons/hicolor/256x256/apps"
mkdir -p "${APP_DIR}/usr/share/aurastage/ui"
mkdir -p "${APP_DIR}/usr/share/aurastage/web"
mkdir -p "${APP_DIR}/usr/share/aurastage/assets"
mkdir -p "${OUT_DIR}"

# 4. Copy binaries and assets
echo "-> Copying binaries and assets..."
cp "${SCRIPT_DIR}/target/release/aurastaged" "${APP_DIR}/usr/bin/aurastaged"
chmod +x "${APP_DIR}/usr/bin/aurastaged"

cp "${SCRIPT_DIR}/ui/"*.py "${APP_DIR}/usr/share/aurastage/ui/"
if [ -f "${SCRIPT_DIR}/VERSION" ]; then
    cp -f "${SCRIPT_DIR}/VERSION" "${APP_DIR}/usr/share/aurastage/VERSION"
fi
cp -r "${SCRIPT_DIR}/web/dist" "${APP_DIR}/usr/share/aurastage/web/"
if [ -d "${SCRIPT_DIR}/ui/assets" ]; then
    cp -r "${SCRIPT_DIR}/ui/assets/"* "${APP_DIR}/usr/share/aurastage/assets/"
fi

# 5. Desktop file and icons
echo "-> Installing desktop entry and icons..."
cat > "${APP_DIR}/aurastage.desktop" << 'EOF'
[Desktop Entry]
Name=Verse
GenericName=Fluid Dynamic Island & Ambient Music Stage
Comment=Desktop music companion and ambient overlay for Linux.
Exec=AppRun
Icon=aurastage
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Player;
StartupNotify=true
X-GNOME-UsesNotifications=true
Keywords=music;spotify;player;mpris;lyrics;island;notch;
EOF

cp "${APP_DIR}/aurastage.desktop" "${APP_DIR}/usr/share/applications/aurastage.desktop"

if [ -f "${SCRIPT_DIR}/assets/icons/256.png" ]; then
    cp "${SCRIPT_DIR}/assets/icons/256.png" "${APP_DIR}/aurastage.png"
    cp "${SCRIPT_DIR}/assets/icons/256.png" "${APP_DIR}/.DirIcon"
    cp "${SCRIPT_DIR}/assets/icons/256.png" "${APP_DIR}/usr/share/icons/hicolor/256x256/apps/aurastage.png"
fi

# 6. AppRun entrypoint
echo "-> Generating AppRun..."
cat > "${APP_DIR}/AppRun" << 'EOF'
#!/usr/bin/env bash
set -e

# Resolve AppDir root
HERE="$(dirname "$(readlink -f "$0")")"

export AURASTAGE_APPDIR="${HERE}"
export AURASTAGE_DIST_DIR="${HERE}/usr/share/aurastage/web/dist"
export PATH="${HERE}/usr/bin:${PATH}"
export PYTHONPATH="${HERE}/usr/share/aurastage:${HERE}/usr/share/aurastage/ui:${PYTHONPATH:-}"

# Launch background daemon if not already running
if ! pgrep -f "aurastaged" >/dev/null 2>&1; then
    if [ -x "${HERE}/usr/bin/aurastaged" ]; then
        "${HERE}/usr/bin/aurastaged" &
        DAEMON_PID=$!
        trap 'kill ${DAEMON_PID} 2>/dev/null || true' EXIT INT TERM
        sleep 0.2
    fi
fi

# Launch GTK4 + WebKit stage
exec python3 "${HERE}/usr/share/aurastage/ui/aurastage.py" "$@"
EOF
chmod +x "${APP_DIR}/AppRun"

# 7. Package AppImage using appimagetool
echo "-> Packaging AppImage..."
export ARCH=x86_64
"${APPIMAGE_TOOL}" "${APP_DIR}" "${OUT_DIR}/AuraStage-x86_64.AppImage"

echo ""
echo "=== AppImage created successfully! ==="
ls -lh "${OUT_DIR}/AuraStage-x86_64.AppImage"
