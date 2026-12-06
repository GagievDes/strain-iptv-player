import type { ContentLibrary, MediaItem, SeriesShow } from './media'
import type { XtreamCredentials } from './xtream'

export type WatchProgress = {
  id: string
  kind: 'live' | 'movie' | 'episode'
  title: string
  group: string
  logo?: string
  url: string
  alternateUrls?: string[]
  seriesId?: string
  seriesTitle?: string
  episodeLabel?: string
  positionSeconds: number
  durationSeconds?: number
  updatedAt: string
}

const STORAGE_KEY = 'streamcast.v3'
const LEGACY_KEYS = ['streamcast.v2', 'streamcast.v1']

export type PersistedState = {
  favorites: string[]
  recentUrls: string[]
  xtream?: XtreamCredentials
  watchHistory: WatchProgress[]
  /** Kept for M3U-only sessions */
  lastM3uContent?: string
  lastMetaName?: string
  lastMetaSource?: string
}

const defaultState: PersistedState = {
  favorites: [],
  recentUrls: [],
  watchHistory: [],
}

export function loadState(): PersistedState {
  try {
    for (const key of [STORAGE_KEY, ...LEGACY_KEYS]) {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw) as Partial<PersistedState> & {
        lastPlaylistContent?: string
        lastPlaylistMeta?: { name?: string; source?: string }
      }
      return {
        ...defaultState,
        ...parsed,
        watchHistory: parsed.watchHistory ?? [],
        lastM3uContent: parsed.lastM3uContent ?? parsed.lastPlaylistContent,
        lastMetaName: parsed.lastMetaName ?? parsed.lastPlaylistMeta?.name,
        lastMetaSource: parsed.lastMetaSource ?? parsed.lastPlaylistMeta?.source,
      }
    }
    return { ...defaultState }
  } catch {
    return { ...defaultState }
  }
}

export function saveState(state: PersistedState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

export function toggleFavorite(favorites: string[], id: string): string[] {
  return favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id]
}

export function rememberUrl(recentUrls: string[], url: string): string[] {
  return [url, ...recentUrls.filter((item) => item !== url)].slice(0, 6)
}

export function upsertWatchProgress(history: WatchProgress[], entry: WatchProgress): WatchProgress[] {
  const without = history.filter((item) => item.id !== entry.id)
  // Also collapse older entries from same series to keep list tidy when same show continues
  const cleaned =
    entry.kind === 'episode' && entry.seriesId
      ? without.filter((item) => item.seriesId !== entry.seriesId)
      : without
  return [entry, ...cleaned].slice(0, 40)
}

export function filterLibraryItems(
  items: Array<MediaItem | SeriesShow>,
  query: string,
  group: string | null,
  favoritesOnly: boolean,
  favorites: string[],
): Array<MediaItem | SeriesShow> {
  const normalized = query.trim().toLowerCase()
  return items.filter((item) => {
    if (favoritesOnly && !favorites.includes(item.id)) return false
    if (group && item.group !== group) return false
    if (!normalized) return true
    return (
      item.name.toLowerCase().includes(normalized) ||
      item.group.toLowerCase().includes(normalized)
    )
  })
}

export function mediaToM3U(items: MediaItem[]): string {
  return `#EXTM3U\n${items
    .map(
      (item) =>
        `#EXTINF:-1 tvg-id="${item.tvgId ?? ''}" tvg-logo="${item.logo ?? ''}" group-title="${item.group}",${item.name}\n${item.url}`,
    )
    .join('\n')}`
}

export function libraryCounts(library: ContentLibrary) {
  return {
    live: library.live.length,
    movies: library.movies.length,
    series: library.series.length,
  }
}
