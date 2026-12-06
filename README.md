# Strain IPTV Player

Windows IPTV player (Electron + React). Xtream Codes login, Live / Movies / Series, seek, subtitles, resume, and series/movie detail.

Windows portable IPTV player. Release assets on this repo are the official download binaries for Microsoft Store Partner Center packaging. The **v1.0.0** release asset [`StrainIPTVPlayer.exe`](https://github.com/GagievDes/strain-iptv-player/releases/download/v1.0.0/StrainIPTVPlayer.exe) is that Store package link and is left in place. Do not delete or replace it.

**Product name:** Strain IPTV Player  
**appId:** `com.strain.iptvplayer`  
**Version:** 1.3.0  
**Support:** strain.iptv.player@gmail.com  
**Store installer:** `StrainIPTVPlayer-Setup-1.3.0-x64.exe` (NSIS, silent `/S`)  
**Portable exe:** `StrainIPTVPlayer.exe`  
**AppData (Windows):** `%APPDATA%\Strain IPTV Player`

## Brand / icons

Official logo lives at `public/brand/strain-logo.png` (source SVG: `public/brand/strain-logo.svg`).  
Window/installer icons: `build/icon.png` + `build/icon.ico`.

```bash
npm run icons   # rebuild PNG/ICO from SVG (or replace PNG first with the official mark)
```

## Run / package

```bash
npm install --force
npm run dist:win              # NSIS Store setup + portable
npm run dist:win:store        # Store Package URL artifact only
npm run dist:win:portable     # portable only
```

| Output | Use |
|--------|-----|
| `release/StrainIPTVPlayer-Setup-1.3.0-x64.exe` | **Microsoft Store Package URL** (silent `/S`) |
| `release/StrainIPTVPlayer.exe` | Portable sideload / testing — **not** for Store |

See **[STORE_INSTALLER.md](./STORE_INSTALLER.md)** for Partner Center fields. Newer Store builds use the NSIS setup, not the v1.0.0 portable asset already attached to the release.

## Dev

```bash
npm install --force
npm run dev
```

Playback remains the direct-URL path. Softsubs are best-effort after play.
