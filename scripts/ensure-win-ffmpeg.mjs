import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'

const root = process.cwd()
const outDir = path.join(root, 'vendor', 'win-bin')
const ffmpegOut = path.join(outDir, 'ffmpeg.exe')
const ffprobeOut = path.join(outDir, 'ffprobe.exe')

function ensurePackages() {
  const require = createRequire(import.meta.url)
  try {
    require.resolve('@ffmpeg-installer/win32-x64/package.json')
    require.resolve('@ffprobe-installer/win32-x64/package.json')
    return
  } catch {
    console.log('Installing Windows ffmpeg/ffprobe packages (forced for Linux hosts)…')
    execSync('npm install --save-dev --force @ffmpeg-installer/win32-x64 @ffprobe-installer/win32-x64', {
      stdio: 'inherit',
      cwd: root,
    })
  }
}

function copyBinary(pkgName, fileName, dest) {
  const require = createRequire(import.meta.url)
  const pkgJson = require.resolve(`${pkgName}/package.json`)
  const src = path.join(path.dirname(pkgJson), fileName)
  if (!fs.existsSync(src)) {
    throw new Error(`Missing ${src}`)
  }
  fs.copyFileSync(src, dest)
  fs.chmodSync(dest, 0o755)
  console.log(`Copied ${fileName} → ${dest}`)
}

fs.mkdirSync(outDir, { recursive: true })
if (!fs.existsSync(ffmpegOut) || !fs.existsSync(ffprobeOut)) {
  ensurePackages()
  copyBinary('@ffmpeg-installer/win32-x64', 'ffmpeg.exe', ffmpegOut)
  copyBinary('@ffprobe-installer/win32-x64', 'ffprobe.exe', ffprobeOut)
} else {
  console.log('Windows ffmpeg/ffprobe already present in vendor/win-bin')
}
