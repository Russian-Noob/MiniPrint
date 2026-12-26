import { PRINT_WIDTH } from './raster.js'

export const imageError =
  'Не удалось открыть фото. Выберите JPEG, PNG или HEIC/HEIF, если браузер поддерживает этот формат.'

// Keep four print widths for crops and a longer edge for tall receipts.
export async function decodePhoto(file, crop = true) {
  let bitmap
  let image
  let url
  try {
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      url = URL.createObjectURL(file)
      image = new Image()
      image.style.imageOrientation = 'from-image'
      await new Promise((resolve, reject) => {
        image.onload = resolve
        image.onerror = reject
        image.src = url
      })
    }
    const source = bitmap || image
    const width = bitmap ? bitmap.width : image.naturalWidth
    const height = bitmap ? bitmap.height : image.naturalHeight
    if (!width || !height) throw Error(imageError)
    const short = PRINT_WIDTH * (crop ? 4 : 1)
    const long = PRINT_WIDTH * (crop ? 8 : 1)
    const scale = Math.min(1, short / Math.min(width, height), long / Math.max(width, height))
    if (bitmap && scale === 1) {
      const result = bitmap
      bitmap = undefined
      return result
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, 0, 0, canvas.width, canvas.height)
    return Object.assign(canvas, {
      close() {
        canvas.width = canvas.height = 0
      },
    })
  } finally {
    bitmap?.close()
    if (image) image.removeAttribute('src')
    if (url) URL.revokeObjectURL(url)
  }
}
