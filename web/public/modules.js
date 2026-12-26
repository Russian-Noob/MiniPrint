import { icons, frames, decoration, paintIcon, paintFrame } from './decor.js'
import { sortable } from './sortable.js'
import { decodePhoto, imageError } from './images.js'
import qrcode from './qrcode.js'
import { raster, canvas, mono, JOB_ROWS } from './raster.js'
import { getSetting, saveSetting } from './templates.js'

import { $ } from './dom.js'
const types = { text: 'Текст', date: 'Дата', photo: 'Фото', qr: 'QR-код', icon: 'Значок' }
const encoder = new TextEncoder()
qrcode.stringToBytes = (s) => Array.from(encoder.encode(s))
const defaults = {
  thickness: 2,
  iconSize: 36,
  icon: 'none',
  side: 'left',
  frame: 'none',
  size: 40,
  bold: false,
  align: 'center',
  photoSize: 100,
  qrScale: 6,
}
const empty = () => ({ ...defaults, type: 'text', text: '', days: 0, fixed: '', qr: '', photo: '' })
const pictures = new WeakMap()
const codes = new WeakMap()

function codeFor(row) {
  if (codes.get(row)?.value === row.qr) return codes.get(row).qr
  const qr = qrcode(0, 'M')
  qr.addData(row.qr, 'Byte')
  qr.make()
  codes.set(row, { value: row.qr, qr })
  return qr
}

function checkTemplate(pair) {
  if (!Array.isArray(pair) || pair.length !== 2) throw Error()
  const [name, t] = pair
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 96 ||
    !t ||
    !Number.isInteger(t.size) ||
    t.size < 16 ||
    t.size > 40 ||
    typeof t.bold !== 'boolean' ||
    !Array.isArray(t.rows) ||
    !t.rows.length ||
    t.rows.length > 32
  )
    throw Error()
  if (t.thickness === undefined) t.thickness = 2
  if (!Number.isInteger(t.thickness) || t.thickness < 1 || t.thickness > 8) throw Error()
  if (t.frame === undefined) t.frame = 'none'
  if (typeof t.frame !== 'string' || !Object.hasOwn(frames, t.frame)) throw Error()
  for (const r of t.rows) {
    if (
      !r ||
      typeof r.type !== 'string' ||
      !Object.hasOwn(types, r.type) ||
      !Number.isInteger(r.days) ||
      Math.abs(r.days) > 3650 ||
      !['text', 'fixed', 'photo', 'qr'].every((k) => typeof r[k] === 'string') ||
      r.text.length > 96 ||
      encoder.encode(r.qr).length > 512 ||
      (r.fixed &&
        (!/^\d{4}-\d\d-\d\d$/.test(r.fixed) ||
          new Date(r.fixed).toISOString().slice(0, 10) !== r.fixed))
    )
      throw Error()
    // Legacy templates stored a single font size and weight.
    const oldSize = r.size ?? t.size
    const iconSize = r.type === 'icon' ? oldSize : Math.min(oldSize, 36)
    for (const [key, value] of Object.entries({
      ...defaults,
      size: t.size,
      bold: t.bold,
      iconSize,
    }))
      if (r[key] === undefined) r[key] = value
    if (
      !Number.isInteger(r.iconSize) ||
      r.iconSize < 16 ||
      r.iconSize > 96 ||
      !Number.isInteger(r.thickness) ||
      r.thickness < 1 ||
      r.thickness > 8
    )
      throw Error()
    if (
      typeof r.icon !== 'string' ||
      !Object.hasOwn(icons, r.icon) ||
      (r.type === 'icon' && r.icon === 'none') ||
      !['left', 'right'].includes(r.side) ||
      typeof r.frame !== 'string' ||
      !Object.hasOwn(frames, r.frame)
    )
      throw Error()
    if (
      !Number.isInteger(r.size) ||
      r.size < 16 ||
      r.size > 96 ||
      typeof r.bold !== 'boolean' ||
      !['left', 'center', 'right'].includes(r.align) ||
      !Number.isInteger(r.photoSize) ||
      r.photoSize < 10 ||
      r.photoSize > 100 ||
      !Number.isInteger(r.qrScale) ||
      r.qrScale < 3 ||
      r.qrScale > 13
    )
      throw Error()
    if (r.photo) {
      if (r.photo.length > 24576) throw Error()
      const bytes = atob(r.photo)
      if (!bytes.length || bytes.length % 48) throw Error()
    }
  }
}

const padding = ({ frame, thickness }) =>
  frame === 'none'
    ? 0
    : frame === 'double'
      ? Math.max(14, 7 + 2 * thickness)
      : Math.max(10, 6 + thickness)
const contentWidth = (r, outer) => 384 - 2 * (padding(outer) + padding(r))
function qrMetrics(r, outer) {
  const qr = r.qr.trim() && encoder.encode(r.qr).length <= 512 ? codeFor(r) : null
  const cells = qr ? qr.getModuleCount() + 8 : 29
  const max = Math.floor(contentWidth(r, outer) / cells)
  const scale = Math.min(r.qrScale, max)
  return { qr, max, scale, height: cells * scale }
}

function formatControls(r, index, render, outer) {
  const bar = document.createElement('div')
  bar.className = 'moduleFormat'
  const isText = ['text', 'date', 'icon'].includes(r.type)
  const key =
    r.type === 'icon' ? 'iconSize' : isText ? 'size' : r.type === 'photo' ? 'photoSize' : 'qrScale'
  const title =
    r.type === 'icon'
      ? 'Размер значка'
      : isText
        ? 'Шрифт'
        : r.type === 'photo'
          ? 'Размер фото'
          : 'Размер QR'
  const slider = document.createElement('input'),
    out = document.createElement('output')
  slider.type = 'range'
  slider.className = key
  slider.id = 'moduleScale' + index
  slider.setAttribute('aria-label', title + ' · строка ' + (index + 1))
  out.htmlFor.add(slider.id)
  const label = document.createElement('label')
  label.htmlFor = slider.id
  label.textContent = title
  const line = document.createElement('div')
  line.className = 'row'
  line.append(label, slider, out)
  bar.append(line)
  function update() {
    const metrics = key === 'qrScale' ? qrMetrics(r, outer) : null
    slider.min = String(isText ? 16 : metrics ? 3 : 10)
    slider.max = String(isText ? 96 : metrics ? metrics.max : 100)
    slider.value = r[key]
    out.value = metrics
      ? (metrics.height / 8).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' мм'
      : r[key] + (isText ? '' : '%')
    slider.setAttribute('aria-valuetext', out.value)
  }
  slider.oninput = () => {
    r[key] = +slider.value
    update()
  }
  update()
  if (isText) {
    const tools = document.createElement('div')
    tools.className = 'row'
    const weight = document.createElement('button')
    weight.textContent = 'Ж'
    weight.setAttribute('aria-label', 'Жирный шрифт')
    weight.setAttribute('aria-pressed', r.bold)
    weight.onclick = () => {
      r.bold = !r.bold
      weight.setAttribute('aria-pressed', r.bold)
      render()
    }
    const align = document.createElement('select')
    align.setAttribute('aria-label', 'Выравнивание строки ' + (index + 1))
    for (const [key, name] of [
      ['left', 'По левому краю'],
      ['center', 'По центру'],
      ['right', 'По правому краю'],
    ])
      align.add(new Option(name, key))
    align.value = r.align
    align.oninput = () => (r.align = align.value)
    weight.hidden = r.type === 'icon'
    tools.append(weight, align)
    const fit = document.createElement('p')
    fit.className = 'fitNote'
    fit.hidden = true
    bar.append(tools, fit)
  }
  return { bar, update }
}

export function createModuleEditor({ date, render, msg }) {
  let rows = [empty()]
  const outer = { frame: 'none', thickness: 2 }
  const formats = new WeakMap()
  function outerPicker() {
    $('moduleFrame').replaceChildren(
      decoration(
        outer,
        () => {
          for (const r of rows) formats.get(r)?.update()
          render()
        },
        true,
      ),
    )
  }
  outerPicker()
  const saved = new Map()
  function refresh() {
    $('modSaved').replaceChildren(
      new Option('Шаблоны', ''),
      ...[...saved.keys()].map((k) => new Option(k, k)),
    )
  }
  try {
    for (const entry of JSON.parse(getSetting('modularTemplates') || '[]')) {
      checkTemplate(entry)
      saved.set(entry[0], entry[1])
    }
  } catch {
    msg('Не удалось прочитать модульные шаблоны.')
  }
  refresh()
  function persist() {
    saveSetting('modularTemplates', JSON.stringify([...saved]))
    refresh()
  }
  const list = $('moduleRows')
  const { move, stopDrag } = sortable(list, 'Строка', (from, to) => {
    rows.splice(to, 0, ...rows.splice(from, 1))
    redraw()
    render()
    list.children[to].querySelector('select').focus({ preventScroll: true })
  })
  function redraw() {
    stopDrag()
    $('reorderRows').hidden = rows.length < 2
    $('moduleCount').textContent = rows.length + ' / 32'
    $('addModule').disabled = rows.length === 32
    $('moduleRows').replaceChildren(
      ...rows.map((r, i) => {
        const box = document.createElement('div')
        box.className = 'moduleRow'
        box.dataset.sortRow = ''
        box.innerHTML = `<div class="row"><span class="rowGrip" title="Перетащите строку">${i + 1}</span><select aria-label="Тип строки ${i + 1}"></select>
    <button aria-label="Выше" title="Выше">↑</button><button aria-label="Ниже" title="Ниже">↓</button>
    <button aria-label="Удалить строку ${i + 1}" title="Удалить">×</button></div><div class="value"></div>`
        const type = box.querySelector('select')
        for (const [key, title] of Object.entries(types)) type.add(new Option(title, key))
        type.value = r.type
        type.oninput = () => {
          r.type = type.value
          editor()
        }
        const [up, down, del] = box.querySelectorAll('button')
        up.disabled = i === 0
        down.disabled = i === rows.length - 1
        del.disabled = rows.length === 1
        up.onclick = () => move(i, i - 1)
        down.onclick = () => move(i, i + 1)
        del.onclick = () => {
          rows.splice(i, 1)
          redraw()
          render()
        }
        const value = box.querySelector('.value')
        function editor() {
          value.replaceChildren()
          const field = document.createElement(r.type === 'qr' ? 'textarea' : 'input')
          field.setAttribute('aria-label', types[r.type] + ' · строка ' + (i + 1))
          value.append(field)
          const format = formatControls(r, i, render, outer)
          formats.set(r, format)
          if (r.type === 'icon') {
            field.remove()
            if (r.icon === 'none') r.icon = 'heart'
          } else if (r.type === 'date' && field instanceof HTMLInputElement) {
            const choice = document.createElement('select')
            choice.setAttribute('aria-label', 'Режим даты')
            choice.add(new Option('Автодата', 'auto'))
            choice.add(new Option('Конкретная дата', 'fixed'))
            choice.value = r.fixed !== '' ? 'fixed' : 'auto'
            const caption = document.createElement('label')
            value.prepend(choice)
            value.append(caption)
            const display = () => {
              const fixed = choice.value === 'fixed'
              caption.textContent = fixed ? 'Дата' : 'Дней от сегодня (0 — сегодня)'
              field.type = fixed ? 'date' : 'number'
              field.min = fixed ? '0001-01-01' : '-3650'
              field.max = fixed ? '9999-12-31' : '3650'
              field.value = fixed ? r.fixed || '' : Number.isFinite(r.days) ? String(r.days) : ''
              caption.append(field)
            }
            choice.oninput = () => {
              if (!Number.isInteger(r.days) || Math.abs(r.days) > 3650) r.days = 0
              r.fixed = choice.value === 'fixed' ? date(r.days).split('.').reverse().join('-') : ''
              display()
            }
            field.oninput = () => {
              if (choice.value === 'fixed') r.fixed = field.value || null
              else r.days = field.value === '' ? NaN : +field.value
            }
            display()
          } else if (r.type === 'photo' && field instanceof HTMLInputElement) {
            field.type = 'file'
            field.accept = 'image/*'
            const thumb = document.createElement('img')
            thumb.alt = 'Фото для печати'
            thumb.hidden = !r.photo
            if (r.photo) thumb.src = photoPage(r).toDataURL()
            value.append(thumb)
            field.onchange = async () => {
              const file = field.files[0]
              if (!file) return
              field.disabled = true
              let image
              try {
                image = await decodePhoto(file, false)
                const h = Math.max(1, Math.min(384, Math.ceil((384 * image.height) / image.width)))
                const g = canvas(h),
                  w = Math.min(384, (h * image.width) / image.height)
                g.drawImage(image, (384 - w) / 2, 0, w, h)
                const c = mono(g, true)
                if (!c.hasInk) throw Error('blank')
                r.photo = btoa(String.fromCharCode(...raster(c)))
                // Use the same binary raster for live and restored templates.
                pictures.delete(r)
                thumb.src = c.toDataURL()
                thumb.hidden = false
                render()
              } catch (error) {
                render()
                msg(error.message === 'blank' ? 'Выберите фото с видимым содержимым.' : imageError)
              } finally {
                field.value = ''
                image?.close()
                field.disabled = false
              }
            }
          } else {
            const key = r.type
            field.placeholder = key === 'qr' ? 'Ссылка или текст для QR-кода' : 'Введите текст'
            field.maxLength = key === 'qr' ? 512 : 96
            field.value = r[key]
            field.oninput = () => {
              r[key] = field.value
              format.update()
            }
            if (key === 'qr') {
              const hint = document.createElement('p')
              hint.textContent =
                'Код появится в предпросмотре. До 512 байт, кириллица занимает больше одного байта.'
              value.append(hint)
            }
          }
          value.append(
            format.bar,
            decoration(r, () => {
              format.update()
              render()
            }),
          )
        }
        editor()
        return box
      }),
    )
  }
  $('addModule').onclick = () => {
    if (rows.length >= 32) return
    rows.push(empty())
    redraw()
    render()
    $('moduleRows').lastElementChild.querySelector('select').focus()
  }
  function photoPage(r) {
    if (pictures.has(r)) return pictures.get(r)
    const data = atob(r.photo),
      g = canvas(data.length / 48)
    let ink = false
    for (let i = 0; i < data.length; i++) {
      const byte = data.charCodeAt(i)
      if (byte) ink = true
      for (let bit = 0; bit < 8; bit++)
        if (byte & (1 << bit)) g.fillRect((i % 48) * 8 + bit, Math.floor(i / 48), 1, 1)
    }
    g.canvas.hasInk = ink
    pictures.set(r, g.canvas)
    return g.canvas
  }
  function draw() {
    const border = padding(outer)
    let height = border,
      start = 0,
      error = ''
    const cuts = []
    const layout = rows.map((r, i) => {
      const fail = (text) => {
        error ||= 'Строка ' + (i + 1) + '. ' + text
      }
      const pad = padding(r),
        width = contentWidth(r, outer)
      let h = 40,
        image,
        qr,
        scale,
        text = ''
      if (r.type === 'photo') {
        if (r.photo) image = photoPage(r)
        if (!image?.hasInk) fail('Выберите фото с видимым содержимым.')
        if (image) {
          h = Math.max(1, Math.round((((image.height * r.photoSize) / 100) * width) / 384))
          if (r.photoSize !== 100 || width !== 384) {
            const resized = canvas(h),
              scaled = Math.round((width * r.photoSize) / 100)
            resized.imageSmoothingQuality = 'high'
            resized.drawImage(image, Math.floor((384 - scaled) / 2), 0, scaled, h)
            image = mono(resized, true)
            if (!image.hasInk) fail('Увеличьте размер фото.')
          }
        }
      } else if (r.type === 'qr') {
        if (!r.qr.trim()) fail('Введите ссылку или текст для QR-кода.')
        else if (encoder.encode(r.qr).length > 512) fail('Сократите QR-код до 512 байт.')
        else {
          const metrics = qrMetrics(r, outer)
          qr = metrics.qr
          scale = metrics.scale
          h = metrics.height
        }
      } else if (r.type === 'date') {
        if (r.fixed === null || !Number.isInteger(r.days) || Math.abs(r.days) > 3650)
          fail('Проверьте дату.')
        else text = r.fixed ? r.fixed.split('-').reverse().join('.') : date(r.days)
      } else if (r.type === 'text') text = r.text.trim()
      if (r.type === 'text' || r.type === 'date') h = Math.max(40, r.size)
      const icon = ['icon', 'text', 'date'].includes(r.type) && r.icon !== 'none'
      if (r.type === 'icon') h = r.iconSize + 8
      else if (icon) h = Math.max(h, r.iconSize + 4)
      const rowHeight = h + 2 * pad
      const lastMargin = i === rows.length - 1 ? border : 0
      if (height - start + rowHeight + lastMargin > JOB_ROWS) {
        cuts.push(height)
        start = height
      }
      const y = height + pad
      height += rowHeight
      return (g) => {
        if (pad) paintFrame(g, r, y - pad, rowHeight, border)
        if (image) g.drawImage(image, 0, y)
        if (qr) {
          const n = qr.getModuleCount(),
            left = Math.floor((384 - n * scale) / 2)
          for (let a = 0; a < n; a++)
            for (let b = 0; b < n; b++)
              if (qr.isDark(a, b)) g.fillRect(left + b * scale, y + (4 + a) * scale, scale, scale)
        }
        const fit = /** @type {HTMLElement} */ (
          $('moduleRows').children[i].querySelector('.fitNote')
        )
        if (fit) fit.hidden = true
        const left = 8 + pad + border
        if (!text) {
          if (icon) {
            const size = r.iconSize
            paintIcon(
              g,
              r.icon,
              { left, center: (384 - size) / 2, right: 384 - left - size }[r.align],
              y + (h - size) / 2,
              size,
            )
          }
          return
        }
        for (let n = r.size; n >= 16; n--) {
          g.font = (r.bold ? 'bold ' : '') + n + 'px Arial'
          const m = g.measureText(text)
          const size = r.iconSize,
            gap = icon ? size + 6 : 0,
            total = m.width + gap
          if (total > width - 16 || m.actualBoundingBoxAscent + m.actualBoundingBoxDescent > h - 2)
            continue
          if (n < r.size) {
            fit.textContent = 'Чтобы строка поместилась, размер уменьшен до ' + n + '.'
            fit.hidden = false
          }
          g.textAlign = 'left'
          const x = { left, center: (384 - total) / 2, right: 384 - left - total }[r.align]
          if (icon)
            paintIcon(g, r.icon, r.side === 'left' ? x : x + total - size, y + (h - size) / 2, size)
          g.fillText(
            text,
            x + (r.side === 'left' ? gap : 0),
            y + h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
          )
          return
        }
        fail('Сократите текст, чтобы он поместился в строку.')
      }
    })
    height += border
    const g = canvas(height)
    if (border) paintFrame(g, outer, 0, height)
    for (const paint of layout) paint(g)
    const page = mono(g)
    page.cuts = cuts
    if (!page.hasInk) error ||= 'Добавьте содержимое в строку.'
    return { pages: [page], valid: !error, error }
  }
  $('modSave').onclick = () => {
    const { error } = draw()
    if (error) return msg(error)
    const name = prompt('Название шаблона', $('modSaved').value)?.trim()
    if (!name || (saved.has(name) && !confirm('Заменить шаблон?'))) return
    if (name.length > 96) return msg('Название — до 96 символов.')
    saved.set(name, snapshot())
    persist()
    $('modSaved').value = name
  }
  // Save only the visible type, never hidden content from an earlier choice.
  function snapshot() {
    const snapshot = rows.map((r) => {
      const copy = {
        ...empty(),
        type: r.type,
        size: r.size,
        bold: r.bold,
        align: r.align,
        photoSize: r.photoSize,
        qrScale: r.qrScale,
        frame: r.frame,
        thickness: r.thickness,
        iconSize: r.iconSize,
        icon: r.icon,
        side: r.side,
      }
      if (r.type === 'date') {
        copy.days = r.fixed ? 0 : r.days
        copy.fixed = r.fixed
      } else copy[r.type] = r[r.type]
      return copy
    })
    return {
      frame: outer.frame,
      thickness: outer.thickness,
      size: 40,
      bold: false,
      rows: snapshot,
    }
  }
  $('modSaved').onchange = (e) => {
    const t = saved.get($('modSaved').value)
    if (!t) return
    restore(t)
    render()
  }
  function restore(t) {
    outer.frame = t.frame
    outer.thickness = t.thickness
    outerPicker()
    rows = t.rows.map((r) => ({ ...r }))
    redraw()
  }
  $('modDelete').onclick = () => {
    if ($('modSaved').value && confirm('Удалить шаблон?')) {
      saved.delete($('modSaved').value)
      persist()
    }
  }
  $('modExport').onclick = () => {
    if (!saved.size) return msg('Сначала сохраните модульный шаблон.')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify([...saved])], { type: 'application/json' }),
    )
    a.download = 'MiniPrint-modular.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  $('modImport').onclick = () => $('modJson').click()
  $('modJson').onchange = async (e) => {
    try {
      const file = $('modJson').files[0]
      if (file.size > 10000000) throw Error()
      const data = JSON.parse(await file.text())
      if (!Array.isArray(data) || !data.length) throw Error()
      data.forEach(checkTemplate)
      if (data.some(([k]) => saved.has(k)) && !confirm('Заменить совпадающие шаблоны?')) return
      for (const [k, t] of data) saved.set(k, t)
      persist()
      msg('Модульные шаблоны загружены.')
    } catch {
      msg('Не удалось импортировать модульные шаблоны.')
    } finally {
      $('modJson').value = ''
    }
  }
  redraw()
  return {
    draw,
    draft: () => rows.some((r) => r.type === 'photo') ? null : snapshot(),
    restoreDraft(t) {
      if (!t || t.rows.some((r) => r.type === 'photo' || r.photo)) throw Error()
      checkTemplate(['Черновик', t])
      restore(t)
    },
  }
}
