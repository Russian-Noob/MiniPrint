const assert = require('node:assert/strict')
const { webkit, devices } = require('playwright')
const { join } = require('node:path')
const fixture = (name) => join(__dirname, '../../build/qa', name)
const url = process.argv[2] || 'http://127.0.0.1:8788/'

async function editors(page, profile) {
  const mode = (name) => page.tap('nav [data-editor="' + name + '"]')
  const layout = async () => {
    for (const viewport of [devices[profile].viewport, devices[profile + ' landscape'].viewport,
      { width: 320, height: 640 }, { width: 512, height: 768 }, devices[profile].viewport]) {
      await page.setViewportSize(viewport)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        profile + ' overflow ' + viewport.width)
    }
  }
  const download = async (id, name) => {
    const pending = page.waitForEvent('download')
    await page.tap(id)
    const file = await pending
    assert.equal(file.suggestedFilename(), name)
    assert.equal(await file.failure(), null)
  }
  await page.waitForSelector('#safariGuide')
  assert.equal(await page.isVisible('#print'), false)
  await page.fill('#second', 'Черновик')
  await layout()
  await page.tap('#save')
  await download('#export', 'MiniPrint.json')
  await mode('text')
  await page.fill('#note', 'private-layout')
  await layout()
  await download('#png', 'MiniPrint-1.png')
  await page.reload()
  await page.waitForSelector('#textPanel')
  assert.equal(await page.inputValue('#note'), 'private-layout')
  assert.equal(await page.inputValue('#second'), 'Черновик')
  await mode('photo')
  const load = async (name) => {
    await page.setInputFiles('#photo', fixture(name))
    await page.waitForFunction(() => !document.querySelector('#photo').disabled)
  }
  await load('exif.jpg')
  const height = () => page.locator('#paper canvas').evaluate(c => c.height)
  assert.equal(await height(), 576)
  await page.evaluate(() => { window.createImageBitmap = undefined })
  await load('exif.jpg')
  assert.equal(await height(), 576)
  await page.evaluate(() => { window.createImageBitmap = async () => { throw Error('decode') } })
  await load('exif.jpg')
  assert.equal(await height(), 576)
  await load('bad.png')
  assert.equal(await height(), 576)
  assert.match(await page.innerText('#photoStatus'), /HEIC/)
  await load('large.png')
  assert.match(await page.innerText('#cropSize'), /2048 × 1536/)
  await load('sample.png')
  await layout()
  const crop = page.locator('#cropSource')
  await crop.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const box = await crop.boundingBox()
  await page.mouse.move(box.x + box.width * .1, box.y + box.height * .1)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * .7, box.y + box.height * .5, { steps: 5 })
  await page.mouse.up()
  assert.ok(Math.abs(await height() - 171) < 4)
  await mode('modular')
  await page.fill('.moduleRow input:not([type=range])', 'Модуль')
  await layout()
  await page.tap('#modSave')
  await download('#modExport', 'MiniPrint-modular.json')
  await page.reload()
  await page.waitForSelector('#modular')
  assert.equal(await page.inputValue('.moduleRow input:not([type=range])'), 'Модуль')
  await page.locator('.moduleRow select').first().selectOption('photo')
  const input = page.locator('.moduleRow input[type=file]')
  await input.setInputFiles(fixture('sample.jpg'))
  await page.waitForSelector('.moduleRow img:visible')
  await input.setInputFiles(fixture('bad.png'))
  await page.waitForFunction(() => document.querySelector('#message').textContent.includes('HEIC'))
  assert.ok(await page.isVisible('.moduleRow img'))
}

async function bluetooth(page) {
  await page.evaluate(async () => {
    window.jobs = 0
    const rx = { async startNotifications() {} }
    const notify = bytes => {
      rx.value = new DataView(Uint8Array.from(bytes).buffer)
      rx.oncharacteristicvaluechanged()
    }
    const cmd = {
      async writeValueWithoutResponse(bytes) {
        if (bytes[2] === 161) notify([34,33,161,0,7,0,0,0,0,80,30,0,0])
        if (bytes[2] === 169) {
          window.jobs++
          notify([34,33,169,0,1,0,0])
        }
      },
    }
    const data = { async writeValueWithoutResponse() {} }
    const service = {
      async getCharacteristic(id) {
        return { 0xae01: cmd, 0xae02: rx, 0xae03: data }[id]
      },
    }
    window.device = { id: 'private-id', gatt: {
      connected: false,
      async connect() { this.connected = true; return this },
      async getPrimaryService() { return service },
      disconnect() { this.connected = false },
    } }
    Object.defineProperty(navigator, 'bluetooth', { value: {
      requestDevice: async () => {
        if (!window.allowed) throw new DOMException('private-error', 'NotAllowedError')
        return window.device
      },
    } })
    document.querySelector('#retry').checked = false
    window.dispatchEvent(new Event('pageshow'))
  })
  await page.tap('#connect')
  assert.match(await page.innerText('#hint'), /beacio/)
  await page.evaluate(() => { window.allowed = true })
  await page.tap('#connect')
  await page.waitForFunction(() => document.querySelector('#state').textContent === 'Подключён')
  await page.tap('#plus')
  if (await page.evaluate(() => innerWidth <= 800)) {
    await page.evaluate(() => {
      scrollTo(0, 0)
      Object.defineProperty(visualViewport, 'height', { configurable: true, value: innerHeight - 320 })
      visualViewport.dispatchEvent(new Event('resize'))
    })
    await page.waitForFunction(() => Math.abs(document.querySelector('#printBar').getBoundingClientRect().bottom
      - visualViewport.height) < 1)
    await page.evaluate(() => {
      delete visualViewport.height
      visualViewport.dispatchEvent(new Event('resize'))
    })
  }
  await page.tap('#print')
  await page.waitForFunction(() => window.jobs === 1)
  await page.tap('#print')
  await page.waitForSelector('#job.failed')
  await page.tap('#print')
  await page.waitForFunction(() => window.jobs === 2)
  await page.evaluate(() => {
    window.device.gatt.connected = false
    window.dispatchEvent(new Event('pageshow'))
  })
  await page.waitForSelector('#job.failed')
  assert.equal(await page.innerText('#state'), 'Связь потеряна')
  assert.equal(await page.evaluate(() => window.jobs), 2)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async text => { window.report = text },
    } })
  })
  await page.tap('#settings')
  await page.tap('#report')
  const report = await page.evaluate(() => window.report)
  assert.match(report, /MiniPrint .*\n.*Safari/)
  assert.match(report, /NotAllowedError/)
  assert.match(report, /writeValueWithoutResponse=true/)
  assert.doesNotMatch(report, /private-|Черновик|Модуль|sample.jpg/)
}

async function unavailableStorage(browser) {
  const page = await browser.newPage(devices['iPhone 15'])
  await page.addInitScript(() => {
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, key, {
        get() { throw new DOMException('Denied', 'SecurityError') },
      })
    }
  })
  await page.goto(url)
  await page.waitForSelector('#paper canvas')
  await page.fill('#second', 'Без хранилища')
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.tap('nav [data-editor=text]')
  await page.fill('#note', 'Текст')
  assert.ok(await page.isVisible('#storageWarning'))
  await page.close()
}

;(async () => {
  const browser = await webkit.launch()
  try {
    for (const profile of ['iPhone 15', 'iPad Pro 11']) {
      const page = await browser.newPage({ ...devices[profile], acceptDownloads: true })
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      page.on('dialog', d => d.accept('Test'))
      page.setDefaultTimeout(6000)
      await page.goto(url)
      await editors(page, profile)
      await page.tap('nav [data-editor=label]')
      await bluetooth(page)
      assert.deepEqual(errors, [])
      await page.close()
      console.log('PASS WebKit ' + profile)
    }
    await unavailableStorage(browser)
  } finally {
    await browser.close()
  }
})()
