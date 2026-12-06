# Strain IPTV relay (Cloudflare Worker)

GitHub Pages is HTTPS. Most Xtream Codes providers serve the API and the streams over plain HTTP and do not send CORS headers. A browser will not call those URLs directly. This Worker is an optional relay you deploy on the free Cloudflare Workers plan. The app sends it the provider URL; it fetches that URL and adds CORS headers. HLS playlists are rewritten so every segment, key, and nested playlist also goes through the relay.

Logins are not stored here. The player keeps the username and password in the browser only, and puts them on the provider URL the way Xtream always has.

The Worker runs on Cloudflare's network. It can reach providers that are on the public internet. It cannot reach a server that only exists on your home LAN — use the Windows app for that.

It refuses localhost, link-local, and private IP addresses. Anyone who knows the Worker URL can ask it to fetch a public URL. Before you share the URL, set `ALLOWED_HOSTS` in `wrangler.toml` to your provider's hostname.

## Deploy

1. Create a free account at https://dash.cloudflare.com and open Workers.
2. From this folder:

```bash
cd proxy
npx wrangler login
npx wrangler deploy
```

3. Wrangler prints an address like `https://strain-iptv-relay.<your-subdomain>.workers.dev`.
4. In Strain IPTV Player on GitHub Pages, paste that address into **Proxy URL** (no path, no trailing slash) and sign in again.

If the name `strain-iptv-relay` is already taken on your account, change `name` in `wrangler.toml` and deploy again.

## Try it

```text
https://YOUR-WORKER.workers.dev/?url=https%3A%2F%2Fexample.com%2Fplaylist.m3u8
```

A playlist response should be `application/vnd.apple.mpegurl` and its segment lines should point back at the Worker.
