import { EditorState } from './editor-state.js'
import { getSetting, saveSetting, setupTemplates } from './templates.js'
import { boundaries, printParts, DOTS_PER_MM } from './raster.js'
import { createPhotoEditor } from './photos.js'
import { drawText, drawLabel, fitsLabel } from './typography.js'
import { setupPrintBar } from './print-bar.js'
import { watchUpdates } from './updates.js'
import { createModuleEditor } from './modules.js'
import { createSession } from './session.js'
import { explain } from './errors.js'
import { $ } from './dom.js'
document
  .querySelectorAll('i')
  .forEach((i) => (i.outerHTML = '<svg><use href="icons.svg#' + i.textContent + '"/></svg>'))
const msg = (t) => ($('message').textContent = t)
const editor = new EditorState()
const { sizes, bold } = editor
const fields = [$('first'), $('second'), $('third')]
function date(n) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toLocaleDateString('ru-RU')
}
$('labelFormat').onclick = () => {
  editor.toggleFormat()
  select('label')
}
function markParts() {
  const marks = []
  let count = 0
  for (const c of $('paper').querySelectorAll('canvas')) {
    const cuts = boundaries(c)
    count += cuts.length + 1
    for (const row of cuts) {
      const line = document.createElement('span')
      line.style.top = c.offsetTop + $('paper').offsetTop + (c.clientHeight * row) / c.height + 'px'
      marks.push(line)
    }
  }
  $('cuts').replaceChildren(...marks)
  $('partsInfo').textContent =
    count > 1
      ? 'Заданий на копию: ' +
        count +
        '. ' +
        (marks.length ? 'Пунктир показывает границы частей. ' : '') +
        'Возможны зазоры.'
      : ''
}
new ResizeObserver(() => requestAnimationFrame(markParts)).observe($('paper'))
function percent(input, output, value = +$(input).value) {
  const label = String(value).replace('.', ',') + '%'
  if ($(output).value === label && $(input).hasAttribute('aria-valuetext')) return
  $(output).value = label
  $(input).setAttribute('aria-valuetext', label)
}
function render() {
  try {
    renderPreview()
  } catch (error) {
    // Never send the previous preview after a failed redraw.
    editor.valid = false
    paper.replaceChildren()
    $('dimensions').hidden = true
    markParts()
    if (!session.busy) msg('Не удалось подготовить макет. ' + explain(error, 'editor'))
  }
}
function renderPreview() {
  if (!session.busy) {
    if (!$('job').hidden) feedback = ''
    msg('')
    $('job').hidden = true
  }
  const result = editors[editor.mode].draw()
  const { pages, error } = result
  editor.valid = result.valid
  if (!session.busy && error) msg(error)
  if (editor.valid && !pages.some((c) => c.hasInk)) {
    editor.valid = false
    if (!session.busy) msg('На ленте нет чёрных точек. Проверьте содержимое.')
  }
  paper.replaceChildren(...pages)
  const rows = pages.reduce((sum, c) => sum + c.height, 0)
  const length = (rows / DOTS_PER_MM).toLocaleString('ru-RU', { maximumFractionDigits: 1 })
  $('dimensions').hidden = !editor.valid
  $('heightDots').textContent = rows
  $('heightMm').textContent = '≈ ' + length + ' мм'
  $('dimensions').setAttribute(
    'aria-label',
    'Ширина 384 точки, высота ' + rows + ' точек, примерно ' + length + ' мм',
  )
  const caption =
    editor.mode === 'label'
      ? $('labelFormat').textContent
      : !editor.valid
        ? 'Нет данных для печати'
        : ''
  $('measure').textContent = caption
  $('measure').hidden = !caption
  markParts()
  if (!session.busy) hint()
}
const tabs = document.querySelector('nav').querySelectorAll('button')
function select(name) {
  editor.mode = name
  for (const tab of tabs) {
    const active = tab.dataset.editor === name
    tab.classList.toggle('active', active)
    tab.setAttribute('aria-pressed', String(active))
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !active
  }
  $('transfer').hidden = name !== 'label'
  $('font').hidden = !Object.hasOwn(sizes, name)
  const format = $('labelFormat')
  format.textContent = '50 × ' + editor.labelMm + ' мм'
  format.title = 'Переключить на 50 × ' + editor.nextLabelMm + ' мм'
  format.setAttribute('aria-label', format.textContent + '. ' + format.title)
  $('size').max = String(name === 'text' ? 96 : editor.labelMaxSize)
  $('size').value = sizes[name] || 40
  $('bold').setAttribute('aria-pressed', String(!!bold[name]))
  render()
}
for (const tab of tabs) tab.onclick = () => select(tab.dataset.editor)
fields.forEach((f) => {
  f.maxLength = 96
  let start = 0
  f.addEventListener('beforeinput', () => {
    start = f.selectionStart
  })
  f.addEventListener('input', (e) => {
    if (!(e instanceof InputEvent) || !e.inputType?.startsWith('insert')) return
    const end = f.selectionEnd,
      tail = f.value.slice(end)
    const head = Array.from(f.value.slice(0, end))
    const initial = head.length
    // Validate the inserted part in memory. Keep the unselected suffix
    // and only update the input once, even when pasting a long string.
    const rows = fields.map((field) => field.value)
    const index = fields.indexOf(f)
    let caret = end
    while (head.length && caret > start && !fitsLabel(rows, bold.label)) {
      caret -= head.pop().length
      rows[index] = head.join('') + tail
    }
    if (caret !== end) {
      f.value = rows[index]
      f.setSelectionRange(caret, caret)
    }
    if (head.length < initial) queueMicrotask(() => msg('Достигнут предел строки при размере 16.'))
  })
})
$('first').oninput = () => (editor.offset = null)
$('size').oninput = (e) => (sizes[editor.mode] = +$('size').value)
$('bold').onclick = () => {
  bold[editor.mode] = !bold[editor.mode]
  select(editor.mode)
}
$('editor').oninput = (e) => {
  if (!(e.target instanceof HTMLInputElement && e.target.type === 'file')) render()
}
function updateDensity() {
  percent('density', 'power')
  // Keep white at 255. Only the printer applies the hardware density to the binary raster.
  const d = +$('density').value / 100
  document.documentElement.style.setProperty(
    '--ink-preview',
    d === 1 ? 'none' : `contrast(${d}) brightness(${1 / d})`,
  )
}
$('density').oninput = updateDensity
$('calendar').onclick = () => {
  $('days').value = String(editor.offset ?? 0)
  $('date').value = date(editor.offset ?? 0)
    .split('.')
    .reverse()
    .join('-')
  $('dates').showModal()
}
$('fixed').onclick = () => {
  if (!$('date').value) return
  editor.offset = null
  $('first').value = $('date').value.split('-').reverse().join('.')
  $('dates').close()
  render()
}
$('today').onclick = () => {
  if (!$('days').checkValidity()) return
  editor.offset = +$('days').value
  $('dates').close()
  render()
}
const paper = $('paper')
$('expand').onclick = () => {
  $('full')
    .querySelector('div')
    .replaceChildren(
      ...Array.from(paper.querySelectorAll('canvas'), (c) => {
        const img = new Image()
        img.src = c.toDataURL()
        return img
      }),
    )
  $('full').showModal()
}
$('minus').onclick = () => ($('copies').textContent = String(editor.changeCopies(-1)))
$('plus').onclick = () => ($('copies').textContent = String(editor.changeCopies(1)))
$('settings').onclick = () => $('prefs').showModal()
for (const id of /** @type {const} */ (['auto', 'retry'])) {
  $(id).checked = getSetting(id) !== 'false'
  $(id).onchange = () => saveSetting(id, $(id).checked)
}
let installer
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installer = e
})
$('install').onclick = () =>
  installer
    ? installer.prompt()
    : alert('В Chrome откройте меню ⋮ и выберите «Добавить на главный экран».')
$('system').onclick = () => {
  render()
  if (editor.valid) window.print()
  else msg('Добавьте содержимое для печати.')
}
$('png').onclick = () => {
  render()
  if (!editor.valid) return msg('Добавьте содержимое для сохранения.')
  const index =
    paper.querySelectorAll('canvas').length === 1
      ? 1
      : Number(prompt('Номер страницы от 1 до ' + paper.querySelectorAll('canvas').length, '1'))
  const c = paper.querySelectorAll('canvas')[index - 1]
  if (!c) return
  const a = document.createElement('a')
  a.download = 'MiniPrint-' + index + '.png'
  a.href = c.toDataURL()
  a.click()
}
const ios =
  /iPhone|iPad/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const standalone =
  matchMedia('(display-mode: standalone)').matches ||
  ('standalone' in navigator && navigator.standalone)
const safari =
  ios &&
  (standalone ||
    (/Safari\//.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent)))
function getBluetooth() {
  return window.isSecureContext && typeof navigator.bluetooth?.requestDevice === 'function'
    ? navigator.bluetooth
    : null
}
let bluetooth
const support = $('support').textContent
let feedback = ''
let batteryLevel = null
const recentErrors = []
function recordError(stage, error) {
  const name = error instanceof Error ? error.name : ''
  const known = ['NotAllowedError', 'SecurityError', 'NetworkError', 'NotFoundError',
    'AbortError', 'TimeoutError', 'InvalidStateError', 'QuotaExceededError', 'TypeError']
  recentErrors.push(stage + ' · ' + (known.includes(name) ? name : 'Ошибка'))
  if (recentErrors.length > 5) recentErrors.shift()
}
const session = createSession(
  {
    error: recordError,
    status,
    controls,
    battery(value) {
      battery(value)
      if (!session.busy && !session.checking) hint()
    },
    pause() {
      $('hint').textContent = 'Принтер запросил паузу. Ждём возобновления…'
      $('jobTitle').textContent = 'Пауза принтера'
    },
    remember: (id) => saveSetting('device', id),
    retryEnabled: () => $('retry').checked,
    message: msg,
    permissionHint: safari
      ? 'В меню страницы Safari разрешите beacio доступ к этому сайту. В Настройках → Конфиденциальность и безопасность → Bluetooth включите beacio. Обновите страницу и нажмите «Подключить».'
      : undefined,
  },
  getBluetooth,
)
function battery(value) {
  batteryLevel = value
  $('lowCharge').hidden = value === null || value > 20
  $('lowCharge').textContent = $('lowCharge').hidden
    ? ''
    : 'Заряд принтера ' + value + '%. Подключите питание.'
  $('charge').textContent = value === null ? '—' : value + '%'
  $('battery').style.setProperty('--charge', (value ?? 0) + '%')
  $('battery').classList.toggle('unknown', value === null)
  $('battery').classList.toggle('low', value !== null && value <= 20)
  $('battery').title =
    'Заряд принтера · ' +
    (value === null ? 'нет данных' : value + '%') +
    (session.connected ? ' · Обновить' : '')
  $('battery').setAttribute('aria-label', $('battery').title)
}
function controls() {
  document.body.classList.toggle('sending', session.busy)
  $('action').textContent = session.connecting
    ? 'Поиск…'
    : session.connected
      ? 'Отключить'
      : bluetooth
        ? 'Подключить'
        : 'Подробнее'
  $('connect').disabled = session.busy || session.connecting || session.checking
  $('battery').disabled =
    !session.connected || session.busy || session.connecting || session.checking
  $('print').disabled =
    session.connecting || session.checking || (session.busy && session.cancelled)
  $('print').querySelector('b').textContent = session.busy
    ? session.cancelled
      ? 'Остановка…'
      : 'Остановить'
    : session.connected
      ? 'Печать'
      : 'Подключить принтер'
  $('line').hidden = !session.busy
  $('applyUpdate').disabled = session.busy || session.connecting || session.checking
}
function hint() {
  const low = batteryLevel !== null && batteryLevel <= 20
  $('hint').textContent =
    feedback ||
    (!bluetooth
      ? 'Доступны сохранение PNG и печать через ОС.'
      : !session.connected
        ? 'Включите принтер и выберите MXW01 в списке Bluetooth.'
        : low
          ? 'Низкий заряд. Подключите принтер к питанию.'
          : editor.valid
            ? 'Готов к печати. Проверьте макет и нажмите «Печать».'
            : editors[editor.mode].hint)
}
function status(title, detail = '', type = '') {
  $('state').textContent = title
  $('state').className = type || (session.connected ? 'online' : '')
  document.body.classList.toggle('online', !!session.connected)
  feedback = detail
  battery(session.connected ? batteryLevel : null)
  controls()
  hint()
}
let printBarReady = false
function refreshBluetooth() {
  if (session.connected || session.connecting || session.busy || session.checking) return
  const available = !!getBluetooth()
  if (available === bluetooth) return
  bluetooth = available
  const guide = !bluetooth && safari && window.isSecureContext
  $('safariGuide').hidden = !guide
  $('safariPwa').hidden = !standalone
  $('help').hidden = guide
  $('help').open = !bluetooth && !guide
  $('support').textContent = bluetooth
    ? support
    : !window.isSecureContext
      ? 'Для подключения MXW01 откройте MiniPrint по HTTPS.'
      : 'Для прямой печати на MXW01 откройте сайт в Chrome на Android, Windows, macOS или ChromeOS. Также доступны PNG и системная печать.'
  $('print').hidden = !bluetooth
  $('density').parentElement.hidden = !bluetooth
  $('copyControls').hidden = !bluetooth
  if (bluetooth && !printBarReady) {
    setupPrintBar(mobile, reducedMotion)
    printBarReady = true
  }
  status(bluetooth ? 'Не подключён' : 'Без Bluetooth')
}
const mobile = matchMedia('screen and (max-width:800px)')
const viewport = window.visualViewport
function fitViewport() {
  const root = document.documentElement
  const height = viewport?.height ?? innerHeight
  const inset = viewport && viewport.scale === 1
    ? Math.max(0, innerHeight - height - viewport.offsetTop)
    : 0
  root.style.setProperty('--keyboard', inset + 'px')
  root.classList.toggle('compact', height < 460)
  const field = document.activeElement
  if (inset && field instanceof HTMLElement && field.matches('textarea,input:not([type=range])')) {
    const rect = field.getBoundingClientRect()
    const bottom = viewport.offsetTop + height - (mobile.matches ? 86 + $('printNotices').offsetHeight : 8)
    if (rect.bottom > bottom) field.scrollIntoView({ block: 'center' })
  }
}
viewport?.addEventListener('resize', fitViewport)
viewport?.addEventListener('scroll', fitViewport)
window.addEventListener('resize', fitViewport)
fitViewport()
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const modules = createModuleEditor({ date, render, msg })
const drawPhotos = createPhotoEditor({
  render,
  reducedMotion,
  notify: (value) => {
    if (editor.mode === 'photo' && !session.busy) msg(value)
  },
})
const editors = {
  label: {
    hint: 'Заполните этикетку.',
    draw() {
      if (editor.offset !== null) $('first').value = date(editor.offset)
      const result = drawLabel(
        fields.map((f) => f.value.trim()),
        editor.labelMm,
        sizes.label,
        bold.label,
      )
      $('points').textContent = result.size ?? sizes.label
      return result
    },
  },
  text: {
    hint: 'Введите текст.',
    draw() {
      const note = $('note')
      const result = drawText(
        note.value,
        sizes.text,
        bold.text,
        $('family').value,
        $('align').value,
      )
      $('points').textContent = String(sizes.text)
      note.setAttribute('aria-invalid', String(!!result.overflow))
      const mm = result.valid ? result.pages[0].height / DOTS_PER_MM : 0
      $('count').textContent = result.overflow
        ? 'Больше 1 м'
        : mm.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' / 1 000 мм'
      return result
    },
  },
  photo: {
    hint: 'Выберите фотографию.',
    draw() {
      percent('contrast', 'contrastValue')
      percent('light', 'lightValue', (+$('light').value + 100) / 2)
      return drawPhotos()
    },
  },
  modular: { hint: 'Заполните строки.', draw: modules.draw },
}
updateDensity()
setupTemplates({
  snapshot: () => editor.snapshot(fields.map((f) => f.value)),
  restore(template) {
    fields.forEach((f, i) => (f.value = template.rows[i]))
    editor.restore(template)
    select('label')
  },
  isValid: () => editor.valid,
  msg,
})
const draftKey = 'MiniPrint.draft.v1'
function saveDraft() {
  try {
    const mode = editor.mode
    const modular = mode === 'modular' ? modules.draft() : null
    if (mode === 'photo' || (mode === 'modular' && !modular)) {
      sessionStorage.removeItem(draftKey)
      return
    }
    const draft = {
      mode, modular,
      label: editor.snapshot(fields.map((f) => f.value)),
      text: {
        note: $('note').value,
        family: $('family').value,
        align: $('align').value,
        size: sizes.text,
        bold: bold.text,
      },
    }
    sessionStorage.setItem(draftKey, JSON.stringify(draft))
  } catch (error) {
    recordError('Сохранение черновика', error)
  }
}
function restoreDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null')
    if (!draft) return 'label'
    const { mode, label, text } = draft
    if (!['label', 'text', 'modular'].includes(mode) ||
        ![15, 30].includes(label.height) || !Array.isArray(label.rows) ||
        label.rows.length !== 3 || !label.rows.every((s) => typeof s === 'string' && s.length <= 96) ||
        !Number.isInteger(label.size) || label.size < 16 || label.size > label.height * 8 / 3 ||
        typeof label.bold !== 'boolean' ||
        (label.days !== null && (!Number.isInteger(label.days) || Math.abs(label.days) > 3650)) ||
        typeof text.note !== 'string' || typeof text.bold !== 'boolean' ||
        !Number.isInteger(text.size) || text.size < 16 || text.size > 96 ||
        !['Arial', 'Georgia', 'monospace'].includes(text.family) ||
        !['left', 'center', 'right'].includes(text.align)) return 'label'
    if (mode === 'modular') modules.restoreDraft(draft.modular)
    editor.restore(label)
    fields.forEach((f, i) => (f.value = label.rows[i]))
    $('note').value = text.note
    $('family').value = text.family
    $('align').value = text.align
    sizes.text = text.size
    bold.text = text.bold
    return mode
  } catch (error) {
    recordError('Чтение черновика', error)
    return 'label'
  }
}
select(restoreDraft())
refreshBluetooth()
function resume() {
  session.resume()
  refreshBluetooth()
}
function suspend() {
  session.suspend()
  saveDraft()
}
window.addEventListener('pageshow', resume)
window.addEventListener('pagehide', suspend)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspend()
  else resume()
})
function diagnosticReport() {
  const ua = navigator.userAgent
  const os = ios ? (/iPhone/.test(ua) ? 'iOS' : 'iPadOS')
    : ua.match(/Android|Windows|Mac OS X|CrOS|Linux/)?.[0] || 'Другая ОС'
  const browser = ua.match(/(Edg(?:iOS|A)?|CriOS|FxiOS|Chrome|Firefox|Version)\/(\d+)/)
  const name = browser ? (browser[1] === 'Version' ? 'Safari' : browser[1]) + ' ' + browser[2] : 'Другой'
  const { stage, methods } = session.diagnostics
  const api = navigator.bluetooth
  return [
    'MiniPrint ' + document.documentElement.dataset.version,
    os + ' · ' + name,
    'Secure context ' + isSecureContext + ' · Web Bluetooth ' + !!api,
    'requestDevice=' + (typeof api?.requestDevice === 'function') +
      ', getDevices=' + (typeof api?.getDevices === 'function'),
    ['connect', 'disconnect', 'getPrimaryService', 'getCharacteristic',
      'startNotifications', 'writeValueWithoutResponse']
      .map(key => key + '=' + (methods[key] ?? '?')).join(', '),
    'Этап · ' + stage,
    'MXW01 · ' + (session.connected ? 'подключён' : 'отключён') +
      (session.busy ? ' · печать' : '') + ' · заряд ' + (batteryLevel ?? '—'),
    'Ошибки · ' + (recentErrors.join(' / ') || 'нет'),
  ].join('\n')
}
$('report').onclick = async () => {
  const report = diagnosticReport()
  const field = $('reportText')
  field.hidden = true
  try {
    await navigator.clipboard.writeText(report)
    $('reportStatus').textContent = 'Отчёт скопирован.'
  } catch {
    field.value = report
    field.hidden = false
    field.select()
    $('reportStatus').textContent = 'Скопируйте выделенный текст вручную.'
  }
}
$('battery').onclick = session.check
$('connect').onclick = () => {
  refreshBluetooth()
  if (!bluetooth) {
    if (!$('safariGuide').hidden) $('safariGuide').focus()
    else alert($('support').textContent)
    return
  }
  if (session.connected) session.disconnect()
  else void session.connect()
}
if ($('auto').checked) void session.restore(getSetting('device'))
function job(state, title, detail) {
  const initial = $('job').hidden
  $('job').hidden = false
  $('job').className = state
  $('jobTitle').textContent = title
  $('jobDetail').textContent = detail
  $('progress').hidden = state !== 'printing'
  feedback = title + ' · ' + detail
  hint()
  controls()
  if (initial && !mobile.matches) $('print').scrollIntoView({ block: 'nearest' })
}
$('print').onclick = async () => {
  if (session.busy) {
    if (session.cancelled) return
    job('printing', 'Остановка…', 'Ожидаем ответ принтера')
    await session.cancel()
    return
  }
  render()
  if (!editor.valid) return msg($('message').textContent || 'Добавьте содержимое для печати.')
  if (!session.connected) return session.connect()
  const total = editor.copies
  try {
    const parts = printParts(paper.querySelectorAll('canvas'))
    if (
      parts.length > 1 &&
      !confirm(
        'Заданий на копию — ' + parts.length + '. Между частями возможны разрывы. Продолжить?',
      )
    )
      return
    $('progress').value = 0
    $('line').style.setProperty('--percent', '0%')
    let detail = ''
    const { done, error } = await session.send(parts, total, +$('density').value, {
      start(copy, index) {
        detail =
          'Копия ' +
          copy +
          ' из ' +
          total +
          (parts.length > 1 ? ' · часть ' + index + ' из ' + parts.length : '')
        job('printing', 'Идёт печать', detail + ' · Проверка MXW01')
      },
      progress(percent, waiting) {
        $('progress').value = percent
        $('line').style.setProperty('--percent', percent + '%')
        $('jobTitle').textContent = waiting ? 'Ожидаем завершения' : 'Идёт передача'
        $('jobDetail').textContent =
          detail + (waiting ? ' · Ждём подтверждения MXW01' : ' · Передано ' + percent + '%')
        $('hint').textContent = $('jobDetail').textContent
      },
    })
    if (error)
      job(
        'failed',
        session.cancelled ? 'Печать остановлена' : 'Ошибка печати',
        error + ' · полных копий ' + done + ' из ' + total + '. Проверьте ленту.',
      )
    else job('complete', 'Печать завершена', 'MXW01 подтвердил ' + done + ' из ' + total)
  } catch (error) {
    job('failed', 'Ошибка печати', explain(error))
  }
}
watchUpdates(
  () => session.connected,
  () => !session.busy && !session.connecting && !session.checking,
)
