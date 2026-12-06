import { app } from 'electron'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export type EmbeddedSubtitleInfo = {
  /** Ordinal among subtitle streams (0:s:N). */
  ordinal: number
  codec: string
  language: string
  title: string
  isImageBased: boolean
}

export type EmbeddedSubtitleTrack = {
  language: string
  label: string
  vtt: string
  /** Stable id for merge/dedup across progressive demux passes. */
  streamKey: string
}

export type EmbeddedSubtitleResult = {
  sourceUrl: string | null
  tracks: EmbeddedSubtitleTrack[]
  /** Image-based tracks we cannot convert to WebVTT. */
  skippedImageTracks: number
  /** Text softsub streams ffprobe listed (excludes image-based). */
  textStreamCount: number
  /** True when every probed text stream produced a VTT with cues. */
  complete: boolean
  probedUrls: number
  error?: string
  /** Human-readable scan log for Desktop debugging / CC final status. */
  debugSummary?: string
}

export type SoftsubAttemptLog = {
  kind: 'primary' | 'alternate' | 'sidecar'
  url: string
  ok: boolean
  httpStatus?: number
  bytes?: number
  textStreams?: number
  imageStreams?: number
  tracksExtracted?: number
  codecs?: string[]
  error?: string
}

const IMAGE_CODECS = new Set([
  'hdmv_pgs_subtitle',
  'pgssub',
  'dvd_subtitle',
  'dvdsub',
  'xsub',
  'dvb_subtitle',
  'dvb_teletext',
])

const TEXT_CODECS = new Set([
  'subrip',
  'srt',
  'ass',
  'ssa',
  'webvtt',
  'mov_text',
  'text',
  'ttml',
  'tx3g',
  'eia_608',
  'closed_caption',
  'arib_caption',
])

/** Guess ISO-ish code from stream title when language tag is missing. */
const TITLE_LANG_HINTS: Array<{ re: RegExp; code: string }> = [
  { re: /\b(eng(?:lish)?|en)\b/i, code: 'en' },
  { re: /\b(spa(?:nish)?|es|esp(?:añol|anol)?|castellano)\b/i, code: 'es' },
  { re: /\b(por(?:tuguese)?|pt|portugu[eê]s|brazilian|brazil)\b/i, code: 'pt' },
  { re: /\b(fre(?:nch)?|fr|fran[cç]ais)\b/i, code: 'fr' },
  { re: /\b(ger(?:man)?|de|deu(?:tsch)?)\b/i, code: 'de' },
  { re: /\b(ita(?:lian)?|it)\b/i, code: 'it' },
  { re: /\b(rus(?:sian)?|ru)\b/i, code: 'ru' },
  { re: /\b(ara(?:bic)?|ar)\b/i, code: 'ar' },
  { re: /\b(tur(?:kish)?|tr)\b/i, code: 'tr' },
  { re: /\b(pol(?:ish)?|pl)\b/i, code: 'pl' },
  { re: /\b(dut(?:ch)?|nl|nld)\b/i, code: 'nl' },
  { re: /\b(chi(?:nese)?|zh|zho|mandarin|cantonese)\b/i, code: 'zh' },
  { re: /\b(jpn|japanese|ja)\b/i, code: 'ja' },
  { re: /\b(kor(?:ean)?|ko)\b/i, code: 'ko' },
  { re: /\b(hin(?:di)?|hi)\b/i, code: 'hi' },
  { re: /\b(gre(?:ek)?|el)\b/i, code: 'el' },
  { re: /\b(cze(?:ch)?|cs|ces)\b/i, code: 'cs' },
  { re: /\b(hun(?:garian)?|hu)\b/i, code: 'hu' },
  { re: /\b(rom(?:anian)?|ro)\b/i, code: 'ro' },
  { re: /\b(ukr(?:ainian)?|uk)\b/i, code: 'uk' },
  { re: /\b(swe(?:dish)?|sv)\b/i, code: 'sv' },
  { re: /\b(nor(?:wegian)?|no|nob|nno)\b/i, code: 'no' },
  { re: /\b(fin(?:nish)?|fi)\b/i, code: 'fi' },
  { re: /\b(dan(?:ish)?|da)\b/i, code: 'da' },
  { re: /\b(heb(?:rew)?|he)\b/i, code: 'he' },
  { re: /\b(tha(?:i)?|th)\b/i, code: 'th' },
  { re: /\b(vie(?:tnamese)?|vi)\b/i, code: 'vi' },
  { re: /\b(ind(?:onesian)?|id)\b/i, code: 'id' },
]

function resolveBinary(name: 'ffmpeg' | 'ffprobe'): string {
  const exe = process.platform === 'win32' ? `${name}.exe` : name

  if (app.isPackaged) {
    const packaged = path.join(process.resourcesPath, 'bin', exe)
    if (fs.existsSync(packaged)) return packaged
  }

  // Linux/macOS system tools (cloud agent / local dev)
  const system = `/usr/bin/${name}`
  if (fs.existsSync(system)) return system

  // Unpackaged Windows build tree
  const vendor = path.join(
    app.getAppPath(),
    'node_modules',
    name === 'ffmpeg' ? '@ffmpeg-installer' : '@ffprobe-installer',
    'win32-x64',
    exe,
  )
  if (fs.existsSync(vendor)) return vendor

  return name
}

function runProcess(
  bin: string,
  args: string[],
  timeoutMs: number,
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`${path.basename(bin)} timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk
      // Cap memory on huge probes
      if (stdout.length > 8_000_000) child.kill('SIGKILL')
    })
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk
      if (stderr.length > 2_000_000) stderr = stderr.slice(-1_000_000)
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? 1, stdout, stderr })
    })
  })
}

function normalizeLangTag(raw?: string): string {
  const value = (raw || 'und').trim().toLowerCase().replace('_', '-')
  if (!value) return 'und'
  const short = value.split('-')[0] || 'und'
  // Normalize common 3-letter tags to 2-letter for UI grouping
  const map3: Record<string, string> = {
    eng: 'en',
    spa: 'es',
    por: 'pt',
    fre: 'fr',
    fra: 'fr',
    ger: 'de',
    deu: 'de',
    ita: 'it',
    rus: 'ru',
    ara: 'ar',
    tur: 'tr',
    pol: 'pl',
    dut: 'nl',
    nld: 'nl',
    chi: 'zh',
    zho: 'zh',
    jpn: 'ja',
    kor: 'ko',
    hin: 'hi',
    gre: 'el',
    ell: 'el',
    cze: 'cs',
    ces: 'cs',
    hun: 'hu',
    rum: 'ro',
    ron: 'ro',
    ukr: 'uk',
    swe: 'sv',
    nor: 'no',
    fin: 'fi',
    dan: 'da',
    heb: 'he',
    tha: 'th',
    vie: 'vi',
    ind: 'id',
  }
  return map3[short] || short
}

function languageFromTitle(title: string): string | null {
  if (!title.trim()) return null
  for (const hint of TITLE_LANG_HINTS) {
    if (hint.re.test(title)) return hint.code
  }
  return null
}

function buildTrackLabel(language: string, title: string, ordinal: number): string {
  const langBit = language !== 'und' ? language.toUpperCase() : `Track ${ordinal + 1}`
  const titleBit = title.trim()
  if (titleBit && titleBit.toLowerCase() !== language.toLowerCase() && titleBit.toUpperCase() !== langBit) {
    return `${langBit} · ${titleBit} · embedded`
  }
  return `${langBit} · embedded`
}

function streamKey(info: EmbeddedSubtitleInfo): string {
  return `s:${info.ordinal}:${info.language}:${info.title || info.codec}`
}

function isLocalMediaPath(input: string): boolean {
  return (
    input.startsWith('/') ||
    /^[a-zA-Z]:[\\/]/.test(input) ||
    input.startsWith('\\\\') ||
    input.startsWith('file:')
  )
}

function toFfmpegInput(input: string): string {
  if (input.startsWith('file://')) {
    try {
      return decodeURIComponent(new URL(input).pathname)
    } catch {
      return input.replace(/^file:\/\//, '')
    }
  }
  return input
}

function vttHasCues(text: string): boolean {
  return /-->/.test(text)
}

export async function probeEmbeddedSubtitles(mediaInput: string): Promise<EmbeddedSubtitleInfo[]> {
  const ffprobe = resolveBinary('ffprobe')
  const input = toFfmpegInput(mediaInput)
  const local = isLocalMediaPath(input)
  // Large probes help MP4 with late moov and rich MKV headers.
  const args = [
    '-v',
    'error',
    '-probesize',
    '50M',
    '-analyzeduration',
    '50M',
    ...(local
      ? []
      : ['-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) StreamCast/1.1']),
    '-print_format',
    'json',
    '-show_streams',
    '-select_streams',
    's',
    '-i',
    input,
  ]

  const { code, stdout, stderr } = await runProcess(ffprobe, args, 40_000)
  if (code !== 0 && !stdout.trim()) {
    throw new Error(stderr.trim().split('\n').pop() || `ffprobe failed (${code})`)
  }

  let parsed: { streams?: Array<Record<string, unknown>> }
  try {
    parsed = JSON.parse(stdout)
  } catch {
    return []
  }

  const streams = parsed.streams ?? []
  return streams.map((stream, ordinal) => {
    const tags = (stream.tags ?? {}) as Record<string, string>
    const codec = String(stream.codec_name || stream.codec_tag_string || 'unknown').toLowerCase()
    const title = String(tags.title || tags.TITLE || '').trim()
    let language = normalizeLangTag(tags.language || tags.LANGUAGE || tags.lang)
    if (language === 'und') {
      language = languageFromTitle(title) || 'und'
    }
    const isImageBased =
      IMAGE_CODECS.has(codec) ||
      (!TEXT_CODECS.has(codec) && /pgs|dvd|vobsub|xsub|dvb|hdmv/i.test(codec))

    return {
      ordinal,
      codec,
      language,
      title,
      isImageBased,
    }
  })
}

export async function extractEmbeddedSubtitleVtt(
  mediaInput: string,
  ordinal: number,
): Promise<string | null> {
  const ffmpeg = resolveBinary('ffmpeg')
  const input = toFfmpegInput(mediaInput)
  const local = isLocalMediaPath(input)
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-probesize',
    '50M',
    '-analyzeduration',
    '50M',
    ...(local
      ? []
      : ['-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) StreamCast/1.1']),
    '-i',
    input,
    '-map',
    `0:s:${ordinal}`,
    // Avoid hanging forever on sparse late cues in huge files — still enough for a menu sample.
    '-t',
    '7200',
    '-f',
    'webvtt',
    'pipe:1',
  ]

  const { code, stdout, stderr } = await runProcess(ffmpeg, args, 90_000)
  const text = stdout.trim()
  if (!text || !vttHasCues(text)) {
    if (code !== 0 && !text) {
      throw new Error(stderr.trim().split('\n').pop() || `ffmpeg extract failed (${code})`)
    }
    return null
  }
  return text.endsWith('\n') ? text : `${text}\n`
}

/**
 * Demux text softsubs from a LOCAL file/snapshot only.
 * Never pass a live Xtream play URL here — that steals the connection slot.
 * Extracts **every** text subtitle stream (not just the first).
 */
export async function extractEmbeddedSubtitlesFromLocalPath(
  filePath: string,
): Promise<EmbeddedSubtitleResult> {
  if (!filePath || !fs.existsSync(toFfmpegInput(filePath))) {
    return {
      sourceUrl: null,
      tracks: [],
      skippedImageTracks: 0,
      textStreamCount: 0,
      complete: true,
      probedUrls: 0,
      error: 'Local media snapshot missing',
    }
  }

  let skippedImageTracks = 0
  let lastError: string | undefined

  try {
    const streams = await probeEmbeddedSubtitles(filePath)
    if (streams.length === 0) {
      return {
        sourceUrl: filePath,
        tracks: [],
        skippedImageTracks: 0,
        textStreamCount: 0,
        // Incomplete buffers often probe empty (e.g. MP4 moov at end) — caller decides finality.
        complete: false,
        probedUrls: 1,
      }
    }

    const textStreams = streams.filter((stream) => {
      if (stream.isImageBased) {
        skippedImageTracks += 1
        return false
      }
      return true
    })

    // Extract all text streams in parallel — do not stop after the first success.
    const settled = await Promise.allSettled(
      textStreams.map(async (stream) => {
        const vtt = await extractEmbeddedSubtitleVtt(filePath, stream.ordinal)
        if (!vtt) {
          throw new Error(`No cues yet for 0:s:${stream.ordinal}`)
        }
        return {
          language: stream.language,
          label: buildTrackLabel(stream.language, stream.title, stream.ordinal),
          vtt,
          streamKey: streamKey(stream),
        } satisfies EmbeddedSubtitleTrack
      }),
    )

    const tracks: EmbeddedSubtitleTrack[] = []
    for (const item of settled) {
      if (item.status === 'fulfilled') {
        tracks.push(item.value)
      } else {
        lastError = item.reason instanceof Error ? item.reason.message : String(item.reason)
      }
    }

    // Stable order by stream ordinal encoded in streamKey
    tracks.sort((a, b) => a.streamKey.localeCompare(b.streamKey))

    return {
      sourceUrl: filePath,
      tracks,
      skippedImageTracks,
      textStreamCount: textStreams.length,
      complete: textStreams.length > 0 && tracks.length >= textStreams.length,
      probedUrls: 1,
      error: tracks.length === 0 ? lastError : undefined,
    }
  } catch (err) {
    return {
      sourceUrl: filePath,
      tracks: [],
      skippedImageTracks,
      textStreamCount: 0,
      complete: false,
      probedUrls: 1,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

/**
 * DISABLED for remote URLs (v4.2+). Use the media proxy + local demux path instead.
 */
export async function extractEmbeddedSubtitlesFromUrls(
  _urls: string[],
): Promise<EmbeddedSubtitleResult> {
  return {
    sourceUrl: null,
    tracks: [],
    skippedImageTracks: 0,
    textStreamCount: 0,
    complete: true,
    probedUrls: 0,
    error: 'Remote URL demux disabled — use single-connection media proxy',
  }
}

/** Convert SRT/VTT/ASS-ish text to WebVTT for HTML5 tracks. */
export function textPayloadToVtt(raw: string): string | null {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r/g, '').trim()
  if (!text || text.length < 6) return null
  const head = text.slice(0, 240).toLowerCase()
  if (head.includes('<!doctype') || head.includes('<html')) return null

  if (/^WEBVTT/i.test(text)) return text.endsWith('\n') ? text : `${text}\n`

  if (/^\[Script Info\]/im.test(text) || /^Dialogue:/m.test(text)) {
    const lines: string[] = ['WEBVTT', '']
    for (const line of text.split('\n')) {
      if (!/^Dialogue:/i.test(line)) continue
      const parts = line.split(',')
      if (parts.length < 10) continue
      const start = parts[1]?.trim().replace(/^(\d+):(\d+):(\d+)\.(\d+)/, (_, h, m, s, cs) => {
        const ms = String(Number(cs) * 10).padStart(3, '0')
        return `${String(h).padStart(2, '0')}:${m}:${s}.${ms}`
      })
      const end = parts[2]?.trim().replace(/^(\d+):(\d+):(\d+)\.(\d+)/, (_, h, m, s, cs) => {
        const ms = String(Number(cs) * 10).padStart(3, '0')
        return `${String(h).padStart(2, '0')}:${m}:${s}.${ms}`
      })
      const body = parts.slice(9).join(',').replace(/\{[^}]*\}/g, '').replace(/\\N/gi, '\n').trim()
      if (!start || !end || !body) continue
      lines.push(`${start} --> ${end}`, body, '')
    }
    return lines.length > 2 ? `${lines.join('\n')}\n` : null
  }

  if (
    !/\d{2}:\d{2}:\d{2}[,.]\d{2,3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{2,3}/.test(text) &&
    !/^\d+\s*\n\d{2}:\d{2}/m.test(text.slice(0, 400))
  ) {
    return null
  }

  const body = text
    .replace(/\d+\n(\d{2}:\d{2}:\d{2}),(\d{3}) --> (\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2 --> $3.$4')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
  return `WEBVTT\n\n${body}\n`
}

export function looksLikeSubtitleText(raw: string): boolean {
  return Boolean(textPayloadToVtt(raw))
}

/** Merge progressive demux passes — keep the richest VTT per streamKey. */
export function mergeEmbeddedResults(
  current: EmbeddedSubtitleResult | null,
  next: EmbeddedSubtitleResult,
): EmbeddedSubtitleResult {
  const byKey = new Map<string, EmbeddedSubtitleTrack>()
  for (const track of current?.tracks ?? []) {
    byKey.set(track.streamKey || `${track.language}|${track.label}`, track)
  }
  for (const track of next.tracks) {
    const key = track.streamKey || `${track.language}|${track.label}`
    const prev = byKey.get(key)
    if (!prev || track.vtt.length > prev.vtt.length) {
      byKey.set(key, track)
    }
  }
  const tracks = Array.from(byKey.values()).sort((a, b) => a.streamKey.localeCompare(b.streamKey))
  const textStreamCount = Math.max(current?.textStreamCount ?? 0, next.textStreamCount, tracks.length)
  const skippedImageTracks = Math.max(current?.skippedImageTracks ?? 0, next.skippedImageTracks)
  return {
    sourceUrl: next.sourceUrl ?? current?.sourceUrl ?? null,
    tracks,
    skippedImageTracks,
    textStreamCount,
    complete: next.complete && tracks.length >= textStreamCount,
    probedUrls: Math.max(current?.probedUrls ?? 0, next.probedUrls),
    error: tracks.length === 0 ? next.error || current?.error : undefined,
    debugSummary: [current?.debugSummary, next.debugSummary].filter(Boolean).join(' | ') || undefined,
  }
}
