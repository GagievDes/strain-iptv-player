#!/usr/bin/env bash
# Fresh StreamCast build for Ubuntu/WSL — run from the repo root after git clone.
set -euo pipefail

cd "$(dirname "$0")"

echo "==> Check detail-v1 source"
grep -n 'Build: detail-v1' src/components/HomeScreen.tsx
test -f src/components/TitleDetail.tsx

echo "==> Node (nvm)"
export NVM_DIR="${HOME}/.nvm"
if [ ! -s "${NVM_DIR}/nvm.sh" ]; then
  curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
fi
# shellcheck disable=SC1091
. "${NVM_DIR}/nvm.sh"
nvm install 22
nvm use 22
node -v
npm -v

echo "==> Build Windows exe"
rm -rf release dist dist-electron
npm install
npm run dist:win

mkdir -p "${HOME}/Desktop"
cp -f release/StreamCast.exe "${HOME}/Desktop/StreamCast-detail-v1.exe"
explorer.exe "${HOME}/Desktop" || true

echo
echo "DONE. Open Desktop\\StreamCast-detail-v1.exe"
echo "Home must show: Build: detail-v1"
