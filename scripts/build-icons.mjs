#!/usr/bin/env node
/**
 * Rebuild Strain logo PNG/ICO from public/brand/strain-logo.svg
 * (or replace public/brand/strain-logo.png with the official asset first).
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const svg = path.join(root, 'public/brand/strain-logo.svg')
const pngOut = path.join(root, 'public/brand/strain-logo.png')
const buildDir = path.join(root, 'build')
fs.mkdirSync(buildDir, { recursive: true })

execFileSync('rsvg-convert', ['-w', '1024', '-h', '1024', svg, '-o', pngOut], { stdio: 'inherit' })
fs.copyFileSync(pngOut, path.join(buildDir, 'icon.png'))
fs.copyFileSync(pngOut, path.join(root, 'public/brand/strain-logo-1024.png'))

const py = `
from PIL import Image
src = Image.open(${JSON.stringify(pngOut)}).convert('RGBA')
sizes = [(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)]
icons = [src.resize(s, Image.Resampling.LANCZOS) for s in sizes]
icons[-1].save(${JSON.stringify(path.join(buildDir, 'icon.ico'))}, format='ICO', sizes=[(i.width, i.height) for i in icons])
print('Wrote build/icon.ico and build/icon.png')
`
execFileSync('python3', ['-c', py], { stdio: 'inherit' })
