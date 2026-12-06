# AppCoder — Strain IPTV Player

## Identity

| Field | Value |
|--------|--------|
| Display / window title | **Strain IPTV Player** |
| `productName` | Strain IPTV Player |
| `appId` | **`com.strain.iptvplayer`** |
| Version | **1.3.0** |
| Store installer (Package URL) | `StrainIPTVPlayer-Setup-1.3.0-x64.exe` |
| Portable (sideload / testing) | `StrainIPTVPlayer.exe` |
| AppData folder | `%APPDATA%\Strain IPTV Player` |

## Microsoft Store (critical)

Store Package URL **must** be the **NSIS** setup EXE, silent with **`/S`**.  
Do **not** point Partner Center at the portable EXE — that hangs install on every device.

Full steps: **[STORE_INSTALLER.md](./STORE_INSTALLER.md)**

```bash
npm run dist:win:store
# → release/StrainIPTVPlayer-Setup-1.3.0-x64.exe
```

## Icons / splash

- Bundled UI logo: `src/assets/strain-logo.png` (`STRAIN_LOGO_URL`; not absolute `/brand/...`).
- `public/brand/` + `npm run icons` → `build/icon.ico`.
- Vite `base: './'` for Electron `file://`.

## Rebuild (David)

```bash
cd ~/wintv
git fetch && git pull
npm install --force
npm run dist:win          # NSIS Store setup + portable
# or:
npm run dist:win:store    # Store Package URL artifact only
npm run dist:win:portable # portable only
```

Upload **`release/StrainIPTVPlayer-Setup-1.3.0-x64.exe`** to the Package URL host (direct 200, no redirect).  
Partner Center silent installer parameter: **`/S`**, architecture **x64**.

## Do not touch

Play path / softsub / media networking / Lemon / UI redesign — leave as-is on this tip.

## Origin tip

Commit: **`82e8308`** — Microsoft Store silent NSIS installer (fix portable Package URL hang)
