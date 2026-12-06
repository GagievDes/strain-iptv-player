#!/usr/bin/env bash
# Apply posters-v3 layout fix (aspect-ratio so grid rows don't stack)
set -euo pipefail
CSS="${HOME}/wintv/src/styles.css"
TSX="${HOME}/wintv/src/components/ThumbnailGrid.tsx"
HOME_SCREEN="${HOME}/wintv/src/components/HomeScreen.tsx"
test -f "$CSS"

python3 - "$CSS" <<'PY'
from pathlib import Path
import sys, re

path = Path(sys.argv[1])
text = path.read_text()

new_hit = """\
.thumb-hit {
  width: 100%;
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  display: flex;
  flex-direction: column;
  align-items: stretch;
}"""

new_media = """\
/*
  Use aspect-ratio (not padding-top %) so CSS Grid reserves real row height.
  padding-top:150% paints tall posters but grid track sizing treats % padding as 0
  so cards overlap in a stack.
*/
.thumb-media {
  position: relative;
  width: 100%;
  aspect-ratio: 2 / 3;
  height: auto;
  overflow: hidden;
  background: linear-gradient(160deg, #1a2b45, #101a2c);
}

.thumb-grid.is-live .thumb-media {
  aspect-ratio: 16 / 10;
}

.thumb-media img,
.thumb-fallback {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  border: 0;
  display: block;
  object-fit: cover;
  object-position: center top;
}"""

text2, n1 = re.subn(
    r"\.thumb-hit \{[^}]+\}",
    new_hit,
    text,
    count=1,
    flags=re.S,
)

pat = re.compile(
    r"(?:/\*[^*]*Padding-top[\s\S]*?\*/\s*)?"
    r"(?:/\*[\s\S]*?aspect-ratio[\s\S]*?\*/\s*)?"
    r"\.thumb-media \{[\s\S]*?"
    r"\.thumb-media img,\s*\.thumb-fallback \{[\s\S]*?"
    r"object-position:\s*center top;\s*\}",
    re.M,
)
text3, n2 = pat.subn(new_media, text2, count=1)

if n2 == 0:
    pat2 = re.compile(
        r"\.thumb-media \{[\s\S]*?(?:padding-top:\s*150%|aspect-ratio:\s*2\s*/\s*3)[\s\S]*?\}"
        r"\s*\.thumb-grid\.is-live \.thumb-media \{[\s\S]*?\}",
        re.M,
    )
    replacement = """\
.thumb-media {
  position: relative;
  width: 100%;
  aspect-ratio: 2 / 3;
  height: auto;
  overflow: hidden;
  background: linear-gradient(160deg, #1a2b45, #101a2c);
}

.thumb-grid.is-live .thumb-media {
  aspect-ratio: 16 / 10;
}"""
    text3, n2 = pat2.subn(replacement, text2, count=1)

path.write_text(text3)
print(f"patched thumb-hit={n1} thumb-media={n2}")
if n2 == 0:
    raise SystemExit("failed to patch styles.css")
if "aspect-ratio: 2 / 3" not in text3:
    raise SystemExit("aspect-ratio missing after patch")
if "padding-top: 150%" in text3:
    raise SystemExit("old padding-top still present")
PY

sed -i 's/Build: posters-v2/Build: posters-v3/g' "$TSX" "$HOME_SCREEN" 2>/dev/null || true
grep -q 'aspect-ratio: 2 / 3' "$CSS"
echo "ok posters-v3 CSS applied to $CSS"
