import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, FileUp, KeyRound, Link2, LoaderCircle, Server } from 'lucide-react'
import type { XtreamCredentials } from '../lib/xtream'

type SourceMode = 'xtream' | 'url' | 'file'

type PlaylistImporterProps = {
  recentUrls: string[]
  savedXtream?: XtreamCredentials
  busy: boolean
  error: string | null
  onOpenFile: () => void
  onLoadUrl: (url: string) => void
  onLoadXtream: (creds: XtreamCredentials) => void
  onLoadDemo: () => void
}

export function PlaylistImporter({
  recentUrls,
  savedXtream,
  busy,
  error,
  onOpenFile,
  onLoadUrl,
  onLoadXtream,
  onLoadDemo,
}: PlaylistImporterProps) {
  const [mode, setMode] = useState<SourceMode>('xtream')
  const [url, setUrl] = useState('')
  const [server, setServer] = useState(savedXtream?.server ?? '')
  const [username, setUsername] = useState(savedXtream?.username ?? '')
  const [password, setPassword] = useState(savedXtream?.password ?? '')
  const [showPassword, setShowPassword] = useState(false)

  const handleUrlSubmit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = url.trim()
    if (!trimmed) return
    onLoadUrl(trimmed)
  }

  const handleXtreamSubmit = (event: FormEvent) => {
    event.preventDefault()
    onLoadXtream({ server, username, password })
  }

  return (
    <section className="importer" aria-label="Playlist sources">
      <div className="importer-head">
        <p className="eyebrow">Connect</p>
        <h2>Add your IPTV source</h2>
        <p>Sign in with Xtream Codes, load an M3U URL, or open a local playlist file.</p>
      </div>

      <div className="mode-tabs" role="tablist" aria-label="Source type">
        <button
          type="button"
          role="tab"
          className={mode === 'xtream' ? 'is-on' : ''}
          aria-selected={mode === 'xtream'}
          onClick={() => setMode('xtream')}
        >
          Xtream login
        </button>
        <button
          type="button"
          role="tab"
          className={mode === 'url' ? 'is-on' : ''}
          aria-selected={mode === 'url'}
          onClick={() => setMode('url')}
        >
          M3U URL
        </button>
        <button
          type="button"
          role="tab"
          className={mode === 'file' ? 'is-on' : ''}
          aria-selected={mode === 'file'}
          onClick={() => setMode('file')}
        >
          File
        </button>
      </div>

      {mode === 'xtream' && (
        <form className="stack-form" onSubmit={handleXtreamSubmit}>
          <label className="field">
            <span>Server</span>
            <div className="field-shell">
              <Server size={16} aria-hidden />
              <input
                type="text"
                autoComplete="url"
                placeholder="http://host:port or host:port"
                value={server}
                onChange={(event) => setServer(event.target.value)}
                disabled={busy}
                required
              />
            </div>
          </label>

          <label className="field">
            <span>Username</span>
            <div className="field-shell">
              <KeyRound size={16} aria-hidden />
              <input
                type="text"
                autoComplete="username"
                placeholder="Provider username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                disabled={busy}
                required
              />
            </div>
          </label>

          <label className="field">
            <span>Password</span>
            <div className="field-shell">
              <KeyRound size={16} aria-hidden />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Provider password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={busy}
                required
              />
              <button
                type="button"
                className="field-action"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          <button
            type="submit"
            className="primary-btn wide"
            disabled={busy || !server.trim() || !username.trim() || !password}
          >
            {busy ? <LoaderCircle size={16} className="spin" /> : 'Sign in & load channels'}
          </button>
          <p className="hint">Saved on this device only, so you can reconnect faster next time.</p>
        </form>
      )}

      {mode === 'url' && (
        <form className="stack-form" onSubmit={handleUrlSubmit}>
          <label className="field">
            <span>Playlist URL</span>
            <div className="field-shell">
              <Link2 size={16} aria-hidden />
              <input
                type="url"
                placeholder="https://example.com/playlist.m3u"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                disabled={busy}
                required
              />
            </div>
          </label>
          <button type="submit" className="primary-btn wide" disabled={busy || !url.trim()}>
            {busy ? <LoaderCircle size={16} className="spin" /> : 'Load playlist URL'}
          </button>

          {recentUrls.length > 0 && (
            <div className="recent-urls">
              <p>Recent URLs</p>
              <ul>
                {recentUrls.map((item) => (
                  <li key={item}>
                    <button type="button" onClick={() => onLoadUrl(item)} disabled={busy}>
                      {item}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>
      )}

      {mode === 'file' && (
        <div className="file-panel">
          <button type="button" className="primary-btn wide" onClick={onOpenFile} disabled={busy}>
            <FileUp size={16} />
            Open M3U / M3U8 file
          </button>
          <button type="button" className="ghost-btn wide" onClick={onLoadDemo} disabled={busy}>
            Try sample channels
          </button>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
