// This cache holds only the public app shell. Protected responses never enter CacheStorage.
const prefix = 'poshan-shell-',
  cacheName = prefix + 'care-6'
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName)
      const res = await fetch('/', { cache: 'reload' })
      if (!res.ok) throw Error('Shell not available')
      const html = await res.clone().text()
      const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
      const css = assets.filter((a) => a.endsWith('.css'))
      for (const file of css) {
        const body = await (await fetch(file)).text()
        assets.push(...Array.from(body.matchAll(/(\/assets\/[a-zA-Z0-9._-]+\.woff2)/g), (m) => m[1]))
      }
      await cache.addAll([...new Set(assets)])
      await cache.put('/', res)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith(prefix) && k !== cacheName) await caches.delete(k)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  const r = e.request,
    u = new URL(r.url)
  if (
    r.method !== 'GET' ||
    u.origin !== self.location.origin ||
    r.headers.has('Authorization') ||
    u.pathname.startsWith('/api')
  )
    return
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).catch(() => caches.match('/', { ignoreVary: true })))
    return
  }
  if (/^\/(assets|ocr)\//.test(u.pathname))
    e.respondWith(
      (async () => {
        // The API host varies CORS headers by Origin. Asset bytes are public and
        // identical for same-origin module requests and installation fetches.
        const cached = await caches.match(r, { ignoreVary: true })
        if (cached) return cached
        const res = await fetch(r)
        if (res.ok && res.status === 200 && !res.headers.get('content-type')?.includes('text/html')) {
          try {
            await (await caches.open(cacheName)).put(r, res.clone())
          } catch {
            /* Serve even on low storage. */
          }
        }
        return res
      })(),
    )
})
