/** Shared title metadata helpers (Xtream VOD / series panels). */

export type TitleMetadata = {
  plot?: string
  cast?: string
  director?: string
  genre?: string
  rating?: string
  releaseDate?: string
  backdrop?: string
  studio?: string
}

const CAST_SPLIT = /\s*(?:,|\/|\||\band\b)\s*/i

export function cleanMeta(value: unknown): string | undefined {
  if (value == null) return undefined
  const text = String(value).trim()
  if (!text || text === 'null' || text === 'undefined' || text === 'N/A' || text === '-') {
    return undefined
  }
  return text
}

export function pickMeta(record: Record<string, unknown> | undefined, keys: string[]): string | undefined {
  if (!record) return undefined
  for (const key of keys) {
    const cleaned = cleanMeta(record[key])
    if (cleaned) return cleaned
  }
  return undefined
}

/** backdrop_path may be a string or array of URLs. */
export function pickBackdrop(record: Record<string, unknown> | undefined): string | undefined {
  if (!record) return undefined
  const raw = record.backdrop_path ?? record.backdrop ?? record.backdrops
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      const cleaned = cleanMeta(entry)
      if (cleaned) return cleaned
    }
    return undefined
  }
  return cleanMeta(raw)
}

export function yearFromRelease(releaseDate?: string): string | undefined {
  if (!releaseDate) return undefined
  const match = /(\d{4})/.exec(releaseDate)
  return match?.[1]
}

export function splitCastNames(cast?: string): string[] {
  if (!cast) return []
  const seen = new Set<string>()
  const names: string[] = []
  for (const part of cast.split(CAST_SPLIT)) {
    const name = part.replace(/\s+/g, ' ').trim()
    if (!name || name.length < 2) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }
  return names
}

export function titleHasActor(cast: string | undefined, actor: string): boolean {
  const needle = actor.trim().toLowerCase()
  if (!needle || !cast) return false
  return splitCastNames(cast).some((name) => name.toLowerCase() === needle)
}

export function extractTitleMetadata(record: Record<string, unknown> | undefined): TitleMetadata {
  if (!record) return {}
  return {
    plot: pickMeta(record, ['plot', 'description', 'overview', 'movie_description']),
    cast: pickMeta(record, ['cast', 'actors', 'actor']),
    director: pickMeta(record, ['director', 'directors']),
    genre: pickMeta(record, ['genre', 'genres', 'category']),
    rating: pickMeta(record, ['rating', 'rating_5based', 'imdb_rating', 'score']),
    releaseDate: pickMeta(record, [
      'releaseDate',
      'release_date',
      'releasedate',
      'released_date',
      'year',
    ]),
    backdrop: pickBackdrop(record),
    studio: pickMeta(record, ['studio', 'network', 'production', 'company']),
  }
}
