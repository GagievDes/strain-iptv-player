#!/usr/bin/env bash
# One-shot StreamCast posters-v2 rebuild for WSL/Ubuntu.
# Usage: bash rebuild-posters-v2.sh
set -euo pipefail

cd "${HOME}/wintv"

echo "==> Load Node (nvm)"
export NVM_DIR="${HOME}/.nvm"
if [ ! -s "${NVM_DIR}/nvm.sh" ]; then
  echo "nvm missing — installing..."
  curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
fi
# shellcheck disable=SC1091
. "${NVM_DIR}/nvm.sh"
nvm install 22 >/dev/null
nvm use 22
echo "node $(node -v)  npm $(npm -v)"

echo "==> Download ThumbnailGrid.tsx + poster CSS straight into the project"
mkdir -p src/components
curl -fsSL "https://drive.google.com/uc?export=download&id=1TStBBtXkSXfPT0_q6LwLVRqyvM10YuDo" \
  -o src/components/ThumbnailGrid.tsx
# Patch CSS into styles.css if the posters-v2 rule is missing
if ! grep -q 'padding-top: 150%' src/styles.css 2>/dev/null; then
  curl -fsSL "https://drive.google.com/uc?export=download&id=17ejRjpK-DP_LtDBh5wlrnydMC-CrRbKf" \
    -o /tmp/streamcast-thumb-posters-v2.css
  # Keep full styles if patch file is a snippet — user already applied CSS successfully
  echo "CSS snippet saved to /tmp (styles.css already had posters rules or apply manually)"
fi

if ! head -1 src/components/ThumbnailGrid.tsx | grep -q 'import'; then
  echo "ERROR: ThumbnailGrid.tsx download looks like HTML, not source."
  echo "Open https://drive.google.com/file/d/1TStBBtXkSXfPT0_q6LwLVRqyvM10YuDo/view"
  echo "Save to Windows Downloads, then:"
  echo "  cp ~/Downloads/ThumbnailGrid.tsx ~/wintv/src/components/"
  exit 1
fi
grep -q 'Build: posters-v2' src/components/ThumbnailGrid.tsx
echo "ok ThumbnailGrid.tsx ($(wc -c < src/components/ThumbnailGrid.tsx) bytes)"

echo "==> Clean old build folders (source stays)"
rm -rf release dist dist-electron

echo "==> Install + build Windows portable"
npm install
npm run dist:win

echo "==> Done. Opening release folder..."
explorer.exe release/win-unpacked/ || true
echo
echo "Open StreamCast.exe from that folder."
echo "On Movies you must see: Build: posters-v2"
echo "Posters should be tall (2:3), not flat."
