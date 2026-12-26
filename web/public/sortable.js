export function sortable(list, title, onMove) {
  let drag = null
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const motion = { duration: 230, easing: 'cubic-bezier(.2,.8,.25,1)' }
  function positions() {
    return Array.from(list.children, (box) => box.getBoundingClientRect().top)
  }
  function settle(before) {
    if (reduced.matches) return
    const after = positions()
    Array.from(list.children).forEach((box, i) => {
      const dy = before[i] - after[i]
      if (Math.abs(dy) > 0.5)
        box.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], motion)
    })
  }
  function move(from, to, before = positions()) {
    if (from !== to) {
      before.splice(to, 0, ...before.splice(from, 1))
      onMove(from, to)
    }
    settle(before)
  }
  // Hit-test the original slots so moving a neighbour cannot change the drop target.
  function destination(y) {
    const local = y - list.getBoundingClientRect().top
    const i = drag.ends.findIndex((end) => local < end)
    return i < 0 ? list.children.length - 1 : i
  }
  function track() {
    const d = drag
    const top = document.querySelector('header').getBoundingClientRect().bottom
    const bottom = document.getElementById('printSlot').classList.contains('floating')
      ? document.getElementById('printBar').getBoundingClientRect().top
      : innerHeight
    const speed = d.y < top + 40 ? d.y - top - 40 : Math.max(0, d.y - bottom + 40)
    if (speed) window.scrollBy(0, Math.max(-18, Math.min(18, speed / 3)))
    const to = destination(d.y)
    const offset = d.y - d.start + window.scrollY - d.scroll
    d.box.style.transform = 'translateY(' + offset + 'px)'
    d.badge.style.top = Math.max(top, Math.min(bottom - 40, d.y - 18)) + 'px'
    if (to !== d.to) {
      d.to = to
      d.badge.textContent = title + ' ' + (d.from + 1) + ' → ' + (to + 1)
      Array.from(list.children).forEach((box, i) => {
        if (i === d.from) return
        const down = i >= to && i < d.from,
          up = i <= to && i > d.from
        box.style.transform = down || up ? 'translateY(' + (down ? d.space : -d.space) + 'px)' : ''
      })
    }
    d.frame = requestAnimationFrame(track)
  }
  function stopDrag(restore = true) {
    if (!drag) return
    const d = drag
    const before = restore && d.badge ? positions() : null
    drag = null
    cancelAnimationFrame(d.frame)
    d.badge?.remove()
    list.classList.remove('reordering')
    d.box.classList.remove('dragging')
    for (const box of list.children) box.style.transform = ''
    if (before) settle(before)
    if (list.hasPointerCapture(d.id)) list.releasePointerCapture(d.id)
  }
  list.onpointerdown = (e) => {
    const handle = e.target.closest('.rowGrip')
    if (!handle || list.children.length < 2 || !e.isPrimary || e.button !== 0 || drag) return
    const box = handle.parentElement.closest('[data-sort-row]')
    for (const child of list.children)
      for (const animation of child.getAnimations()) animation.cancel()
    const gap = parseFloat(getComputedStyle(list).rowGap)
    const origin = list.getBoundingClientRect().top
    const ends = Array.from(
      list.children,
      (b) => b.getBoundingClientRect().bottom - origin + gap / 2,
    )
    drag = {
      ends,
      space: box.getBoundingClientRect().height + gap,
      scroll: window.scrollY,
      id: e.pointerId,
      from: Array.from(list.children).indexOf(box),
      start: e.clientY,
      box,
    }
    list.setPointerCapture(e.pointerId)
  }
  list.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    drag.y = e.clientY
    if (drag.badge || Math.abs(drag.start - drag.y) < 5) return
    list.classList.add('reordering')
    drag.box.classList.add('dragging')
    drag.badge = document.createElement('div')
    drag.badge.className = 'dragBadge'
    drag.badge.style.left = list.getBoundingClientRect().right - 142 + 'px'
    document.body.append(drag.badge)
    track()
  }
  list.onpointerup = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    const from = drag.from,
      to = drag.badge ? destination(e.clientY) : from
    const before = positions()
    stopDrag(false)
    move(from, to, before)
  }
  list.onpointercancel = list.onlostpointercapture = (e) => {
    if (drag?.id === e.pointerId) stopDrag()
  }
  window.addEventListener('blur', () => stopDrag())
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') stopDrag()
  })
  return { move, stopDrag }
}
