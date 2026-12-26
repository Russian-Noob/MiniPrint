import { $ } from './dom.js'
export function setupPrintBar(mobile, reducedMotion) {
  let barMotion
  function dockPrintBar(animate = false) {
    // Measure the in-flow placeholder, never the floating controls themselves.
    const slot = $('printSlot'),
      bar = $('printBar')
    const floating = mobile.matches && slot.getBoundingClientRect().bottom > innerHeight
    if (floating === slot.classList.contains('floating')) return
    const before = bar.getBoundingClientRect()
    barMotion?.cancel()
    slot.classList.toggle('floating', floating)
    if (!animate || reducedMotion.matches || !mobile.matches || !before.width) return
    const after = bar.getBoundingClientRect()
    const dy = Math.max(-10, Math.min(16, before.top - after.top))
    barMotion = bar.animate(
      [
        { transform: 'translateY(' + dy + 'px) scaleX(' + before.width / after.width + ')' },
        { transform: 'none' },
      ],
      { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' },
    )
  }
  function layoutPrintBar() {
    barMotion?.cancel()
    if (mobile.matches) $('printBar').prepend($('copyControls'))
    else $('noticeSlot').before($('copyControls'))
    dockPrintBar()
  }

  // Reserve space when the notices follow the floating controls.
  new ResizeObserver(() => {
    const height = $('printNotices').offsetHeight
    requestAnimationFrame(() => {
      document.documentElement.style.setProperty('--notice-height', height + 'px')
    })
  }).observe($('printNotices'))
  layoutPrintBar()
  mobile.addEventListener('change', layoutPrintBar)
  window.addEventListener('scroll', () => dockPrintBar(true), { passive: true })
  window.addEventListener('resize', () => dockPrintBar())
  new ResizeObserver(() => requestAnimationFrame(() => dockPrintBar())).observe(
    document.querySelector('main'),
  )
}
