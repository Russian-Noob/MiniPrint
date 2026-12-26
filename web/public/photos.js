import { sortable } from './sortable.js'
import { decodePhoto, imageError } from './images.js'
import { canvas, mono, PRINT_WIDTH } from './raster.js'
import { $ } from './dom.js'
export function createPhotoEditor({ render, notify, reducedMotion }) {
  const source = $('cropSource')
  const gallery = $('gallery')
  let dragged = false
  gallery.addEventListener('pointerdown', () => (dragged = false), true)
  gallery.addEventListener('click', (event) => {
    if (dragged && event.detail) event.stopPropagation()
  }, true)
  function photoSize({ photo, angle }) {
    return angle % 2 ? [photo.height, photo.width] : [photo.width, photo.height]
  }
  function drawRegion(g, r, item, turn = 0, mirror = false) {
    const { photo, angle } = item
    const [w, h] = photoSize(item)
    const scale =
      turn % 2
        ? Math.min(g.canvas.height / (w * r.w), g.canvas.width / (h * r.h))
        : Math.min(g.canvas.width / (w * r.w), g.canvas.height / (h * r.h))
    g.save()
    g.translate(g.canvas.width / 2, g.canvas.height / 2)
    g.scale(mirror ? -scale : scale, scale)
    g.rotate((turn * Math.PI) / 2)
    g.beginPath()
    g.rect((-w * r.w) / 2, (-h * r.h) / 2, w * r.w, h * r.h)
    g.clip()
    g.translate(w * (0.5 - r.x - r.w / 2), h * (0.5 - r.y - r.h / 2))
    g.rotate((angle * Math.PI) / 2)
    g.drawImage(photo, -photo.width / 2, -photo.height / 2)
    g.restore()
  }
  // The proof is at most 210 CSS pixels high. Encode only its thumbnail,
  // never a full 8192-row PNG on every crop movement.
  function proofUrl(page) {
    const maxHeight = 420
    if (page.height <= maxHeight) return page.toDataURL()
    const thumb = document.createElement('canvas')
    thumb.height = maxHeight
    thumb.width = Math.max(1, Math.round((page.width * maxHeight) / page.height))
    thumb.getContext('2d').drawImage(page, 0, 0, thumb.width, thumb.height)
    return thumb.toDataURL()
  }
  // Reuse region identity when crops move between photos. Removed regions
  // disappear from the queue and newly added ones follow in album order.
  function orderedRegions() {
    const entries = album.flatMap((item, i) => item.regions.map((r, j) => ({ item, r, i, j })))
    if (!customOrder) return entries
    const pending = new Map(entries.map((entry) => [entry.r, entry]))
    const result = []
    for (const region of customOrder) {
      if (!pending.has(region)) continue
      result.push(pending.get(region))
      pending.delete(region)
    }
    result.push(...pending.values())
    customOrder = result.map((entry) => entry.r)
    return result
  }

  function pictures() {
    if (!album.length || loadingPhotos) {
      return { pages: [canvas(120).canvas], valid: false, error: $('photoStatus').textContent }
    }
    const entries = orderedRegions()
    let error = ''
    const pages = entries.map(({ item, r, i, j }) => {
      const [w, h] = photoSize(item)
      const local = r.effects || neutral
      const key = [
        r.x,
        r.y,
        r.w,
        r.h,
        item.angle,
        item.light,
        item.contrast,
        item.mirror,
        item.negative,
        local.angle,
        local.light,
        local.contrast,
        local.mirror,
        local.negative,
      ].join(',')
      if (!r.page || r.key !== key) {
        const ratio = (h * r.h) / (w * r.w)
        const g = canvas(
          Math.min(8192, Math.ceil(PRINT_WIDTH * (local.angle % 2 ? 1 / ratio : ratio))),
        )
        drawRegion(g, r, item, local.angle, item.mirror !== local.mirror)
        r.page = mono(
          g,
          true,
          item.light + local.light,
          (item.contrast * local.contrast) / 10000,
          item.negative !== local.negative,
        )
        r.key = key
        r.preview = proofUrl(r.page)
      }
      if (!error && !r.page.hasInk) {
        error = 'Фото ' + (i + 1) + ', участок ' + (j + 1) + ' пуст. Измените рамку или яркость.'
      }
      return r.page
    })
    showQueue(entries)
    return { pages, valid: !error, error: error || $('photoStatus').textContent }
  }
  const whole = () => ({ x: 0, y: 0, w: 1, h: 1 })
  const clamp = (v, max = 1) => Math.max(0, Math.min(max, v))
  let album = [],
    current,
    loadingPhotos = false,
    drag = null
  const neutral = { angle: 0, light: 0, contrast: 100, mirror: false, negative: false }
  let customOrder = null,
    partMode = false
  const queue = $('queue')
  const queueSort = sortable(queue, 'Участок', (from, to) => {
    const order = queueOrder.slice()
    order.splice(to, 0, ...order.splice(from, 1))
    customOrder = order
    render()
    queue.children[to].querySelector('button').focus({ preventScroll: true })
  })
  let queueOrder = []
  function showQueue(entries) {
    queueOrder = entries.map((entry) => entry.r)
    const active = current.regions[current.active]
    $('queueBox').hidden = entries.length < 2
    $('groupPhotos').hidden = !customOrder
    $('reorderTip').textContent = customOrder
      ? 'Перестановка фото вернёт группировку по снимкам.'
      : 'Перетащите миниатюру, чтобы изменить порядок печати.'
    entries.forEach(({ item, r, i, j }, index) => {
      let card = /** @type {HTMLDivElement} */ (queue.children[index])
      if (!card) {
        card = document.createElement('div')
        card.className = 'queueEntry'
        card.dataset.sortRow = ''
        card.innerHTML = '<span class="rowGrip"></span><button><img alt=""><span></span></button>'
        queue.append(card)
      }
      card.classList.toggle('selected', r === active)
      card.firstChild.textContent = index + 1
      const button = card.querySelector('button'),
        img = button.querySelector('img')
      button.lastChild.textContent = 'Фото ' + (i + 1) + ' · участок ' + (j + 1)
      button.setAttribute('aria-pressed', String(r === active))
      if (img.getAttribute('src') !== r.preview) img.src = r.preview
      button.onclick = () => {
        item.active = j
        partMode = true
        choosePhoto(item)
        source.scrollIntoView({ block: 'center' })
      }
      button.onkeydown = (e) => {
        if (!e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
        e.preventDefault()
        queueSort.move(index, clamp(index + (e.key === 'ArrowDown' ? 1 : -1), entries.length - 1))
      }
    })
    while (queue.children.length > entries.length) queue.lastChild.remove()
    if ($('proofImage').getAttribute('src') !== active.preview) $('proofImage').src = active.preview
    $('proofTitle').value =
      'Фото ' +
      (album.indexOf(current) + 1) +
      ' · участок ' +
      (current.active + 1) +
      ' · № ' +
      (entries.findIndex((e) => e.r === active) + 1)
  }
  $('groupPhotos').onclick = () => {
    customOrder = null
    render()
  }
  function target() {
    if (!partMode) return current
    return (current.regions[current.active].effects ??= { ...neutral })
  }
  function syncTools() {
    const t = target()
    $('light').value = t.light
    $('contrast').value = t.contrast
    $('mirror').setAttribute('aria-pressed', String(t.mirror))
    $('negative').setAttribute('aria-pressed', String(t.negative))
    $('editPhoto').setAttribute('aria-pressed', String(!partMode))
    $('editPart').setAttribute('aria-pressed', String(partMode))
  }
  $('editPhoto').onclick = () => {
    partMode = false
    syncTools()
    render()
  }
  $('editPart').onclick = () => {
    partMode = true
    syncTools()
    render()
  }
  $('contrast').oninput = (e) => (target().contrast = +$('contrast').value)
  for (const key of /** @type {const} */ (['mirror', 'negative']))
    $(key).onclick = () => {
      const t = target()
      t[key] = !t[key]
      syncTools()
      render()
    }
  $('resetEdits').onclick = () => {
    const t = target()
    if (!partMode) while (current.angle) rotatePhoto()
    Object.assign(t, neutral)
    choosePhoto(current)
  }
  function sourceImage(item) {
    const [w, h] = photoSize(item)
    const scale = Math.min(1, 1400 / Math.max(w, h))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(w * scale))
    c.height = Math.max(1, Math.round(h * scale))
    drawRegion(c.getContext('2d'), whole(), item)
    return c.toDataURL('image/webp', 0.94)
  }
  function enableReordering(button, item, from) {
    let gesture = null
    const positions = () =>
      Array.from(gallery.querySelectorAll('button'), (b) => b.getBoundingClientRect())
    const motion = { duration: 230, easing: 'cubic-bezier(.2,.8,.25,1)' }
    function move(to, before = positions()) {
      if (!button.isConnected) return
      if (to !== from) {
        before.splice(to, 0, ...before.splice(from, 1))
        customOrder = null
        album.splice(from, 1)
        album.splice(to, 0, item)
        choosePhoto(item)
        gallery.querySelectorAll('button')[to].focus({ preventScroll: true })
      }
      if (reducedMotion.matches) return
      const after = positions()
      Array.from(gallery.querySelectorAll('button')).forEach((b, i) => {
        const x = before[i].left - after[i].left,
          y = before[i].top - after[i].top
        if (Math.abs(x) + Math.abs(y) > 0.5)
          b.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], motion)
      })
    }
    button.onkeydown = (e) => {
      if (!e.altKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.preventDefault()
      move(Math.max(0, Math.min(album.length - 1, from + (e.key === 'ArrowRight' ? 1 : -1))))
    }
    button.setAttribute('aria-keyshortcuts', 'Alt+ArrowLeft Alt+ArrowRight')
    button.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0 || album.length < 2) return
      for (const b of gallery.querySelectorAll('button'))
        for (const animation of b.getAnimations()) animation.cancel()
      gesture = { id: e.pointerId, x: e.clientX, to: from, boxes: positions() }
      window.addEventListener('keydown', escape)
      window.addEventListener('blur', cancel)
      button.setPointerCapture(e.pointerId)
    }
    button.onpointermove = (e) => {
      if (!gesture || gesture.id !== e.pointerId) return
      const dx = e.clientX - gesture.x
      if (!gesture.moved && Math.abs(dx) < 6) return
      gesture.moved = true
      const boxes = gesture.boxes
      const shift = Math.max(
        boxes[0].left - boxes[from].left,
        Math.min(dx, boxes.at(-1).left - boxes[from].left),
      )
      gallery.classList.add('sorting')
      button.classList.add('moving')
      button.style.transform = 'translateX(' + shift + 'px) translateY(-6px)'
      const left = boxes[from].left + shift
      gesture.to = boxes.reduce(
        (best, b, i) => (Math.abs(b.left - left) < Math.abs(boxes[best].left - left) ? i : best),
        0,
      )
      // The target follows the original slots, independent of the animated positions.
      const to = gesture.to
      Array.from(gallery.querySelectorAll('button')).forEach((b, i) => {
        if (i === from) return
        const target = i >= to && i < from ? i + 1 : i <= to && i > from ? i - 1 : i
        b.style.transform =
          target === i ? '' : `translateX(${boxes[target].left - boxes[i].left}px)`
      })
    }
    function escape(e) {
      if (e.key === 'Escape') cancel()
    }
    function cancel() {
      if (gesture) finish({ pointerId: gesture.id, type: 'cancel' })
    }
    function finish(e) {
      if (!gesture || gesture.id !== e.pointerId) return
      const { to, moved } = gesture
      gesture = null
      window.removeEventListener('keydown', escape)
      window.removeEventListener('blur', cancel)
      if (button.hasPointerCapture(e.pointerId)) button.releasePointerCapture(e.pointerId)
      if (!moved) return
      dragged = true
      const before = positions()
      gallery.classList.remove('sorting')
      button.classList.remove('moving')
      for (const b of gallery.querySelectorAll('button')) b.style.transform = ''
      move(e.type === 'pointerup' ? to : from, before)
    }
    button.onpointerup = button.onpointercancel = button.onlostpointercapture = finish
  }
  function choosePhoto(item) {
    $('reorderTip').hidden = album.length < 2
    current = item
    drag = null
    $('effects').hidden = !item
    $('cropTools').hidden = !item
    if (!item) {
      queue.replaceChildren()
      customOrder = null
      $('gallery').replaceChildren()
      $('original').removeAttribute('src')
      render()
      return
    }
    $('gallery').replaceChildren(
      ...album.map((entry, i) => {
        const button = document.createElement('button'),
          img = new Image(),
          number = document.createElement('b')
        img.src = entry.thumb
        img.alt = entry.name
        number.textContent = String(i + 1)
        img.draggable = false
        button.append(img, number)
        enableReordering(button, entry, i)
        button.setAttribute('aria-pressed', String(entry === item))
        button.onclick = () => {
          partMode = false
          choosePhoto(entry)
        }
        return button
      }),
    )
    $('appendPhoto').disabled = album.length >= 5
    $('original').src = item.thumb
    const [w, h] = photoSize(item)
    source.style.width = 'min(calc(100% - 32px), max(88px, ' + (52 * w) / h + 'dvh))'
    $('light').value = item.light
    selectRegion(item.active)
  }
  function photoMessage(value) {
    $('photoStatus').hidden = !value
    $('photoStatus').textContent = value
    if (!loadingPhotos) notify(value)
  }
  async function loadPhotos(input, append) {
    const files = Array.from(input.files)
    input.value = ''
    if (!files.length || loadingPhotos) return
    if (files.length + (append ? album.length : 0) > 5) {
      photoMessage('До 5 фотографий за раз. Выберите меньше файлов.')
      return
    }
    loadingPhotos = true
    $('effects').hidden = true
    $('photo').disabled = true
    $('cropTools').hidden = true
    render()
    const added = []
    try {
      for (const file of files) {
        photoMessage('Открываю фото ' + (added.length + 1) + ' из ' + files.length + '…')
        const item = {
          photo: await decodePhoto(file),
          name: file.name,
          ...neutral,
          active: 0,
          regions: [whole()],
        }
        added.push(item)
        Object.assign(item, { thumb: sourceImage(item) })
      }
      if (!append) {
        for (const item of album) item.photo.close()
        album = []
        customOrder = null
        queue.replaceChildren()
      }
      album.push(...added)
      current = added[0]
      partMode = false
      photoMessage('')
    } catch {
      for (const item of added) item.photo.close()
      photoMessage(imageError)
    } finally {
      loadingPhotos = false
      $('photo').disabled = false
      choosePhoto(current)
    }
  }
  $('photo').onchange = (e) => loadPhotos(e.target, false)
  $('appendPhoto').onclick = () => $('morePhotos').click()
  $('morePhotos').onchange = (e) => loadPhotos(e.target, true)
  $('deletePhoto').onclick = () => {
    const index = album.indexOf(current)
    current.photo.close()
    album.splice(index, 1)
    photoMessage('')
    choosePhoto(album[Math.min(index, album.length - 1)])
  }
  $('light').oninput = () => {
    if (current) target().light = +$('light').value
  }
  function positionFrame() {
    const { x, y, w, h } = current.regions[current.active]
    Object.assign($('frame').style, {
      left: x * 100 + '%',
      top: y * 100 + '%',
      width: w * 100 + '%',
      height: h * 100 + '%',
    })
    const [pw, ph] = photoSize(current)
    $('cropSize').value = Math.round(w * pw) + ' × ' + Math.round(h * ph) + ' px'
    const l = x * 100 + '%',
      t = y * 100 + '%',
      right = (x + w) * 100 + '%',
      bottom = (y + h) * 100 + '%'
    source.style.setProperty(
      '--mask',
      `polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,
  ${l} ${t},${right} ${t},${right} ${bottom},${l} ${bottom},${l} ${t})`,
    )
  }
  function selectRegion(i) {
    current.active = i
    syncTools()
    $('regions').replaceChildren(
      ...current.regions.map((r, j) => {
        const button = document.createElement('button')
        button.textContent = j + 1
        button.setAttribute('aria-pressed', String(j === i))
        button.onclick = () => selectRegion(j)
        return button
      }),
    )
    $('removeRegion').disabled = current.regions.length === 1
    $('addRegion').disabled = current.regions.length >= 12
    positionFrame()
    render()
  }
  function rotatePhoto() {
    current.angle = (current.angle + 1) % 4
    for (const r of current.regions) {
      const { x, y, w, h } = r
      Object.assign(r, { x: 1 - y - h, y: x, w: h, h: w })
    }
    current.thumb = sourceImage(current)
  }
  $('rotate').onclick = () => {
    if (partMode) {
      const t = target()
      t.angle = (t.angle + 1) % 4
    } else rotatePhoto()
    choosePhoto(current)
  }
  $('fit').onclick = () => {
    Object.assign(current.regions[current.active], whole())
    selectRegion(current.active)
  }
  $('addRegion').onclick = () => {
    current.regions.push({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
    selectRegion(current.regions.length - 1)
  }
  $('removeRegion').onclick = () => {
    current.regions.splice(current.active, 1)
    selectRegion(Math.min(current.active, current.regions.length - 1))
  }
  function pointer(e) {
    const b = source.getBoundingClientRect()
    return [clamp((e.clientX - b.left) / b.width), clamp((e.clientY - b.top) / b.height)]
  }
  source.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    const r = current.regions[current.active]
    const edge = e.target instanceof HTMLElement ? e.target.dataset.edge : undefined
    const move = e.target === $('frame') && (r.w < 1 || r.h < 1)
    const [x, y] = pointer(e)
    drag = { id: e.pointerId, x, y, r: { x: r.x, y: r.y, w: r.w, h: r.h }, move, edge }
    source.setPointerCapture(e.pointerId)
  }
  source.onlostpointercapture = () => (drag = null)
  function updateRegion(r) {
    Object.assign(current.regions[current.active], r)
    positionFrame()
    render()
  }
  source.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    const [x, y] = pointer(e),
      { r, move, edge } = drag
    if (move)
      return updateRegion({
        ...r,
        page: null,
        x: clamp(r.x + x - drag.x, 1 - r.w),
        y: clamp(r.y + y - drag.y, 1 - r.h),
      })
    const ax = edge ? r.x + (edge.includes('w') ? r.w : 0) : drag.x
    const ay = edge ? r.y + (edge.includes('n') ? r.h : 0) : drag.y
    const w = Math.abs(x - ax),
      h = Math.abs(y - ay)
    if (w < 0.025 || h < 0.025) return
    updateRegion({ x: Math.min(ax, x), y: Math.min(ay, y), w, h })
  }
  source.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    let { x, y, w, h } = current.regions[current.active]
    const dx = e.key === 'ArrowLeft' ? -0.01 : e.key === 'ArrowRight' ? 0.01 : 0
    const dy = e.key === 'ArrowUp' ? -0.01 : e.key === 'ArrowDown' ? 0.01 : 0
    if (e.shiftKey) {
      w = Math.max(0.025, clamp(w + dx, 1 - x))
      h = Math.max(0.025, clamp(h + dy, 1 - y))
    } else {
      x = clamp(x + dx, 1 - w)
      y = clamp(y + dy, 1 - h)
    }
    updateRegion({ x, y, w, h })
  }
  return pictures
}
