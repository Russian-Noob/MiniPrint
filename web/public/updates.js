import { $ } from './dom.js'
// Keep edits, active print jobs and the Bluetooth session intact on upgrades.
export function watchUpdates(shouldDefer, canReload) {
  if (!('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  let edited = false,
    refreshing = false
  for (const event of ['input', 'change', 'click', 'pointerdown']) {
    document.addEventListener(
      event,
      (e) => {
        if (e.target instanceof Element && e.target.closest('#editor,#preview,dialog'))
          edited = true
      },
      true,
    )
  }
  const reload = () => {
    if (refreshing || !canReload()) return
    refreshing = true
    location.reload()
  }
  $('applyUpdate').onclick = reload
  const askVersion = () => sw.controller?.postMessage('version')
  sw.addEventListener('message', (e) => {
    if (e.source !== sw.controller || !e.data?.miniPrintVersion) return
    if (e.data.miniPrintVersion === document.documentElement.dataset.version) return
    if (edited || shouldDefer() || !canReload() || document.querySelector('dialog[open]')) {
      $('updateNotice').hidden = false
    } else reload()
  })
  sw.addEventListener('controllerchange', askVersion)
  askVersion()
  sw.register('./sw.js', { updateViaCache: 'none' })
    .then((registration) => {
      const check = () => {
        if (document.hidden || !navigator.onLine) return
        askVersion()
        if (!registration.installing) registration.update().catch(() => {})
      }
      window.addEventListener('online', check)
      window.addEventListener('pageshow', (e) => {
        if (e.persisted) check()
      })
      document.addEventListener('visibilitychange', check)
      setInterval(check, 300000)
      if (registration.active) check()
    })
    .catch(() => {})
}
