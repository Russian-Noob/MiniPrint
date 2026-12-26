// The picker and the print raster use identical paths on a 24 × 24 grid.
export const icons = {
  none: ['Без значка', 'M5 19L19 5'],
  heart: ['Сердце', 'M12 21L3.5 12C-2 5 7 0 12 7C17 0 26 5 20.5 12Z'],
  star: ['Звезда', 'M12 2L15 9L22 9L16.5 14L18 22L12 18L6 22L7.5 14L2 9L9 9Z'],
  check: ['Готово', 'M3 12L9 18L21 5'],
  alert: ['Внимание', 'M12 2L23 21H1ZM12 9V13M12 17v.3'],
  snow: [
    'Снежинка',
    'M12 2V22M3 7L21 17M3 17L21 7M9 4L12 7L15 4M9 20L12 17L15 20M4 10L7 9L6 6M18 18L17 15L20 14M4 14L7 15L6 18M18 6L17 9L20 10',
  ],
  leaf: ['Лист', 'M5 18Q0 6 21 3Q20 24 5 18ZM3 21L15 10'],
  apple: [
    'Яблоко',
    'M12 8C1 2 0 16 7 21Q9 22 12 21Q15 22 17 21C24 16 23 2 12 8ZM12 8Q13 3 8 2M14 5L18 2',
  ],
  fish: ['Рыба', 'M3 5L8 10Q16 2 22 12Q16 22 8 14L3 19ZM17 11v.4M14 8Q12 12 14 16'],
  cup: [
    'Чашка',
    'M3 9H17V14Q17 20 10 20Q3 20 3 14ZM17 10H20Q25 13 17 16M2 22H19M7 6L6 2M12 6L11 2',
  ],
  clock: ['Часы', 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M12 6V12L16 14'],
  gift: ['Подарок', 'M2 8H22V13H2ZM4 13V22H20V13M12 8V22M12 8C-1 8 7 -5 12 8C25 8 17 -5 12 8'],
  printer: [
    'MiniPrint',
    'M6 7V2H18V7M6 18H4Q2 18 2 16V10Q2 7 5 7H19Q22 7 22 10V16Q22 18 18 18M6 15H18V22L15 21L12 22L9 21L6 22ZM8 10v.5M16 10v.5M11 11Q12 13 13 11',
  ],
}
export const frames = {
  none: 'Без рамки',
  solid: 'Прямая',
  round: 'Скруглённая',
  double: 'Двойная',
  dash: 'Пунктир',
  dots: 'Точки',
}
export function decoration(r, update, outer = false) {
  const panel = document.createElement('details')
  panel.className = 'decoration'
  panel.open = r.type === 'icon'
  const summary = document.createElement('summary')
  panel.append(summary)
  const hasIcon = ['text', 'date', 'icon'].includes(r.type)
  function slider(key, title, min, max) {
    const line = document.createElement('label')
    line.className = 'decorScale'
    const input = document.createElement('input'),
      out = document.createElement('output')
    input.type = 'range'
    input.min = min
    input.max = max
    input.value = r[key]
    input.className = key
    input.setAttribute('aria-label', title)
    out.value = input.value
    input.oninput = (e) => {
      e.stopPropagation()
      r[key] = +input.value
      out.value = input.value
      update()
    }
    line.append(title, input, out)
    panel.append(line)
    return line
  }
  let iconControl
  function refresh() {
    summary.textContent =
      (outer ? 'Весь модуль · ' : '') +
      (hasIcon ? (r.icon === 'none' ? 'Значок' : icons[r.icon][0]) + ' · ' : '') +
      (r.frame === 'none' && !outer ? 'Рамка' : frames[r.frame])
    for (const b of panel.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(r[b.dataset.key] === b.value))
    side.hidden = r.icon === 'none' || r.type === 'icon'
    if (iconControl) iconControl.hidden = r.icon === 'none'
    thickness.hidden = r.frame === 'none'
  }
  function choices(key, options, visual) {
    const grid = document.createElement('div')
    grid.className = 'choices ' + key
    for (const [id, title] of Object.entries(options)) {
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.key = key
      b.value = id
      b.title = title
      b.setAttribute('aria-label', title)
      b.innerHTML = visual(id, title)
      b.onclick = () => {
        r[key] = id
        refresh()
        update()
      }
      grid.append(b)
    }
    panel.append(grid)
    return grid
  }
  const side = document.createElement('div')
  if (hasIcon) {
    const names = Object.fromEntries(Object.entries(icons).map(([id, [label]]) => [id, label]))
    if (r.type === 'icon') delete names.none
    choices(
      'icon',
      names,
      (id) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id][1]}"/></svg>`,
    )
    if (r.type !== 'icon') {
      iconControl = slider('iconSize', 'Размер значка', 16, 96)
      panel.append(side)
      side.append(choices('side', { left: 'Слева', right: 'Справа' }, (_, title) => title))
    }
  }
  choices('frame', frames, (id, title) => `<span class="${id}">${title}</span>`)
  const thickness = slider('thickness', 'Толщина рамки', 1, 8)
  refresh()
  return panel
}
export function paintIcon(g, id, x, y, size) {
  g.save()
  g.translate(x, y)
  g.scale(size / 24, size / 24)
  g.strokeStyle = 'black'
  g.lineWidth = 2
  g.lineJoin = g.lineCap = 'round'
  g.stroke(new Path2D(icons[id][1]))
  g.restore()
}
export function paintFrame(g, { frame, thickness }, y, height, inset = 0) {
  const width = 384 - 2 * inset
  // Keep both edges of a stroke on integer dots, including odd widths.
  const edge = 2 + thickness / 2
  g.save()
  g.translate(inset, y)
  g.lineWidth = thickness
  g.strokeStyle = 'black'
  if (frame === 'dash') g.setLineDash([5 + 2 * thickness, 3 + thickness])
  if (frame === 'dots') {
    g.lineCap = 'round'
    g.setLineDash([1, 3 + thickness])
  }
  g.beginPath()
  if (frame === 'round') g.roundRect(edge, edge, width - 2 * edge, height - 2 * edge, 13)
  else g.rect(edge, edge, width - 2 * edge, height - 2 * edge)
  if (frame === 'double') {
    const inner = edge + thickness + 3
    g.rect(inner, inner, width - 2 * inner, height - 2 * inner)
  }
  g.stroke()
  g.restore()
}
