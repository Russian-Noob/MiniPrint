export const PRINT_WIDTH = 384
export const ROW_BYTES = PRINT_WIDTH / 8
export const JOB_ROWS = 1024
export const DOTS_PER_MM = 8

export function canvas(h) {
  const c = document.createElement('canvas')
  c.width = PRINT_WIDTH
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })
  g.fillStyle = 'white'
  g.fillRect(0, 0, PRINT_WIDTH, h)
  g.fillStyle = 'black'
  return g
}

// Load luminance before diffusing errors into this row. Float32 rounding
// must match the printer preview even at the 127/128 threshold.
function readRow(rgba, offset, row, brightness, contrast, negative) {
  for (let x = 0; x < row.length; x++, offset += 4) {
    const gray = 0.299 * rgba[offset] + 0.587 * rgba[offset + 1] + 0.114 * rgba[offset + 2]
    const adjusted = (gray - 127.5) * contrast + 127.5 + brightness
    row[x] = negative ? 255 - adjusted : adjusted
  }
}

export function monochrome(
  rgba,
  width,
  dither = false,
  brightness = 0,
  contrast = 1,
  negative = false,
) {
  let row = new Float32Array(width)
  let next = dither ? new Float32Array(width) : row
  let ink = false
  const stride = width * 4
  readRow(rgba, 0, row, brightness, contrast, negative)
  for (let offset = 0; offset < rgba.length; offset += stride) {
    const below = offset + stride < rgba.length
    if (dither && below) readRow(rgba, offset + stride, next, brightness, contrast, negative)
    for (let x = 0; x < width; x++) {
      const pixel = row[x] < 128 ? 0 : 255
      if (!pixel) ink = true
      const i = offset + x * 4
      rgba[i] = rgba[i + 1] = rgba[i + 2] = pixel
      if (!dither) continue
      // Floyd–Steinberg: distribute error only to unprocessed neighbours.
      const error = (Math.min(255, Math.max(0, row[x])) - pixel) / 16
      if (x + 1 < width) row[x + 1] += 7 * error
      if (below) {
        if (x + 1 < width) next[x + 1] += error
        if (x > 0) next[x - 1] += 3 * error
        next[x] += 5 * error
      }
    }
    if (dither) {
      const previous = row
      row = next
      next = previous
    } else if (below) readRow(rgba, offset + stride, row, brightness, contrast, negative)
  }
  return ink
}

export function mono(context, ...options) {
  const { canvas } = context
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  canvas.hasInk = monochrome(image.data, canvas.width, ...options)
  context.putImageData(image, 0, 0)
  return canvas
}

export function raster(canvas) {
  const rgba = canvas.getContext('2d').getImageData(0, 0, PRINT_WIDTH, canvas.height).data
  const bytes = new Uint8Array(ROW_BYTES * canvas.height)
  for (let i = 0; i < rgba.length / 4; i++) if (rgba[i * 4] < 128) bytes[i >> 3] |= 1 << i % 8
  return bytes
}

// The cut guides and Bluetooth jobs must use exactly the same row boundaries.
export function boundaries(page) {
  if (page.cuts) return page.cuts
  const cuts = []
  for (let row = JOB_ROWS; row < page.height; row += JOB_ROWS) cuts.push(row)
  return cuts
}

export function printParts(pages) {
  const parts = []
  for (const page of pages) {
    const bytes = raster(page)
    let start = 0
    for (const end of [...boundaries(page), page.height]) {
      parts.push(bytes.subarray(ROW_BYTES * start, ROW_BYTES * end))
      start = end
    }
  }
  return parts
}
