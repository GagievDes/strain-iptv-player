# Strain IPTV Player

Windows IPTV player (Electron + React) and a browser build for GitHub Pages. Xtream Codes login, Live / Movies / Series, seek, subtitles, resume, and series/movie detail.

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

## Desktop

```bash
npm install --force
npm run dist:win              # NSIS Store setup + portable
npm run dist:win:store        # Store Package URL artifact only
npm run dist:win:portable     # portable only
npm run dev                   # Electron + Vite
```

| Output | Use |
|--------|-----|
| `release/StrainIPTVPlayer-Setup-1.3.0-x64.exe` | **Microsoft Store Package URL** (silent `/S`) |
| `release/StrainIPTVPlayer.exe` | Portable sideload / testing — **not** for Store |

See **[STORE_INSTALLER.md](./STORE_INSTALLER.md)** for Partner Center fields. Newer Store builds use the NSIS setup, not the v1.0.0 portable asset already attached to the release.

Playback on desktop stays the direct-URL path. Soft-subs that are embedded in the file are extracted with the bundled ffmpeg after playback starts.

## Web (GitHub Pages)

After this branch is merged, the site is:

**https://gagievdes.github.io/strain-iptv-player/**

```bash
npm run dev:web
npm run build:web
```

The web build uses Vite base `/strain-iptv-player/`. GitHub Actions workflow `.github/workflows/pages.yml` publishes `dist-web` from `main`.

Arrow keys move through the home tiles, categories, and posters. In the player, Left / Right seek, Space or Enter plays and pauses, M mutes, and F toggles fullscreen. Those keys are skipped while you are typing in a field.

### Direct connection

Leave **Proxy URL** empty. That works when the provider (or a demo stream) is already HTTPS and sends `Access-Control-Allow-Origin`. The built-in sample playlist uses public HTTPS HLS streams and plays this way. Sign-in, watch history, and resume are stored in this browser's localStorage only. They are not written into the repo and they are not sent to GitHub.

### When you need the proxy

GitHub Pages is HTTPS. Most Xtream servers answer on plain HTTP and do not send CORS headers. The browser blocks those calls, and the app tells you to set a Proxy URL. Deploy the Worker in **[proxy/README.md](./proxy/README.md)**:

```bash
cd proxy
npx wrangler login
npx wrangler deploy
```

Paste the printed `https://….workers.dev` address into **Proxy URL** and sign in again. The Worker forwards API calls and streams, and rewrites `.m3u8` files so segments also go through it.

The Worker can only reach providers on the public internet. A server that lives only on your home network still needs the Windows app. Embedded soft-subs (ffmpeg demux) are desktop-only. The web player still plays the video and loads sidecar subtitle files when the provider allows them.

`npm run dist:win` and `npm run dist:win:store` are unchanged and do not use the proxy.
