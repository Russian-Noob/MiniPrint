require('./common.cjs')('preview-recovery', async ({ p, log, sim, print }) => {
  await sim()
  await p.click('#labelFormat')
  log((await print())[0]?.[0] === 240, 'Initial 30 mm label')

  await p.evaluate(() => {
    const prototype = CanvasRenderingContext2D.prototype
    window.originalRead = prototype.getImageData
    prototype.getImageData = () => {
      throw new DOMException('Canvas unavailable', 'InvalidStateError')
    }
  })
  await p.click('#labelFormat')
  const failed = await print()
  log(
    failed.length === 0 &&
      (await p.locator('#paper canvas').count()) === 0 &&
      (await p.innerText('#message')).includes('Не удалось подготовить макет'),
    'Failed redraw clears the preview and blocks printing',
  )

  await p.evaluate(() => {
    CanvasRenderingContext2D.prototype.getImageData = window.originalRead
  })
  await p.fill('#second', 'Новый макет')
  const recovered = await print()
  log(
    recovered.length === 1 && recovered[0][0] === 120 && recovered[0][2],
    'Only the recovered 15 mm label prints',
  )
})
