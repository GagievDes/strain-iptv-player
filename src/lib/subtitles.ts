export type SubtitleSourceKind = 'hls' | 'text' | 'external'

export type SubtitleTrack = {
  id: string
  label: string
  language: string
  languageName: string
  flag: string
  source: SubtitleSourceKind
  index: number
  /** Blob/remote URL for external softsubs (SRT/VTT). */
  url?: string
}

export type SubtitlePack = {
  language: string
  languageName: string
  flag: string
  tracks: SubtitleTrack[]
}

export type ExternalSubtitleRef = {
  language: string
  label: string
  url: string
}

export type ParsedSubtitleEntry = {
  language: string
  url?: string
  label?: string
  /** Panel subtitle id for player_api get_subtitle. */
  id?: string
}

export type SubtitleProbeResult = {
  found: ExternalSubtitleRef[]
  tried: number
}

const LANGUAGE_META: Record<string, { name: string; flag: string }> = {
  en: { name: 'English', flag: '🇬🇧' },
  eng: { name: 'English', flag: '🇬🇧' },
  es: { name: 'Spanish', flag: '🇪🇸' },
  spa: { name: 'Spanish', flag: '🇪🇸' },
  fr: { name: 'French', flag: '🇫🇷' },
  fre: { name: 'French', flag: '🇫🇷' },
  fra: { name: 'French', flag: '🇫🇷' },
  de: { name: 'German', flag: '🇩🇪' },
  ger: { name: 'German', flag: '🇩🇪' },
  deu: { name: 'German', flag: '🇩🇪' },
  it: { name: 'Italian', flag: '🇮🇹' },
  ita: { name: 'Italian', flag: '🇮🇹' },
  pt: { name: 'Portuguese', flag: '🇵🇹' },
  por: { name: 'Portuguese', flag: '🇵🇹' },
  'pt-br': { name: 'Portuguese (Brazil)', flag: '🇧🇷' },
  ru: { name: 'Russian', flag: '🇷🇺' },
  rus: { name: 'Russian', flag: '🇷🇺' },
  ar: { name: 'Arabic', flag: '🇸🇦' },
  ara: { name: 'Arabic', flag: '🇸🇦' },
  tr: { name: 'Turkish', flag: '🇹🇷' },
  tur: { name: 'Turkish', flag: '🇹🇷' },
  pl: { name: 'Polish', flag: '🇵🇱' },
  pol: { name: 'Polish', flag: '🇵🇱' },
  nl: { name: 'Dutch', flag: '🇳🇱' },
  dut: { name: 'Dutch', flag: '🇳🇱' },
  nld: { name: 'Dutch', flag: '🇳🇱' },
  sv: { name: 'Swedish', flag: '🇸🇪' },
  swe: { name: 'Swedish', flag: '🇸🇪' },
  no: { name: 'Norwegian', flag: '🇳🇴' },
  nor: { name: 'Norwegian', flag: '🇳🇴' },
  da: { name: 'Danish', flag: '🇩🇰' },
  dan: { name: 'Danish', flag: '🇩🇰' },
  fi: { name: 'Finnish', flag: '🇫🇮' },
  fin: { name: 'Finnish', flag: '🇫🇮' },
  el: { name: 'Greek', flag: '🇬🇷' },
  gre: { name: 'Greek', flag: '🇬🇷' },
  ell: { name: 'Greek', flag: '🇬🇷' },
  he: { name: 'Hebrew', flag: '🇮🇱' },
  heb: { name: 'Hebrew', flag: '🇮🇱' },
  hi: { name: 'Hindi', flag: '🇮🇳' },
  hin: { name: 'Hindi', flag: '🇮🇳' },
  ja: { name: 'Japanese', flag: '🇯🇵' },
  jpn: { name: 'Japanese', flag: '🇯🇵' },
  ko: { name: 'Korean', flag: '🇰🇷' },
  kor: { name: 'Korean', flag: '🇰🇷' },
  zh: { name: 'Chinese', flag: '🇨🇳' },
  chi: { name: 'Chinese', flag: '🇨🇳' },
  zho: { name: 'Chinese', flag: '🇨🇳' },
  'zh-cn': { name: 'Chinese', flag: '🇨🇳' },
  'zh-tw': { name: 'Chinese (Taiwan)', flag: '🇹🇼' },
  cs: { name: 'Czech', flag: '🇨🇿' },
  ces: { name: 'Czech', flag: '🇨🇿' },
  cze: { name: 'Czech', flag: '🇨🇿' },
  hu: { name: 'Hungarian', flag: '🇭🇺' },
  hun: { name: 'Hungarian', flag: '🇭🇺' },
  ro: { name: 'Romanian', flag: '🇷🇴' },
  rum: { name: 'Romanian', flag: '🇷🇴' },
  ron: { name: 'Romanian', flag: '🇷🇴' },
  uk: { name: 'Ukrainian', flag: '🇺🇦' },
  ukr: { name: 'Ukrainian', flag: '🇺🇦' },
  bg: { name: 'Bulgarian', flag: '🇧🇬' },
  bul: { name: 'Bulgarian', flag: '🇧🇬' },
  hr: { name: 'Croatian', flag: '🇭🇷' },
  hrv: { name: 'Croatian', flag: '🇭🇷' },
  sr: { name: 'Serbian', flag: '🇷🇸' },
  srp: { name: 'Serbian', flag: '🇷🇸' },
  sk: { name: 'Slovak', flag: '🇸🇰' },
  slk: { name: 'Slovak', flag: '🇸🇰' },
  sl: { name: 'Slovenian', flag: '🇸🇮' },
  slv: { name: 'Slovenian', flag: '🇸🇮' },
  th: { name: 'Thai', flag: '🇹🇭' },
  tha: { name: 'Thai', flag: '🇹🇭' },
  vi: { name: 'Vietnamese', flag: '🇻🇳' },
  vie: { name: 'Vietnamese', flag: '🇻🇳' },
  id: { name: 'Indonesian', flag: '🇮🇩' },
  ind: { name: 'Indonesian', flag: '🇮🇩' },
  ms: { name: 'Malay', flag: '🇲🇾' },
  may: { name: 'Malay', flag: '🇲🇾' },
  fa: { name: 'Persian', flag: '🇮🇷' },
  per: { name: 'Persian', flag: '🇮🇷' },
  fas: { name: 'Persian', flag: '🇮🇷' },
  und: { name: 'Unknown', flag: '🏳️' },
}

/** Default probe languages when the panel only lists codes or nothing at all. */
export const DEFAULT_SUBTITLE_LANGS = [
  'en',
  'eng',
  'es',
  'fr',
  'de',
  'pt',
  'it',
  'nl',
  'pl',
  'ar',
  'tr',
  'ru',
  'und',
]

/** Map full language names (common in Xtream JSON) → ISO codes. */
const LANGUAGE_NAME_ALIASES: Record<string, string> = {
  english: 'en',
  spanish: 'es',
  french: 'fr',
  german: 'de',
  italian: 'it',
  portuguese: 'pt',
  brazilian: 'pt-br',
  russian: 'ru',
  arabic: 'ar',
  turkish: 'tr',
  polish: 'pl',
  dutch: 'nl',
  swedish: 'sv',
  norwegian: 'no',
  danish: 'da',
  finnish: 'fi',
  greek: 'el',
  hebrew: 'he',
  hindi: 'hi',
  japanese: 'ja',
  korean: 'ko',
  chinese: 'zh',
  czech: 'cs',
  hungarian: 'hu',
  romanian: 'ro',
  ukrainian: 'uk',
  bulgarian: 'bg',
  croatian: 'hr',
  serbian: 'sr',
  slovak: 'sk',
  slovenian: 'sl',
  thai: 'th',
  vietnamese: 'vi',
  indonesian: 'id',
  malay: 'ms',
  persian: 'fa',
  farsi: 'fa',
  unknown: 'und',
  undetermined: 'und',
}

function normalizeLang(raw?: string) {
  const value = (raw || 'und').trim().toLowerCase().replace(/_/g, '-').replace(/\s+/g, ' ')
  if (!value) return 'und'
  const compact = value.replace(/\s+/g, '')
  if (LANGUAGE_NAME_ALIASES[value]) return LANGUAGE_NAME_ALIASES[value]
  if (LANGUAGE_NAME_ALIASES[compact]) return LANGUAGE_NAME_ALIASES[compact]
  if (LANGUAGE_META[value]) return value
  if (LANGUAGE_META[compact]) return compact
  const short = value.split(/[\s-]/)[0]
  if (LANGUAGE_NAME_ALIASES[short]) return LANGUAGE_NAME_ALIASES[short]
  return LANGUAGE_META[short] ? short : short || 'und'
}

export function describeLanguage(raw?: string) {
  const code = normalizeLang(raw)
  return {
    code,
    ...(LANGUAGE_META[code] ?? {
      name: code.toUpperCase(),
      flag: '🏳️',
    }),
  }
}

export function groupSubtitleTracks(tracks: SubtitleTrack[]): SubtitlePack[] {
  const packs = new Map<string, SubtitlePack>()

  for (const track of tracks) {
    const existing = packs.get(track.language)
    if (existing) {
      existing.tracks.push(track)
    } else {
      packs.set(track.language, {
        language: track.language,
        languageName: track.languageName,
        flag: track.flag,
        tracks: [track],
      })
    }
  }

  return Array.from(packs.values()).sort((a, b) => a.languageName.localeCompare(b.languageName))
}

export function trackFromHls(index: number, track: { name?: string; lang?: string }): SubtitleTrack {
  const meta = describeLanguage(track.lang || track.name)
  return {
    id: `hls:${index}`,
    index,
    source: 'hls',
    label: track.name?.trim() || meta.name,
    language: meta.code,
    languageName: meta.name,
    flag: meta.flag,
  }
}

export function trackFromTextTrack(index: number, track: TextTrack): SubtitleTrack {
  const meta = describeLanguage(track.language || track.label)
  return {
    id: `text:${index}`,
    index,
    source: 'text',
    label: track.label?.trim() || meta.name,
    language: meta.code,
    languageName: meta.name,
    flag: meta.flag,
  }
}

export function trackFromExternal(index: number, ref: ExternalSubtitleRef): SubtitleTrack {
  const meta = describeLanguage(ref.language)
  return {
    id: `external:${index}:${meta.code}`,
    index,
    source: 'external',
    label: ref.label?.trim() || meta.name,
    language: meta.code,
    languageName: meta.name,
    flag: meta.flag,
    url: ref.url,
  }
}

function assTimeToVtt(raw: string): string {
  // ASS: H:MM:SS.cc (centiseconds) → HH:MM:SS.mmm
  const match = /^(\d+):(\d{2}):(\d{2})\.(\d{1,2})$/.exec(raw.trim())
  if (!match) return '00:00:00.000'
  const h = Number(match[1])
  const m = match[2]
  const s = match[3]
  const cs = match[4].padEnd(2, '0').slice(0, 2)
  const ms = String(Number(cs) * 10).padStart(3, '0')
  return `${String(h).padStart(2, '0')}:${m}:${s}.${ms}`
}

/** Best-effort ASS/SSA → WebVTT (Dialogue lines only; styling stripped). */
export function assToVtt(raw: string): string {
  const lines = raw.replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n')
  const cues: string[] = []
  for (const line of lines) {
    if (!/^Dialogue:/i.test(line)) continue
    const body = line.replace(/^Dialogue:\s*/i, '')
    const parts = body.split(',')
    if (parts.length < 10) continue
    const start = assTimeToVtt(parts[1] || '')
    const end = assTimeToVtt(parts[2] || '')
    const text = parts
      .slice(9)
      .join(',')
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\N/gi, '\n')
      .replace(/\\n/gi, '\n')
      .trim()
    if (!text) continue
    cues.push(`${start} --> ${end}\n${text}`)
  }
  return `WEBVTT\n\n${cues.join('\n\n')}\n`
}

/** Convert SRT / ASS / VTT text to WebVTT for HTML5 <track>. */
export function srtToVtt(raw: string): string {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r/g, '').trim()
  if (/^WEBVTT/i.test(text)) return text.endsWith('\n') ? text : `${text}\n`
  if (/^\[Script Info\]/im.test(text) || /^Dialogue:/m.test(text)) {
    return assToVtt(text)
  }

  const body = text
    .replace(/\d+\n(\d{2}:\d{2}:\d{2}),(\d{3}) --> (\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2 --> $3.$4')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')

  return `WEBVTT\n\n${body}\n`
}

export function looksLikeSubtitlePayload(text: string): boolean {
  const sample = text.slice(0, 1200).replace(/^\uFEFF/, '')
  if (!sample.trim()) return false
  if (/^WEBVTT/i.test(sample)) return true
  if (/^\[Script Info\]/im.test(sample) || /^Dialogue:/m.test(sample)) return true
  if (/\d{2}:\d{2}:\d{2}[,.]\d{2,3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{2,3}/.test(sample)) return true
  if (/^\d+\s*\n\d{2}:\d{2}/m.test(sample)) return true
  return false
}

function guessLangFromPath(value: string): string {
  const match = value.match(/(?:[._/-])([a-z]{2,3})(?:\.[a-z0-9]+)?$/i)
  return normalizeLang(match?.[1] || 'und')
}

const SUBTITLE_FILE_RE = /\.(srt|vtt|ass|ssa)(\?|#|$)/i
const SUBTITLE_PATH_RE = /(^|\/)(subtitle|subtitles|subs)(\/|$)/i

/** True only for paths/URLs that look like subtitle files — not posters/covers. */
export function looksLikeSubtitleUrl(value: string): boolean {
  const v = value.trim()
  if (!v || v.length > 2000) return false
  // Reject common non-subtitle media/image URLs even if they contain '/'.
  if (/\.(jpe?g|png|webp|gif|mp4|mkv|avi|ts|m3u8|mp3)(\?|#|$)/i.test(v)) return false
  if (SUBTITLE_FILE_RE.test(v)) return true
  if (SUBTITLE_PATH_RE.test(v)) return true
  // Relative filename used in episode.subtitles arrays: en.srt, show.en.vtt
  if (/^[a-z0-9][a-z0-9._-]*\.(srt|vtt|ass|ssa)$/i.test(v)) return true
  return false
}

function looksLikeLanguageHint(value: string): boolean {
  const v = value.trim()
  if (!v || v.length > 40) return false
  if (v.includes('/') || v.includes('\\') || v.includes('.')) return false
  if (/^\d+$/.test(v)) return false
  const code = normalizeLang(v)
  return code !== 'und' || /^[a-z]{2,3}(-[a-z]{2,8})?$/i.test(v)
}

function pushParsed(out: ParsedSubtitleEntry[], entry: ParsedSubtitleEntry) {
  if (!entry.url && !entry.id && !entry.language) return
  // Drop junk: numeric-only "ids" with no URL are almost always stream/episode ids.
  if (entry.id && !entry.url && !looksLikeLanguageHint(entry.language) && entry.language === 'und') {
    return
  }
  out.push({
    language: normalizeLang(entry.language),
    url: entry.url?.trim() || undefined,
    label: entry.label?.trim() || undefined,
    id: entry.id?.trim() || undefined,
  })
}

/**
 * Normalize get_vod_info / episode subtitle fields into language codes, paths, or ids.
 * STRICT: only subtitle-shaped strings/objects — never walk full series/episode payloads.
 */
export function parseSubtitleList(raw: unknown): ParsedSubtitleEntry[] {
  if (raw == null || raw === '') return []
  const out: ParsedSubtitleEntry[] = []

  if (typeof raw === 'string') {
    const value = raw.trim()
    if (!value) return []
    if (looksLikeSubtitleUrl(value)) {
      pushParsed(out, { language: guessLangFromPath(value), url: value, label: value })
    } else if (looksLikeLanguageHint(value)) {
      pushParsed(out, { language: normalizeLang(value) })
    }
    // Ignore bare numeric ids and random paths (covers, etc.)
    return out
  }

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      out.push(...parseSubtitleList(entry))
    }
    return out
  }

  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>

    // Nested wrappers only (do not treat the wrapper itself as a track via stream id).
    let nestedHit = false
    for (const key of [
      'subtitles',
      'movie_subtitles',
      'series_subtitles',
      'subtitle',
      'subs',
      'files',
    ]) {
      if (key in obj && obj[key] != null) {
        nestedHit = true
        out.push(...parseSubtitleList(obj[key]))
      }
    }
    if (nestedHit && out.length > 0) {
      return dedupeParsed(out)
    }

    const language = String(
      obj.language || obj.lang || obj.iso || obj.code || obj.language_code || obj.lc || '',
    )
    const url = String(
      obj.url ||
        obj.src ||
        obj.file ||
        obj.path ||
        obj.filename ||
        obj.sub_url ||
        obj.subtitle_url ||
        obj.location ||
        '',
    ).trim()
    // Never use generic stream/episode `id` — only explicit subtitle ids.
    const subtitleId = String(obj.subtitle_id || obj.sub_id || '').trim()
    const label = String(obj.title || obj.name || obj.label || obj.filename || '').trim()

    if (url && looksLikeSubtitleUrl(url)) {
      pushParsed(out, {
        language: language || guessLangFromPath(url),
        url,
        id: subtitleId || undefined,
        label: label || undefined,
      })
      return dedupeParsed(out)
    }

    if (subtitleId) {
      pushParsed(out, {
        language: language || 'und',
        id: subtitleId,
        label: label || undefined,
      })
      return dedupeParsed(out)
    }

    if (language && looksLikeLanguageHint(language) && !url) {
      pushParsed(out, { language, label: label || undefined })
      return dedupeParsed(out)
    }

    // Lang-keyed map: { "en": "foo.en.srt", "es": { "file": "..." } }
    // Only when keys look like language codes/names and values look like subs.
    for (const [key, value] of Object.entries(obj)) {
      if (!looksLikeLanguageHint(key)) continue
      if (typeof value === 'string' && looksLikeSubtitleUrl(value)) {
        pushParsed(out, {
          language: normalizeLang(key),
          url: value.trim(),
          label: key,
        })
      } else if (value && typeof value === 'object' && !Array.isArray(value)) {
        const child = value as Record<string, unknown>
        const childUrl = String(
          child.url || child.src || child.file || child.path || child.filename || '',
        ).trim()
        const childId = String(child.subtitle_id || child.sub_id || '').trim()
        if (childUrl && looksLikeSubtitleUrl(childUrl)) {
          pushParsed(out, {
            language: normalizeLang(key),
            url: childUrl,
            id: childId || undefined,
            label: key,
          })
        } else if (childId) {
          pushParsed(out, {
            language: normalizeLang(key),
            id: childId,
            label: key,
          })
        }
      }
    }
  }

  return dedupeParsed(out)
}

function dedupeParsed(entries: ParsedSubtitleEntry[]): ParsedSubtitleEntry[] {
  const seen = new Set<string>()
  const out: ParsedSubtitleEntry[] = []
  for (const entry of entries) {
    const key = `${entry.language}|${entry.url || ''}|${entry.id || ''}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(entry)
  }
  return out
}

/** Pull only known subtitle keys from a container — never parse the whole payload. */
export function pickSubtitleFields(container: unknown): ParsedSubtitleEntry[] {
  if (!container || typeof container !== 'object') return []
  const obj = container as Record<string, unknown>
  const out: ParsedSubtitleEntry[] = []
  for (const key of [
    'subtitles',
    'movie_subtitles',
    'series_subtitles',
    'subtitle',
    'subs',
    'available_subtitles',
    'soft_subtitles',
    'external_subtitles',
    'subtitle_list',
    'subtitle_files',
    'subtitles_list',
  ]) {
    if (key in obj && obj[key] != null) {
      out.push(...parseSubtitleList(obj[key]))
    }
  }
  return dedupeParsed(out)
}

/**
 * TiviMate-style: when the panel lists languages (or subtitle ids) without full URLs,
 * synthesize the common XUI/Xtream subtitle endpoints for that stream/episode id.
 */
export function expandLanguageToPanelSubtitleUrls(
  base: string,
  username: string,
  password: string,
  streamId: string,
  language: string,
  kind: 'movie' | 'series' = 'series',
): ExternalSubtitleRef[] {
  const id = String(streamId || '').trim()
  if (!id) return []
  const meta = describeLanguage(language)
  const short = meta.code === 'und' ? 'en' : meta.code.split('-')[0]
  const user = encodeURIComponent(username)
  const pass = encodeURIComponent(password)
  const userRaw = username
  const passRaw = password
  let origin = base
  try {
    origin = new URL(base).origin
  } catch {
    // keep base
  }

  const refs: ExternalSubtitleRef[] = []
  const seen = new Set<string>()
  const push = (url: string, label?: string) => {
    if (!url || seen.has(url)) return
    seen.add(url)
    refs.push({
      url,
      language: meta.code,
      label: label || `${meta.name} (panel)`,
    })
  }

  const exts = ['srt', 'vtt', 'ass']
  // XUI dedicated subtitle routes (what most panels expose to TiviMate).
  push(`${origin}/subtitle/${userRaw}/${passRaw}/${id}`, `${meta.name} (panel)`)
  push(`${origin}/subtitles/${userRaw}/${passRaw}/${id}`, `${meta.name} (panel)`)
  for (const ext of exts) {
    push(`${origin}/subtitle/${userRaw}/${passRaw}/${id}.${ext}`)
    push(`${origin}/subtitle/${userRaw}/${passRaw}/${id}.${short}.${ext}`)
    push(`${origin}/subtitle/${userRaw}/${passRaw}/${id}_${short}.${ext}`)
    push(`${origin}/subtitles/${userRaw}/${passRaw}/${id}.${ext}`)
    push(`${origin}/subtitles/${userRaw}/${passRaw}/${id}/${short}.${ext}`)
    push(`${origin}/subtitles/${userRaw}/${passRaw}/${id}.${short}.${ext}`)
    push(`${origin}/subs/${userRaw}/${passRaw}/${id}.${short}.${ext}`)
    push(`${origin}/${kind}/${userRaw}/${passRaw}/${id}.${short}.${ext}`)
    push(`${origin}/${kind}/${userRaw}/${passRaw}/${id}.${ext}`)
  }

  // player_api subtitle actions (XUI variants).
  const q = (action: string, extra: string) =>
    `${origin}/player_api.php?username=${user}&password=${pass}&action=${action}&${extra}`
  push(q('get_subtitle', `subtitle_id=${encodeURIComponent(id)}`))
  push(q('get_subtitle', `subtitle_id=${encodeURIComponent(id)}&lang=${encodeURIComponent(short)}`))
  push(q('get_subtitle', `vod_id=${encodeURIComponent(id)}&lang=${encodeURIComponent(short)}`))
  push(q('get_subtitles', `stream_id=${encodeURIComponent(id)}`))
  push(q('get_subtitles', `vod_id=${encodeURIComponent(id)}`))

  return refs
}

/**
 * Always-try panel subtitle endpoints for a stream id (server-first, before file demux).
 * Limited, high-value URLs only — probed sequentially so we don't thrash the connection slot.
 */
export function buildPanelSubtitleEndpoints(
  base: string,
  username: string,
  password: string,
  streamId: string,
  languages: string[],
  kind: 'movie' | 'series' = 'series',
): ExternalSubtitleRef[] {
  const langs =
    languages.length > 0
      ? languages
      : ['en', 'es', 'pt', 'fr', 'de', 'ar']
  const refs: ExternalSubtitleRef[] = []
  const seen = new Set<string>()
  for (const lang of langs.slice(0, 8)) {
    for (const ref of expandLanguageToPanelSubtitleUrls(base, username, password, streamId, lang, kind)) {
      if (seen.has(ref.url)) continue
      seen.add(ref.url)
      refs.push(ref)
    }
  }
  // Cap — prefer first routes (bare /subtitle/id and lang.srt).
  return refs.slice(0, 24)
}

/** Redact credentials from a JSON sample for APPCODER / on-screen debug. */
export function redactSubtitleSample(value: unknown, password = '', username = ''): string {
  try {
    let text = JSON.stringify(value, null, 2)
    if (!text) return 'null'
    if (password) text = text.split(password).join('***')
    if (username) text = text.split(username).join('***')
    text = text.replace(/(\/subtitle\/|\/subtitles\/|\/series\/|\/movie\/|\/live\/)[^/"'\s]+\/[^/"'\s]+/gi, '$1***/***')
    text = text.replace(/(username=)[^&"'\s]+/gi, '$1***')
    text = text.replace(/(password=)[^&"'\s]+/gi, '$1***')
    if (text.length > 2500) text = `${text.slice(0, 2500)}\n…(truncated)`
    return text
  } catch {
    return '[unserializable]'
  }
}

/**
 * Build candidate softsub URLs for Xtream/XUI progressive VOD/series paths.
 * High-value URLs are pushed first so the probe budget hits likely paths
 * before the per-language combinatorial explosion.
 */
export function buildXtreamSubtitleCandidates(
  streamUrl: string,
  languages: string[],
): ExternalSubtitleRef[] {
  let parsed: URL
  try {
    parsed = new URL(streamUrl)
  } catch {
    return []
  }

  const pathname = parsed.pathname
  const baseName = pathname.replace(/\.[a-z0-9]+$/i, '')
  const langs = Array.from(
    new Set(
      (languages.length > 0 ? languages : DEFAULT_SUBTITLE_LANGS).map((lang) => {
        const code = normalizeLang(lang)
        return code.split('-')[0]
      }),
    ),
  )
  const refs: ExternalSubtitleRef[] = []
  const seen = new Set<string>()
  // Prefer srt/vtt first — most panels; ASS last.
  const exts = ['srt', 'vtt', 'ass']

  const push = (url: string, language: string, label?: string) => {
    if (!url || seen.has(url)) return
    seen.add(url)
    const meta = describeLanguage(language)
    refs.push({ url, language: meta.code, label: label || meta.name })
  }

  const parts = pathname.split('/').filter(Boolean)
  const kind = parts[0]
  const user = parts[1]
  const pass = parts[2]
  const idPart = parts[3]?.replace(/\.[a-z0-9]+$/i, '')
  const hasXtreamPath = Boolean(user && pass && idPart && parts.length >= 4)

  // --- Priority 1: bare sidecars + XUI /subtitle/user/pass/id ---
  for (const ext of exts) {
    push(`${parsed.origin}${baseName}.${ext}`, langs[0] || 'en', 'Subtitles')
  }
  if (hasXtreamPath) {
    push(`${parsed.origin}/subtitle/${user}/${pass}/${idPart}`, langs[0] || 'en', 'Subtitles')
    for (const ext of exts) {
      push(`${parsed.origin}/subtitle/${user}/${pass}/${idPart}.${ext}`, langs[0] || 'en', 'Subtitles')
      push(`${parsed.origin}/subtitles/${user}/${pass}/${idPart}.${ext}`, langs[0] || 'en', 'Subtitles')
      push(`${parsed.origin}/${kind}/${user}/${pass}/${idPart}.${ext}`, langs[0] || 'en', 'Subtitles')
    }
  }

  // --- Priority 2: per-language short codes (en, es, …) ---
  for (const short of langs) {
    for (const ext of exts) {
      push(`${parsed.origin}${baseName}.${short}.${ext}`, short)
      push(`${parsed.origin}${baseName}_${short}.${ext}`, short)
      push(`${parsed.origin}${baseName}-${short}.${ext}`, short)
      if (hasXtreamPath) {
        push(`${parsed.origin}/subtitle/${user}/${pass}/${idPart}.${short}.${ext}`, short)
        push(`${parsed.origin}/subtitle/${user}/${pass}/${idPart}_${short}.${ext}`, short)
        push(`${parsed.origin}/subtitles/${user}/${pass}/${idPart}/${short}.${ext}`, short)
        push(`${parsed.origin}/subtitles/${user}/${pass}/${idPart}.${short}.${ext}`, short)
        push(`${parsed.origin}/${kind}/${user}/${pass}/${idPart}.${short}.${ext}`, short)
        push(`${parsed.origin}/${kind}/${user}/${pass}/${idPart}_${short}.${ext}`, short)
        push(`${parsed.origin}/subs/${user}/${pass}/${idPart}.${short}.${ext}`, short)
      }
    }
    if (hasXtreamPath) {
      push(`${parsed.origin}/subtitle/${user}/${pass}/${idPart}.${short}`, short)
    }
  }

  // player_api get_subtitle by stream id (some XUI builds)
  if (hasXtreamPath) {
    const q = (action: string, extra: string) =>
      `${parsed.origin}/player_api.php?username=${user}&password=${pass}&action=${action}&${extra}`
    push(q('get_subtitle', `subtitle_id=${idPart}`), langs[0] || 'en', 'Subtitles')
    push(q('get_subtitle', `vod_id=${idPart}`), langs[0] || 'en', 'Subtitles')
    push(q('get_subtitles', `stream_id=${idPart}`), langs[0] || 'en', 'Subtitles')
    for (const short of langs.slice(0, 6)) {
      push(q('get_subtitle', `subtitle_id=${idPart}&lang=${short}`), short)
    }
  }

  return refs
}

/**
 * Expand a panel-relative subtitle path/id into concrete fetch URLs.
 * Absolute API URLs are kept as-is; relative paths resolve against the panel base.
 */
export function expandSubtitleApiUrls(
  base: string,
  username: string,
  password: string,
  entry: ParsedSubtitleEntry,
): ExternalSubtitleRef[] {
  const user = encodeURIComponent(username)
  const pass = encodeURIComponent(password)
  // Also keep raw (often already URL-safe) for path segments matching stream URLs.
  const userRaw = username
  const passRaw = password
  const meta = describeLanguage(entry.language)
  const label = entry.label || meta.name
  const refs: ExternalSubtitleRef[] = []
  const seen = new Set<string>()

  const push = (url: string) => {
    if (!url || seen.has(url)) return
    seen.add(url)
    refs.push({ url, language: meta.code, label })
  }

  let baseOrigin = base
  try {
    baseOrigin = new URL(base).origin
  } catch {
    // keep base
  }

  if (entry.url) {
    const raw = entry.url.trim()
    if (/^https?:\/\//i.test(raw)) {
      push(raw)
      try {
        const absolute = new URL(raw)
        const file = absolute.pathname.split('/').filter(Boolean).pop() || ''
        if (file && absolute.origin === baseOrigin) {
          push(`${base}/subtitle/${userRaw}/${passRaw}/${file}`)
          push(`${base}/subtitles/${userRaw}/${passRaw}/${file}`)
          push(`${base}/subtitle/${user}/${pass}/${file}`)
        }
      } catch {
        // ignore
      }
    } else if (raw.startsWith('/')) {
      push(`${base}${raw}`)
      push(`${baseOrigin}${raw}`)
      const file = raw.split('/').filter(Boolean).pop() || raw
      push(`${base}/subtitle/${userRaw}/${passRaw}/${file}`)
      push(`${base}/subtitles/${userRaw}/${passRaw}/${file}`)
      push(`${base}/subtitle/${userRaw}/${passRaw}${raw}`)
    } else {
      // Relative: subtitles/en.srt, en.srt, files/123.srt
      push(`${base}/${raw}`)
      push(`${baseOrigin}/${raw}`)
      const file = raw.split('/').pop() || raw
      push(`${base}/subtitle/${userRaw}/${passRaw}/${raw}`)
      push(`${base}/subtitle/${userRaw}/${passRaw}/${file}`)
      push(`${base}/subtitles/${userRaw}/${passRaw}/${raw}`)
      push(`${base}/subtitles/${userRaw}/${passRaw}/${file}`)
      push(`${base}/subs/${userRaw}/${passRaw}/${file}`)
    }
  }

  if (entry.id) {
    const id = entry.id
    push(
      `${base}/player_api.php?username=${user}&password=${pass}&action=get_subtitle&subtitle_id=${encodeURIComponent(id)}`,
    )
    push(
      `${base}/player_api.php?username=${user}&password=${pass}&action=get_subtitles&subtitle_id=${encodeURIComponent(id)}`,
    )
    push(
      `${base}/player_api.php?username=${user}&password=${pass}&action=get_subtitle&id=${encodeURIComponent(id)}`,
    )
    push(`${base}/subtitle/${userRaw}/${passRaw}/${id}`)
    push(`${base}/subtitles/${userRaw}/${passRaw}/${id}`)
    for (const ext of ['srt', 'vtt', 'ass']) {
      push(`${base}/subtitle/${userRaw}/${passRaw}/${id}.${ext}`)
      push(`${base}/subtitles/${userRaw}/${passRaw}/${id}.${ext}`)
      if (entry.language && entry.language !== 'und') {
        const short = entry.language.split('-')[0]
        push(`${base}/subtitle/${userRaw}/${passRaw}/${id}.${short}.${ext}`)
      }
    }
  }

  return refs
}

export async function fetchSubtitleText(url: string): Promise<string | null> {
  try {
    if (window.streamcast?.fetchText) {
      return await window.streamcast.fetchText(url)
    }
    const response = await fetch(url, {
      headers: {
        Accept: 'text/vtt, text/plain, application/x-subrip, */*',
        'User-Agent': 'StreamCast/1.0',
      },
    })
    if (!response.ok) return null
    return await response.text()
  } catch {
    return null
  }
}

/** Probe candidate URLs; return working SRT/VTT/ASS refs plus how many URLs were tried. */
export async function probeExternalSubtitles(
  refs: ExternalSubtitleRef[],
  limit = 64,
  concurrency = 2,
): Promise<SubtitleProbeResult> {
  const found: ExternalSubtitleRef[] = []
  const foundLangs = new Set<string>()
  const queue = refs.slice(0, limit)
  let tried = 0
  const batchSize = Math.max(1, Math.min(concurrency, 4))

  const consider = async (ref: ExternalSubtitleRef) => {
    if (foundLangs.has(ref.language) && ref.language !== 'und') return
    tried += 1
    const text = await fetchSubtitleText(ref.url)
    if (!text || !looksLikeSubtitlePayload(text)) return
    if (foundLangs.has(ref.language) && ref.language !== 'und') return
    found.push(ref)
    foundLangs.add(ref.language)
  }

  for (let i = 0; i < queue.length; i += batchSize) {
    const batch = queue.slice(i, i + batchSize)
    await Promise.all(batch.map((ref) => consider(ref)))
    if (found.length >= 8) break
  }

  return { found, tried }
}
