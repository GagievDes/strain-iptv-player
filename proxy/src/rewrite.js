/** Pure playlist / host helpers shared by the Worker and the node tests. */

export function isBlockedHost(hostname) {
  const host = String(hostname || '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
  if (!host) return true
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::'
  ) {
    return true
  }

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (ipv4) {
    const parts = ipv4.slice(1).map((part) => Number(part))
    if (parts.some((part) => part > 255)) return true
    const [a, b] = parts
    if (a === 10 || a === 127 || a === 0) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    return false
  }

  if (host.includes(':')) {
    const head = host.split(':')[0]
    if (head === 'fe80' || head === 'fc00' || head.startsWith('fd')) return true
  }
  return false
}

export function hostAllowed(hostname, allowlist) {
  const allow = String(allowlist || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  if (allow.length === 0) return true
  const host = hostname.toLowerCase()
  return allow.some((entry) => host === entry || host.endsWith(`.${entry}`))
}

function absoluteUrl(base, ref) {
  try {
    return new URL(ref, base).toString()
  } catch {
    return null
  }
}

export function proxyUrl(proxyOrigin, absolute) {
  const origin = String(proxyOrigin).replace(/\/+$/, '')
  return `${origin}/?url=${encodeURIComponent(absolute)}`
}

/** Rewrite media playlists so every segment, key, and nested playlist goes back through the worker. */
export function rewritePlaylist(body, playlistUrl, proxyOrigin) {
  const base = new URL(playlistUrl)
  return String(body)
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim()
      if (!trimmed) return line
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]*)"/g, (match, uri) => {
          const absolute = absoluteUrl(base, uri)
          if (!absolute) return match
          return `URI="${proxyUrl(proxyOrigin, absolute)}"`
        })
      }
      const absolute = absoluteUrl(base, trimmed)
      if (!absolute) return line
      return proxyUrl(proxyOrigin, absolute)
    })
    .join('\n')
}
