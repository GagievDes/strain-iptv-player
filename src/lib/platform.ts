const PROXY_STORAGE_KEY = 'strain.web.proxyUrl'

export const PROXY_BLOCKED_MESSAGE =
  'The browser blocked this provider. This site is HTTPS, and most IPTV servers use plain HTTP or omit CORS headers, so the browser will not call them directly. Deploy the Cloudflare Worker in the proxy folder, paste its https://….workers.dev address into Proxy URL, and try again. Your login stays in this browser only.'

export class ProviderBlockedError extends Error {
  constructor(message = PROXY_BLOCKED_MESSAGE) {
    super(message)
    this.name = 'ProviderBlockedError'
  }
}

export function isDesktopApp(): boolean {
  return Boolean(window.streamcast?.isElectron)
}

export function getProxyUrl(): string {
  if (isDesktopApp()) return ''
  try {
    return (localStorage.getItem(PROXY_STORAGE_KEY) || '').trim().replace(/\/+$/, '')
  } catch {
    return ''
  }
}

export function setProxyUrl(value: string) {
  const trimmed = value.trim().replace(/\/+$/, '')
  if (!trimmed) localStorage.removeItem(PROXY_STORAGE_KEY)
  else localStorage.setItem(PROXY_STORAGE_KEY, trimmed)
}

export function throughProxy(targetUrl: string): string {
  const proxy = getProxyUrl()
  if (!proxy) return targetUrl
  let parsed: URL
  try {
    parsed = new URL(targetUrl)
  } catch {
    return targetUrl
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return targetUrl
  if (targetUrl.startsWith(`${proxy}/`) || targetUrl.startsWith(`${proxy}?`)) return targetUrl
  return `${proxy}/?url=${encodeURIComponent(targetUrl)}`
}

export function isBlockedFetchError(error: unknown): boolean {
  if (error instanceof ProviderBlockedError) return true
  if (error instanceof TypeError) return true
  const message = error instanceof Error ? error.message : String(error ?? '')
  return /failed to fetch|networkerror|load failed|cors|mixed content|blocked by/i.test(message)
}

/** Plain HTTP from an HTTPS page is blocked before CORS. Fail with the proxy hint. */
export function assertWebReachable(url: string) {
  if (isDesktopApp() || getProxyUrl()) return
  if (typeof location === 'undefined' || location.protocol !== 'https:') return
  try {
    if (new URL(url).protocol === 'http:') throw new ProviderBlockedError()
  } catch (error) {
    if (error instanceof ProviderBlockedError) throw error
  }
}

export async function fetchJson(url: string): Promise<unknown> {
  if (window.streamcast?.fetchJson) return window.streamcast.fetchJson(url)
  assertWebReachable(url)
  try {
    const response = await fetch(throughProxy(url), {
      headers: { Accept: 'application/json, text/plain, */*' },
    })
    if (!response.ok) throw new Error(`Provider request failed (${response.status})`)
    const text = await response.text()
    try {
      return JSON.parse(text)
    } catch {
      throw new Error('Provider returned invalid data. Check server URL.')
    }
  } catch (error) {
    if (error instanceof ProviderBlockedError) throw error
    if (error instanceof Error && error.name !== 'TypeError' && !isBlockedFetchError(error)) throw error
    if (isBlockedFetchError(error)) throw new ProviderBlockedError()
    throw error
  }
}

export async function fetchText(url: string): Promise<string | null> {
  if (window.streamcast?.fetchText) return window.streamcast.fetchText(url)
  try {
    assertWebReachable(url)
    const response = await fetch(throughProxy(url), {
      headers: { Accept: 'text/vtt, text/plain, application/x-subrip, */*' },
    })
    if (!response.ok) return null
    return await response.text()
  } catch {
    return null
  }
}
