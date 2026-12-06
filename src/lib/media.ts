export type MediaKind = 'live' | 'movie' | 'series' | 'episode'

export type MediaItem = {
  id: string
  name: string
  url: string
  group: string
  kind: MediaKind
  logo?: string
  tvgId?: string
  alternateUrls?: string[]
  seriesId?: string
  seriesTitle?: string
  episodeLabel?: string
  seasonNumber?: number
  episodeNumber?: number
  episodeTitle?: string
  containerExtension?: string
  plot?: string
  cast?: string
  director?: string
  genre?: string
  rating?: string
  releaseDate?: string
  backdrop?: string
  studio?: string
}

export type SeriesShow = {
  id: string
  name: string
  group: string
  logo?: string
  plot?: string
  cast?: string
  director?: string
  genre?: string
  rating?: string
  releaseDate?: string
  backdrop?: string
  studio?: string
}

export type PlaylistMeta = {
  name: string
  source: string
  loadedAt: string
  channelCount: number
  movieCount?: number
  seriesCount?: number
}

export type ContentLibrary = {
  live: MediaItem[]
  movies: MediaItem[]
  series: SeriesShow[]
}

/** Parse S01E05-style labels into season/episode numbers. */
export function parseEpisodeLabel(label?: string): { season: number; episode: number } | null {
  if (!label) return null
  const match = /S(\d+)\s*E(\d+)/i.exec(label)
  if (!match) return null
  return { season: Number(match[1]), episode: Number(match[2]) }
}

const ATTR_RE = /([a-zA-Z0-9-]+)="([^"]*)"/g

function parseAttributes(line: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  let match: RegExpExecArray | null
  ATTR_RE.lastIndex = 0
  while ((match = ATTR_RE.exec(line)) !== null) {
    attrs[match[1]] = match[2]
  }
  return attrs
}

function extractName(line: string): string {
  const comma = line.lastIndexOf(',')
  if (comma === -1) return 'Unknown channel'
  return line.slice(comma + 1).trim() || 'Unknown channel'
}

/** Parse classic M3U playlists as Live TV entries. */
export function parseM3U(content: string): MediaItem[] {
  const lines = content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  const channels: MediaItem[] = []
  let pending: Partial<MediaItem> | null = null

  for (const line of lines) {
    if (line.startsWith('#EXTINF:')) {
      const attrs = parseAttributes(line)
      pending = {
        name: extractName(line),
        group: attrs['group-title']?.trim() || 'Uncategorized',
        logo: attrs['tvg-logo'] || undefined,
        tvgId: attrs['tvg-id'] || undefined,
        kind: 'live',
      }
      continue
    }

    if (line.startsWith('#')) continue

    if (pending) {
      const url = line
      channels.push({
        id: `m3u:${pending.name}|${url}`,
        name: pending.name || 'Unknown channel',
        url,
        group: pending.group || 'Uncategorized',
        logo: pending.logo,
        tvgId: pending.tvgId,
        kind: 'live',
      })
      pending = null
    }
  }

  return channels
}

export function groupMedia(items: MediaItem[] | SeriesShow[]): Record<string, number> {
  return items.reduce<Record<string, number>>((acc, item) => {
    const key = item.group || 'Uncategorized'
    acc[key] = (acc[key] ?? 0) + 1
    return acc
  }, {})
}

export function emptyLibrary(): ContentLibrary {
  return { live: [], movies: [], series: [] }
}
