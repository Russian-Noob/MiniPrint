import { canvas, mono, JOB_ROWS, DOTS_PER_MM, PRINT_WIDTH } from './raster.js'

const PADDING = 8
const CONTENT_WIDTH = PRINT_WIDTH - 2 * PADDING
const measuring = canvas(1)

function wrap(g, s, maxLines) {
  const lines = []
  for (const para of s.split('\n', maxLines + 1)) {
    if (lines.length === maxLines) return null
    const chars = Array.from(para)
    let start = 0
    while (start < chars.length) {
      let end = start + 1
      let candidate = chars[start]
      while (end < chars.length) {
        candidate += chars[end]
        if (g.measureText(candidate).width > CONTENT_WIDTH) break
        end++
      }
      if (end === chars.length) break
      let space = end
      while (space > start && chars[space] !== ' ') space--
      if (space > start) end = space + 1
      lines.push(chars.slice(start, end).join('').trimEnd())
      start = end
      if (start === chars.length) break
      if (lines.length === maxLines) return null
    }
    if (start < chars.length || !chars.length) lines.push(chars.slice(start).join(''))
  }
  return lines
}
export function fitsLabel(rows, bold) {
  const g = measuring
  g.font = (bold ? 'bold ' : '') + '16px Arial'
  return rows.every(
    (s, i) =>
      s.length <= 96 &&
      (g.measureText(s.trim()).width <= CONTENT_WIDTH ||
        (i === 1 &&
          !rows[2].trim() &&
          Array.from(s).some(
            (_, j, a) =>
              g.measureText(a.slice(0, j).join('').trim()).width <= CONTENT_WIDTH &&
              g.measureText(a.slice(j).join('').trim()).width <= CONTENT_WIDTH,
          ))),
  )
}
export function drawLabel(rows, labelMm, size, bold) {
  const rowHeight = (labelMm * DOTS_PER_MM) / 3
  const g = canvas(rowHeight * 3)
  const font = (n) => (bold ? 'bold ' : '') + n + 'px Arial'
  let n = size
  g.font = font(n)
  if (!rows[2] && g.measureText(rows[1]).width > CONTENT_WIDTH) {
    const chars = Array.from(rows[1])
    const min = measuring
    min.font = font(16)
    let best = Infinity
    for (let i = 1; i < chars.length; i++) {
      const a = chars.slice(0, i).join('').trim(),
        b = chars.slice(i).join('').trim()
      const width = Math.max(g.measureText(a).width, g.measureText(b).width)
      if (min.measureText(a).width > CONTENT_WIDTH || min.measureText(b).width > CONTENT_WIDTH)
        continue
      const score = width + (chars[i] === ' ' || chars[i - 1] === ' ' ? 0 : 120)
      if (score < best) {
        best = score
        rows[1] = a
        rows[2] = b
      }
    }
  }
  for (; n > 16; n--) {
    g.font = font(n)
    if (rows.every((s) => g.measureText(s).width <= CONTENT_WIDTH)) break
  }
  g.font = font(n)
  if (rows.some((s) => g.measureText(s).width > CONTENT_WIDTH)) {
    return {
      pages: [g.canvas],
      valid: false,
      error: 'Текст не помещается при размере 16. Сократите строку.',
    }
  }

  g.textAlign = 'center'
  rows.forEach((s, i) => {
    const m = g.measureText(s)
    g.fillText(
      s,
      PRINT_WIDTH / 2,
      rowHeight * (i + 0.5) + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
      CONTENT_WIDTH,
    )
  })
  return { pages: [mono(g)], valid: rows.some(Boolean), size: n }
}
const maxTextRows = 1000 * DOTS_PER_MM
export function drawText(s, n, bold, family, align) {
  const step = Math.ceil(n * 1.22)
  const font = (bold ? 'bold ' : '') + n + 'px ' + family
  const tmp = measuring
  tmp.font = font
  const lines = wrap(tmp, s, Math.floor(maxTextRows / step))
  if (!lines)
    return {
      valid: false,
      pages: [canvas(120).canvas],
      overflow: true,
      error: 'Текст длиннее 1 м. Уменьшите шрифт или сократите текст. Текст сохранён в поле ввода.',
    }
  const height = Math.min(maxTextRows, lines.length * step + 16)
  const margin = Math.floor((height - lines.length * step) / 2)
  const g = canvas(height)
  g.font = font
  g.textAlign = align
  g.textBaseline = 'middle'
  const x = { center: PRINT_WIDTH / 2, left: PADDING, right: PRINT_WIDTH - PADDING }[g.textAlign]
  lines.forEach((line, i) => g.fillText(line, x, margin + step * (i + 0.5), CONTENT_WIDTH))
  const page = mono(g)
  // Keep every printer job within JOB_ROWS dots and split only between lines.
  page.cuts = []
  for (let start = 0; height - start > JOB_ROWS; ) {
    start = margin + Math.floor((start + JOB_ROWS - margin) / step) * step
    page.cuts.push(start)
  }
  return { pages: [page], valid: !!s.trim() }
}
