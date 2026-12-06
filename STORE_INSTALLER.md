# Microsoft Store installer (Win32 Package URL)

The Store listing must point at a **silent NSIS setup EXE**, not the portable `StrainIPTVPlayer.exe`.

A portable EXE (or any interactive installer) causes Store to hang on **Installing / Almost done** with **“You might need to take action in another window”** — Store launches the Package URL and waits for a silent install to finish; a portable app never “installs,” so the progress UI never completes.

## Build (David / AppCoder)

```bash
cd ~/wintv   # or this repo
git fetch && git pull
npm install --force
npm run dist:win:store
```

Or build both NSIS + portable:

```bash
npm run dist:win
```

## Artifact to host as Package URL

| Field | Value |
|--------|--------|
| File | `release/StrainIPTVPlayer-Setup-1.3.0-x64.exe` |
| Kind | electron-builder **NSIS** one-click, **per-user** (no UAC) |
| Architecture | **x64** |
| Silent switch | **`/S`** (uppercase S — required) |
| Do **not** upload | `release/StrainIPTVPlayer.exe` (portable — runs the app, not an installer) |

Host the NSIS file on a CDN/host that returns **HTTP 200** on a **direct HTTPS URL with no redirect** (Pixeldrain “direct” links that 302 will fail Store download/certification). Bump the path when the version changes (e.g. `…/1.3.0/StrainIPTVPlayer-Setup-1.3.0-x64.exe`).

## Partner Center — Packages

| Field | Value |
|--------|--------|
| App type | **EXE** |
| Architecture | **x64** |
| Package URL | Direct HTTPS URL to `StrainIPTVPlayer-Setup-<version>-x64.exe` |
| Installer parameters (silent) | `/S` |
| Supports silent install | Yes / checked |

Uninstall parameters (optional): `/S` on the generated uninstaller is NSIS-default; leave blank if Partner Center does not require them.

## Why this NSIS config

Configured in `package.json` → `build.nsis`:

- `oneClick: true` — no wizard pages; `/S` is fully unattended
- `perMachine: false` + `allowElevation: false` — per-user install under `%LOCALAPPDATA%`, no interactive UAC
- `runAfterFinish: false` — does not launch the app after Store’s silent install (avoids “another window” / stuck certification)
- Start Menu + desktop shortcuts so Store’s discoverability checks pass

Identity stays **Strain IPTV Player** / `com.strain.iptvplayer` / executable `StrainIPTVPlayer.exe` inside the install dir.

## Verify locally before resubmitting

On a clean Windows user account:

```bat
StrainIPTVPlayer-Setup-1.3.0-x64.exe /S
```

Expect: no UI, process exits 0, Start Menu entry **Strain IPTV Player**, app runs from the per-user install location. Then update the Store Package URL to that hosted file and submit the update (version **1.3.0**).
