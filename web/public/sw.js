const worker = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self))
const cache = 'miniprint-site-v3'
const shell = [
  'index.html',
  'app.js',
  'editor-state.js',
  'dom.js',
  'session.js',
  'errors.js',
  'templates.js',
  'photos.js',
  'images.js',
  'raster.js',
  'typography.js',
  'updates.js',
  'print-bar.js',
  'modules.js',
  'decor.js',
  'sortable.js',
  'qrcode.js',
  'printer.js',
  'components.css',
  'style.css',
  'icons.svg',
  'mark.svg',
  '192.png',
  '512.png',
  'manifest.webmanifest',
]
worker.oninstall = (e) =>
  e.waitUntil(
    (async () => {
      const store = await caches.open(cache)
      // Bypass the HTTP cache and activate only after the entire release is ready.
      await store.addAll(shell.map((file) => new Request(file, { cache: 'reload' })))
      const html = await (await store.match('index.html')).text()
      if (!html.includes('data-version="' + cache + '"')) throw Error('Release mismatch')
      await worker.skipWaiting()
    })(),
  )
worker.onmessage = (e) => {
  if (e.data === 'version') e.source?.postMessage({ miniPrintVersion: cache })
}
worker.onactivate = (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (
          key.startsWith('miniprint-office-') ||
          (key.startsWith('miniprint-site-') && key !== cache)
        )
          await caches.delete(key)
      }
      await worker.clients.claim()
    })(),
  )
worker.onfetch = (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(worker.registration.scope)) return
  const key = e.request.mode === 'navigate' ? 'index.html' : e.request
  e.respondWith(
    caches
      .match(key, { cacheName: cache })
      .catch(() => null)
      .then((saved) => saved || fetch(e.request)),
  )
}
