import { useEffect, useMemo, useRef, useState } from 'react'
import { CategorySidebar } from './components/CategorySidebar'
import { HomeScreen, type LibrarySection } from './components/HomeScreen'
import { PlaylistImporter } from './components/PlaylistImporter'
import { SplashScreen } from './components/SplashScreen'
import { ThumbnailGrid } from './components/ThumbnailGrid'
import { TitleDetail } from './components/TitleDetail'
import { VideoPlayer } from './components/VideoPlayer'
import { STRAIN_LOGO_URL } from './lib/brand'
import { parseM3U, type MediaItem, type SeriesShow } from './lib/media'
import {
  loadState,
  mediaToM3U,
  rememberUrl,
  saveState,
  toggleFavorite,
  upsertWatchProgress,
  type WatchProgress,
} from './lib/storage'
import {
  authenticateXtream,
  loadLiveByCategory,
  loadLiveCategories,
  loadMovieCategories,
  loadMoviesByCategory,
  loadSeriesByCategory,
  loadSeriesCategories,
  loadXtreamMovieInfo,
  loadXtreamSeriesEpisodes,
  type XtreamCategory,
  type XtreamCredentials,
} from './lib/xtream'
import { titleHasActor } from './lib/metadata'
import { isBlockedFetchError, ProviderBlockedError, throughProxy } from './lib/platform'

type Session = {
  displayName: string
  base: string
  kind: 'xtream' | 'm3u'
}

type SectionState = {
  categories: XtreamCategory[]
  cache: Record<string, Array<MediaItem | SeriesShow>>
  categoryId: string | null
  loadedCategories: boolean
}

function emptySection(): SectionState {
  return { categories: [], cache: {}, categoryId: null, loadedCategories: false }
}

async function readPlaylistFromUrl(url: string) {
  if (window.streamcast?.fetchPlaylistUrl) {
    return window.streamcast.fetchPlaylistUrl(url)
  }
  try {
    const response = await fetch(throughProxy(url))
    if (!response.ok) throw new Error(`Failed to fetch playlist (${response.status})`)
    const content = await response.text()
    return { path: url, content, name: url.split('/').pop() || 'Remote playlist' }
  } catch (error) {
    if (error instanceof ProviderBlockedError || isBlockedFetchError(error)) throw new ProviderBlockedError()
    throw error
  }
}

async function openLocalPlaylist() {
  if (window.streamcast?.openPlaylistFile) {
    return window.streamcast.openPlaylistFile()
  }
  return new Promise<{ path: string; content: string; name: string } | null>((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl,text/plain'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) {
        resolve(null)
        return
      }
      resolve({ path: file.name, content: await file.text(), name: file.name })
    }
    input.click()
  })
}

function progressToMedia(entry: WatchProgress): MediaItem {
  return {
    id: entry.id,
    name: entry.title,
    url: entry.url,
    alternateUrls: entry.alternateUrls,
    group: entry.group,
    logo: entry.logo,
    kind: entry.kind === 'live' ? 'live' : entry.kind === 'movie' ? 'movie' : 'episode',
    seriesId: entry.seriesId,
    seriesTitle: entry.seriesTitle,
    episodeLabel: entry.episodeLabel,
  }
}

export default function App() {
  const persisted = loadState()
  const [screen, setScreen] = useState<'login' | 'home' | 'browse'>('login')
  const [session, setSession] = useState<Session | null>(null)
  const [xtream, setXtream] = useState<XtreamCredentials | undefined>(persisted.xtream)
  const [m3uLive, setM3uLive] = useState<MediaItem[]>([])
  const [favorites, setFavorites] = useState(persisted.favorites)
  const [recentUrls, setRecentUrls] = useState(persisted.recentUrls)
  const [watchHistory, setWatchHistory] = useState<WatchProgress[]>(persisted.watchHistory)
  const [section, setSection] = useState<LibrarySection>('live')
  const [sections, setSections] = useState<Record<LibrarySection, SectionState>>({
    live: emptySection(),
    movies: emptySection(),
    series: emptySection(),
  })
  const [showLastWatched, setShowLastWatched] = useState(false)
  const [selectedSeries, setSelectedSeries] = useState<SeriesShow | null>(null)
  const [selectedMovie, setSelectedMovie] = useState<MediaItem | null>(null)
  const [actorBrowse, setActorBrowse] = useState<string | null>(null)
  const [episodes, setEpisodes] = useState<MediaItem[]>([])
  const [active, setActive] = useState<MediaItem | null>(null)
  const [resumeAt, setResumeAt] = useState(0)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [catalogBusy, setCatalogBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [booted, setBooted] = useState(false)
  const progressThrottle = useRef(0)
  const sectionsRef = useRef(sections)
  sectionsRef.current = sections

  useEffect(() => {
    const boot = async () => {
      if (persisted.xtream) {
        setBusy(true)
        try {
          const auth = await authenticateXtream(persisted.xtream)
          setXtream(persisted.xtream)
          setSession({ displayName: auth.displayName, base: auth.base, kind: 'xtream' })
          setScreen('home')
        } catch {
          setScreen('login')
        } finally {
          setBusy(false)
        }
      } else if (persisted.lastM3uContent) {
        const live = parseM3U(persisted.lastM3uContent)
        setM3uLive(live)
        setSession({
          displayName: persisted.lastMetaName || 'Playlist',
          base: persisted.lastMetaSource || 'm3u',
          kind: 'm3u',
        })
        setScreen('home')
      } else {
        setScreen('login')
      }
      setBooted(true)
    }
    void boot()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!booted) return
    saveState({
      favorites,
      recentUrls,
      xtream,
      watchHistory,
      lastM3uContent: m3uLive.length ? mediaToM3U(m3uLive) : undefined,
      lastMetaName: session?.displayName,
      lastMetaSource: session?.base,
    })
  }, [booted, favorites, recentUrls, xtream, watchHistory, m3uLive, session])

  const current = sections[section]

  const sectionHistory = useMemo(() => {
    const kind = section === 'live' ? 'live' : section === 'movies' ? 'movie' : 'episode'
    return watchHistory.filter((entry) => entry.kind === kind)
  }, [watchHistory, section])

  const activeCategory = current.categories.find((item) => item.id === current.categoryId) ?? null

  const gridItems = useMemo(() => {
    if (showLastWatched) return sectionHistory
    if (selectedSeries || selectedMovie) return []
    if (session?.kind === 'm3u' && section === 'live') {
      return m3uLive.filter((item) => !activeCategory || item.group === activeCategory.name)
    }
    if (!current.categoryId) return []
    return current.cache[current.categoryId] ?? []
  }, [
    showLastWatched,
    sectionHistory,
    selectedSeries,
    selectedMovie,
    session,
    section,
    m3uLive,
    activeCategory,
    current.categoryId,
    current.cache,
  ])

  const clearDetail = () => {
    setSelectedSeries(null)
    setSelectedMovie(null)
    setEpisodes([])
    setActorBrowse(null)
  }

  const patchSectionCache = (
    nextSection: LibrarySection,
    id: string,
    patch: Partial<MediaItem> & Partial<SeriesShow>,
  ) => {
    setSections((prev) => {
      const sectionState = prev[nextSection]
      let changed = false
      const cache: typeof sectionState.cache = {}
      for (const [catId, items] of Object.entries(sectionState.cache)) {
        const idx = items.findIndex((item) => item.id === id)
        if (idx === -1) {
          cache[catId] = items
          continue
        }
        changed = true
        const nextItems = [...items]
        nextItems[idx] = { ...nextItems[idx], ...patch }
        cache[catId] = nextItems
      }
      if (!changed) return prev
      const updated = { ...sectionState, cache }
      const next = { ...prev, [nextSection]: updated }
      sectionsRef.current = next
      return next
    })
  }

  const libraryTitles = useMemo(() => {
    const out: Array<MediaItem | SeriesShow> = []
    const seen = new Set<string>()
    for (const items of Object.values(sections.movies.cache)) {
      for (const item of items) {
        if (seen.has(item.id)) continue
        seen.add(item.id)
        out.push(item)
      }
    }
    for (const items of Object.values(sections.series.cache)) {
      for (const item of items) {
        if (seen.has(item.id)) continue
        seen.add(item.id)
        out.push(item)
      }
    }
    if (selectedMovie && !seen.has(selectedMovie.id)) out.push(selectedMovie)
    if (selectedSeries && !seen.has(selectedSeries.id)) out.push(selectedSeries)
    return out
  }, [sections.movies.cache, sections.series.cache, selectedMovie, selectedSeries])

  const actorMatches = useMemo(() => {
    if (!actorBrowse) return []
    return libraryTitles.filter((item) => titleHasActor(item.cast, actorBrowse))
  }, [actorBrowse, libraryTitles])

  const ensureCategories = async (nextSection: LibrarySection, creds: XtreamCredentials) => {
    const existing = sectionsRef.current[nextSection]
    if (existing.loadedCategories) return existing
    setCatalogBusy(true)
    try {
      const categories =
        nextSection === 'live'
          ? await loadLiveCategories(creds)
          : nextSection === 'movies'
            ? await loadMovieCategories(creds)
            : await loadSeriesCategories(creds)

      const firstId = categories[0]?.id ?? null
      const updated: SectionState = {
        categories,
        cache: {},
        categoryId: firstId,
        loadedCategories: true,
      }
      setSections((prev) => ({ ...prev, [nextSection]: updated }))
      sectionsRef.current = { ...sectionsRef.current, [nextSection]: updated }
      return updated
    } finally {
      setCatalogBusy(false)
    }
  }

  const ensureCategoryItems = async (
    nextSection: LibrarySection,
    category: XtreamCategory,
    creds: XtreamCredentials,
  ) => {
    if (sectionsRef.current[nextSection].cache[category.id]) {
      setSections((prev) => ({
        ...prev,
        [nextSection]: { ...prev[nextSection], categoryId: category.id },
      }))
      return
    }

    setCatalogBusy(true)
    setError(null)
    try {
      const items =
        nextSection === 'live'
          ? await loadLiveByCategory(creds, category)
          : nextSection === 'movies'
            ? await loadMoviesByCategory(creds, category)
            : await loadSeriesByCategory(creds, category)

      setSections((prev) => {
        const updated = {
          ...prev[nextSection],
          categoryId: category.id,
          cache: { ...prev[nextSection].cache, [category.id]: items },
        }
        const next = { ...prev, [nextSection]: updated }
        sectionsRef.current = next
        return next
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this category.')
    } finally {
      setCatalogBusy(false)
    }
  }

  const openSection = async (nextSection: LibrarySection) => {
    setSection(nextSection)
    setShowLastWatched(false)
    clearDetail()
    setActive(null)
    setQuery('')
    setError(null)
    setScreen('browse')

    if (session?.kind === 'm3u') {
      if (nextSection !== 'live') {
        setError('Movies and Series need an Xtream login.')
      }
      const groups = Array.from(new Set(m3uLive.map((item) => item.group))).sort()
      const categories = groups.map((name) => ({ id: name, name }))
      setSections((prev) => ({
        ...prev,
        live: {
          categories,
          cache: Object.fromEntries(groups.map((name) => [name, m3uLive.filter((i) => i.group === name)])),
          categoryId: categories[0]?.id ?? null,
          loadedCategories: true,
        },
      }))
      return
    }

    if (!xtream) return
    const state = await ensureCategories(nextSection, xtream)
    const category = state.categories.find((item) => item.id === state.categoryId)
    if (category) await ensureCategoryItems(nextSection, category, xtream)
  }

  const handleSelectCategory = async (categoryId: string | null) => {
    if (!categoryId) return
    setShowLastWatched(false)
    clearDetail()
    setQuery('')
    setSections((prev) => ({
      ...prev,
      [section]: { ...prev[section], categoryId },
    }))

    if (session?.kind === 'm3u') return
    if (!xtream) return
    const category = sectionsRef.current[section].categories.find((item) => item.id === categoryId)
    if (category) await ensureCategoryItems(section, category, xtream)
  }

  const handleLoadXtream = async (creds: XtreamCredentials) => {
    setBusy(true)
    setError(null)
    try {
      const auth = await authenticateXtream(creds)
      setXtream(creds)
      setM3uLive([])
      setSections({ live: emptySection(), movies: emptySection(), series: emptySection() })
      setSession({ displayName: auth.displayName, base: auth.base, kind: 'xtream' })
      setScreen('home')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in to Xtream.')
    } finally {
      setBusy(false)
    }
  }

  const handleOpenFile = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await openLocalPlaylist()
      if (!result) return
      const live = parseM3U(result.content)
      setM3uLive(live)
      setXtream(undefined)
      setSections({ live: emptySection(), movies: emptySection(), series: emptySection() })
      setSession({ displayName: result.name, base: result.path, kind: 'm3u' })
      setScreen('home')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open playlist.')
    } finally {
      setBusy(false)
    }
  }

  const handleLoadUrl = async (url: string) => {
    setBusy(true)
    setError(null)
    try {
      const result = await readPlaylistFromUrl(url)
      const live = parseM3U(result.content)
      setM3uLive(live)
      setXtream(undefined)
      setRecentUrls((prev) => rememberUrl(prev, url))
      setSections({ live: emptySection(), movies: emptySection(), series: emptySection() })
      setSession({ displayName: result.name, base: result.path, kind: 'm3u' })
      setScreen('home')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load playlist URL.')
    } finally {
      setBusy(false)
    }
  }

  const handleLoadDemo = async () => {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}sample-playlist.m3u`)
      if (!response.ok) throw new Error('Sample playlist is missing.')
      const live = parseM3U(await response.text())
      setM3uLive(live)
      setXtream(undefined)
      setSections({ live: emptySection(), movies: emptySection(), series: emptySection() })
      setSession({ displayName: 'Sample playlist', base: 'built-in', kind: 'm3u' })
      setScreen('home')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load demo channels.')
    } finally {
      setBusy(false)
    }
  }

  const handleSignOut = () => {
    setSession(null)
    setXtream(undefined)
    setM3uLive([])
    setSections({ live: emptySection(), movies: emptySection(), series: emptySection() })
    setActive(null)
    setScreen('login')
  }

  const handleOpenSeries = async (show: SeriesShow) => {
    if (!xtream) {
      setError('Series details require an Xtream login.')
      return
    }
    setCatalogBusy(true)
    setSelectedMovie(null)
    setSelectedSeries(show)
    setEpisodes([])
    setError(null)
    try {
      const result = await loadXtreamSeriesEpisodes(xtream, show)
      setSelectedSeries(result.show)
      setEpisodes(result.episodes)
      patchSectionCache('series', result.show.id, result.show)
    } catch (err) {
      setSelectedSeries(null)
      setEpisodes([])
      setError(err instanceof Error ? err.message : 'Could not load episodes.')
    } finally {
      setCatalogBusy(false)
    }
  }

  const handleOpenMovie = async (item: MediaItem) => {
    setSelectedSeries(null)
    setEpisodes([])
    setSelectedMovie(item)
    if (!xtream || item.kind !== 'movie') return
    setError(null)
    try {
      const enriched = await loadXtreamMovieInfo(xtream, item)
      setSelectedMovie((current) => (current?.id === enriched.id ? enriched : current))
      patchSectionCache('movies', enriched.id, enriched)
    } catch {
      // Keep list-level metadata if get_vod_info fails.
    }
  }

  const handleSelectActor = (actor: string) => {
    setSelectedMovie(null)
    setSelectedSeries(null)
    setEpisodes([])
    setActive(null)
    setQuery('')
    setShowLastWatched(false)
    setActorBrowse(actor)
  }

  const playMedia = (item: MediaItem, resumeSeconds = 0) => {
    setActive(item)
    setResumeAt(resumeSeconds)
  }

  const handleProgress = (payload: { positionSeconds: number; durationSeconds: number }) => {
    if (!active || active.kind === 'live') return
    const now = Date.now()
    if (now - progressThrottle.current < 4000) return
    progressThrottle.current = now
    setWatchHistory((prev) =>
      upsertWatchProgress(prev, {
        id: active.id,
        kind: active.kind === 'movie' ? 'movie' : 'episode',
        title: active.name,
        group: active.group,
        logo: active.logo,
        url: active.url,
        alternateUrls: active.alternateUrls,
        seriesId: active.seriesId,
        seriesTitle: active.seriesTitle,
        episodeLabel: active.episodeLabel,
        positionSeconds: payload.positionSeconds,
        durationSeconds: payload.durationSeconds,
        updatedAt: new Date().toISOString(),
      }),
    )
  }

  if (screen === 'login') {
    return (
      <>
        <SplashScreen ready={booted} />
        <div className="app-shell is-login">
          <div className="login-shell">
            <header className="brand-block">
              <img className="brand-logo" src={STRAIN_LOGO_URL} alt="" width={52} height={52} />
              <div>
                <p className="brand-name">Strain IPTV Player</p>
                <p className="brand-tag">Sign in to your IPTV service</p>
              </div>
            </header>
            <PlaylistImporter
              recentUrls={recentUrls}
              savedXtream={xtream}
              busy={busy}
              error={error}
              onOpenFile={() => void handleOpenFile()}
              onLoadUrl={(url) => void handleLoadUrl(url)}
              onLoadXtream={(creds) => void handleLoadXtream(creds)}
              onLoadDemo={() => void handleLoadDemo()}
            />
          </div>
        </div>
      </>
    )
  }

  if (screen === 'home') {
    if (!session) {
      return (
        <>
          <SplashScreen ready={booted} />
          <div className="app-shell is-login">
            <div className="login-shell">
              <p className="form-error">Session expired. Please sign in again.</p>
              <button type="button" className="primary-btn" onClick={() => setScreen('login')}>
                Back to login
              </button>
            </div>
          </div>
        </>
      )
    }
    return (
      <>
        <SplashScreen ready={booted} />
        <div className="app-shell is-home">
          <HomeScreen
            displayName={session.displayName}
            onOpenSection={(next) => void openSection(next)}
            onSignOut={handleSignOut}
            onChangeSource={() => setScreen('login')}
          />
        </div>
      </>
    )
  }

  if (screen !== 'browse' || !session) {
    return <SplashScreen ready={booted} />
  }

  const gridTitle = showLastWatched
    ? 'Last watched'
    : actorBrowse
      ? actorBrowse
      : activeCategory?.name || 'Select a category'

  const showingDetail = Boolean(selectedSeries || selectedMovie)
  const showingActorBrowse = Boolean(actorBrowse) && !showingDetail && !active

  return (
    <>
      <SplashScreen ready={booted} />
      <div className="app-shell is-browse">
      <CategorySidebar
        section={section}
        categories={current.categories}
        activeCategoryId={current.categoryId}
        onSelectCategory={(id) => void handleSelectCategory(id)}
        lastWatchedCount={sectionHistory.length}
        showLastWatched={showLastWatched}
        onSelectLastWatched={() => {
          setShowLastWatched(true)
          clearDetail()
          setActive(null)
        }}
        onGoHome={() => {
          setScreen('home')
          setActive(null)
          clearDetail()
        }}
      />

      <main className="browse-main">
        {error && <p className="form-error browse-error">{error}</p>}

        {active ? (
          <div className="player-wrap">
            <button type="button" className="ghost-btn compact player-back" onClick={() => setActive(null)}>
              ← Back to details
            </button>
            <VideoPlayer
              item={active}
              resumeAtSeconds={resumeAt}
              xtream={xtream ?? loadState().xtream}
              onProgress={handleProgress}
            />
          </div>
        ) : showingDetail ? (
          <TitleDetail
            mode={selectedMovie ? 'movie' : 'series'}
            movie={selectedMovie}
            series={selectedSeries}
            episodes={episodes}
            loading={catalogBusy}
            watchHistory={watchHistory}
            onBack={() => {
              if (actorBrowse) {
                setSelectedMovie(null)
                setSelectedSeries(null)
                setEpisodes([])
              } else {
                clearDetail()
              }
            }}
            onPlay={playMedia}
            onSelectActor={handleSelectActor}
          />
        ) : showingActorBrowse ? (
          <ThumbnailGrid
            title={gridTitle}
            subtitle="Titles with this cast"
            items={actorMatches}
            activeId={null}
            favorites={favorites}
            loading={false}
            mode="movies"
            search={query}
            onSearch={setQuery}
            onBack={() => setActorBrowse(null)}
            emptyTitle="No matching titles"
            emptyHint="Cast data is only available for titles already loaded from your provider. Open more categories, then try again."
            onSelectMedia={(item) => {
              if (item.kind === 'movie') void handleOpenMovie(item)
              else playMedia(item, 0)
            }}
            onSelectSeries={(show) => void handleOpenSeries(show)}
            onSelectHistory={(entry) => {
              if (entry.kind === 'movie') {
                void handleOpenMovie(progressToMedia(entry))
                return
              }
              if (entry.kind === 'episode' && entry.seriesId) {
                void handleOpenSeries({
                  id: entry.seriesId,
                  name: entry.seriesTitle || entry.title,
                  group: entry.group,
                  logo: entry.logo,
                })
                return
              }
              playMedia(progressToMedia(entry), entry.positionSeconds)
            }}
            onToggleFavorite={(id) => setFavorites((prev) => toggleFavorite(prev, id))}
          />
        ) : (
          <ThumbnailGrid
            title={gridTitle}
            subtitle={section === 'live' ? 'Live Channels' : section === 'movies' ? 'Movies' : 'Series'}
            items={gridItems}
            activeId={null}
            favorites={favorites}
            loading={catalogBusy}
            mode={showLastWatched ? 'history' : section}
            search={query}
            onSearch={setQuery}
            onSelectMedia={(item) => {
              if (item.kind === 'movie') void handleOpenMovie(item)
              else playMedia(item, 0)
            }}
            onSelectSeries={(show) => void handleOpenSeries(show)}
            onSelectHistory={(entry) => {
              if (entry.kind === 'movie') {
                void handleOpenMovie(progressToMedia(entry))
                return
              }
              if (entry.kind === 'episode' && entry.seriesId) {
                void handleOpenSeries({
                  id: entry.seriesId,
                  name: entry.seriesTitle || entry.title,
                  group: entry.group,
                  logo: entry.logo,
                })
                return
              }
              playMedia(progressToMedia(entry), entry.positionSeconds)
            }}
            onToggleFavorite={(id) => setFavorites((prev) => toggleFavorite(prev, id))}
          />
        )}
      </main>
    </div>
    </>
  )
}
