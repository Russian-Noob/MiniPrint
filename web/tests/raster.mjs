import assert from 'node:assert/strict'
import {
  monochrome,
  PRINT_WIDTH,
  ROW_BYTES,
  JOB_ROWS,
  printParts,
  boundaries,
} from '../public/raster.js'

function pixels(levels) {
  return Uint8ClampedArray.from(levels.flatMap((gray) => [gray, gray, gray, 255]))
}
function check(levels, width, options, expected) {
  const image = pixels(levels)
  assert.equal(monochrome(image, width, ...options), expected.includes(0))
  assert.deepEqual(image, pixels(expected))
}
check([0, 127, 128, 255], 4, [], [0, 0, 255, 255])
check([0, 127, 128, 255], 4, [false, 0, 1, true], [255, 255, 0, 0])
check([128, 128, 128, 128], 2, [true], [255, 0, 0, 255])
check([255, 255], 1, [true], [255, 255])
check([128, 255], 1, [true, -10, 1], [0, 255])
assert.deepEqual(boundaries({ height: JOB_ROWS }), [])
assert.deepEqual(boundaries({ height: JOB_ROWS * 2 + 1 }), [JOB_ROWS, JOB_ROWS * 2])
// A custom text cut and a photo must keep their order and bit packing.
const page = (height, cuts) => {
  const data = new Uint8ClampedArray(PRINT_WIDTH * height * 4).fill(255)
  data[0] = 0
  data[data.length - 4] = 0
  return { height, cuts, getContext: () => ({ getImageData: () => ({ data }) }) }
}
const parts = printParts([page(1080, [1000]), page(1)])
assert.deepEqual(
  parts.map((p) => p.length / ROW_BYTES),
  [1000, 80, 1],
)
assert.equal(parts[0][0], 1)
assert.equal(parts[1].at(-1), 128)
assert.equal(parts[2][0], 1)
console.log('PASS monochrome threshold, dithering, cuts and packed print jobs')
