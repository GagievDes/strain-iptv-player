import { hostAllowed, isBlockedHost, rewritePlaylist } from './rewrite.js'

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'Range, Accept, Content-Type',
  'access-control-expose-headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
}

function jsonError(status, message) {
  return new Response(message, {
    status,
    headers: { ...CORS, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function looksLikePlaylist(upstream, contentType) {
  if (/mpegurl|m3u8/i.test(contentType)) return true
  return /\.m3u8?$/i.test(upstream.pathname)
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS })
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonError(405, 'Only GET, HEAD, and OPTIONS are supported.')
    }

    const incoming = new URL(request.url)
    const target = incoming.searchParams.get('url')
    if (!target) {
      return jsonError(
        400,
        'Strain IPTV relay. Request /?url=https://your-provider/player_api.php?... — deploy steps are in proxy/README.md.',
      )
    }

    let upstream
    try {
      upstream = new URL(target)
    } catch {
      return jsonError(400, 'url must be an absolute http(s) address.')
    }
    if (upstream.protocol !== 'http:' && upstream.protocol !== 'https:') {
      return jsonError(400, 'Only http and https URLs can be relayed.')
    }
    if (isBlockedHost(upstream.hostname) || !hostAllowed(upstream.hostname, env.ALLOWED_HOSTS)) {
      return jsonError(403, 'That host is not allowed.')
    }

    const headers = new Headers()
    const range = request.headers.get('Range')
    if (range) headers.set('Range', range)
    headers.set('Accept', request.headers.get('Accept') || '*/*')
    headers.set('User-Agent', 'StrainIPTVPlayer/1.3')

    let upstreamResponse
    try {
      upstreamResponse = await fetch(upstream.toString(), {
        method: request.method,
        headers,
        redirect: 'follow',
      })
    } catch {
      return jsonError(502, 'The provider could not be reached from the relay.')
    }

    const contentType = upstreamResponse.headers.get('content-type') || ''
    if (request.method === 'GET' && looksLikePlaylist(upstream, contentType)) {
      const text = await upstreamResponse.text()
      const rewritten = rewritePlaylist(text, upstream.toString(), incoming.origin)
      return new Response(rewritten, {
        status: upstreamResponse.status,
        headers: {
          ...CORS,
          'content-type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'cache-control': 'no-store',
        },
      })
    }

    const out = new Headers(CORS)
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const value = upstreamResponse.headers.get(name)
      if (value) out.set(name, value)
    }
    return new Response(upstreamResponse.body, { status: upstreamResponse.status, headers: out })
  },
}
