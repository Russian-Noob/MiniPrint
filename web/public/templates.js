import { DOTS_PER_MM } from './raster.js'
import { $ } from './dom.js'
function storageWarning(
  message = 'Нет доступа к хранилищу. Изменения действуют до перезагрузки. Экспортируйте шаблоны.',
) {
  $('storageWarning').hidden = false
  $('storageWarning').textContent = message
}
export function getSetting(k) {
  try {
    return localStorage[k]
  } catch {
    storageWarning()
  }
}
export function saveSetting(k, v) {
  try {
    if (v === undefined) delete localStorage[k]
    else localStorage[k] = v
  } catch {
    storageWarning()
  }
}
// Existing JSON files use six fields, with label height added as an optional seventh.
const FIXED_DATE = -2147483648
function checkTemplate(name, entry) {
  if (typeof name !== 'string' || !name.trim() || name.length > 96 || !Array.isArray(entry))
    throw Error()
  if (entry.length !== 6 && entry.length !== 7) throw Error()
  const [first, second, third, size, bold, days, height = 15] = entry
  if (![15, 30].includes(height)) throw Error()
  if (![first, second, third].every((line) => typeof line === 'string' && line.length <= 96))
    throw Error()
  if (
    !Number.isInteger(size) ||
    size < 16 ||
    size > (height * DOTS_PER_MM) / 3 ||
    typeof bold !== 'boolean'
  )
    throw Error()
  if (!Number.isInteger(days) || (Math.abs(days) > 3650 && days !== FIXED_DATE)) throw Error()
}
export function setupTemplates({ snapshot, restore, isValid, msg }) {
  const templates = new Map()
  try {
    const items = JSON.parse(getSetting('templates') || '[]')
    if (!Array.isArray(items)) throw Error()
    for (const pair of items) {
      try {
        if (!Array.isArray(pair) || pair.length !== 2) throw Error()
        checkTemplate(...pair)
        templates.set(pair[0], pair[1])
      } catch {
        storageWarning('Повреждённые шаблоны пропущены.')
      }
    }
  } catch {
    storageWarning('Не удалось прочитать шаблоны. Доступны стандартные настройки.')
  }
  function refresh(write = true) {
    if (write) saveSetting('templates', JSON.stringify([...templates]))
    $('templates').replaceChildren(
      new Option('Мои шаблоны', ''),
      ...[...templates.keys()].map((k) => new Option(k, k)),
    )
  }
  $('save').onclick = () => {
    const name = prompt('Название шаблона', $('templates').value)?.trim()
    if (!name || (templates.has(name) && !confirm('Заменить шаблон?'))) return
    const { rows, size, bold, days, height } = snapshot()
    const entry = [...rows, size, bold, days ?? FIXED_DATE, height]
    try {
      checkTemplate(name, entry)
    } catch {
      return msg('Проверьте шаблон. Название и строки — до 96 символов.')
    }
    if (!isValid()) return msg('Добавьте текст, который помещается на этикетке.')
    templates.set(name, entry)
    refresh()
    $('templates').value = name
  }
  $('templates').onchange = (e) => {
    const a = templates.get($('templates').value)
    if (!a) return
    const [first, second, third, size, bold, days, height = 15] = a
    restore({
      rows: [first, second, third],
      size,
      bold,
      days: days === FIXED_DATE ? null : days,
      height,
    })
  }
  $('del').onclick = () => {
    if ($('templates').value && confirm('Удалить шаблон?')) {
      templates.delete($('templates').value)
      refresh()
    }
  }
  $('export').onclick = () => {
    if (!templates.size) return msg('Сначала сохраните шаблон.')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify([...templates])], { type: 'application/json' }),
    )
    a.download = 'MiniPrint.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  $('load').onclick = () => $('json').click()
  $('json').onchange = async (e) => {
    try {
      const file = $('json').files[0]
      if (file.size > 1000000) throw Error()
      const data = JSON.parse(await file.text())
      if (!Array.isArray(data) || !data.length) throw Error()
      for (const pair of data) {
        if (!Array.isArray(pair) || pair.length !== 2) throw Error()
        checkTemplate(...pair)
      }
      if (data.some(([k]) => templates.has(k)) && !confirm('Заменить совпадающие шаблоны?')) return
      data.forEach(([k, a]) => templates.set(k, a))
      refresh()
      msg('Шаблоны загружены')
    } catch {
      msg('Не удалось импортировать шаблоны.')
    } finally {
      $('json').value = ''
    }
  }
  refresh(false)
}
