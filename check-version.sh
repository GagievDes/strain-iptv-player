#!/usr/bin/env bash
set -e
cd ~/wintv
echo "=== local build markers ==="
grep -R "Build:" -n src/components/HomeScreen.tsx src/components/ThumbnailGrid.tsx src/components/TitleDetail.tsx 2>/dev/null || echo "TitleDetail.tsx MISSING — you do not have detail-v1 source"
ls -la release/StreamCast.exe 2>/dev/null || echo "no release/StreamCast.exe"
ls -la "${HOME}/Desktop/StreamCast.exe" 2>/dev/null || echo "no Desktop StreamCast.exe"
