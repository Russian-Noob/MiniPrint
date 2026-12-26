import { ROW_BYTES, JOB_ROWS } from './raster.js'
// Preserve the public import used by existing clients.
export { raster } from './raster.js'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function command(op, data) {
  let crc = 0
  for (const x of data) {
    crc ^= x
    for (let i = 0; i < 8; i++) crc = ((crc << 1) ^ (crc & 128 ? 7 : 0)) & 255
  }
  return Uint8Array.of(
    34,
    33,
    op,
    0,
    data.length,
    0,
    ...data,
    op === 169 ? 0 : crc,
    op === 169 || op === 173 ? 0 : 255,
  )
}
export class Printer {
  /** @type {Record<string, boolean>} */
  methods = {}
  /** @type {(level:number|null)=>void} */
  onBattery
  /** @type {()=>void} */
  onPause
  /** @param {BluetoothRemoteGATTCharacteristic} characteristic
   * @param {Uint8Array<ArrayBuffer>} bytes */
  async write(characteristic, bytes) {
    let timer
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(Error('Bluetooth не завершил запись. Проверьте соединение и ленту.'))
        this.device?.gatt.disconnect()
      }, 7000)
    })
    try {
      await Promise.race([characteristic.writeValueWithoutResponse(bytes), timeout])
    } finally {
      clearTimeout(timer)
    }
  }
  async waitReady() {
    if (this.pause && !this.error) this.onPause?.()
    while (this.pause && !this.error) {
      if (Date.now() - this.pause > 15000) throw Error('Принтер не возобновил передачу')
      await sleep(50)
    }
    if (this.error) throw this.error
  }
  /** @param {BluetoothDevice} device @param {()=>void} lost */
  async open(device, lost) {
    this.device = device
    device.ongattserverdisconnected = () => {
      this.fail('Связь потеряна')
      lost()
    }
    const server = await device.gatt.connect()
    this.methods.getPrimaryService = typeof server.getPrimaryService === 'function'
    const service = await server.getPrimaryService(0xae30)
    this.methods.getCharacteristic = typeof service.getCharacteristic === 'function'
    this.cmd = await service.getCharacteristic(0xae01)
    this.data = await service.getCharacteristic(0xae03)
    const rx = await service.getCharacteristic(0xae02)
    this.methods.startNotifications = typeof rx.startNotifications === 'function'
    this.methods.writeValueWithoutResponse =
      typeof this.cmd.writeValueWithoutResponse === 'function' &&
      typeof this.data.writeValueWithoutResponse === 'function'
    rx.oncharacteristicvaluechanged = (e) => {
      const v = rx.value
      this.receive(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))
    }
    await rx.startNotifications()
    await this.check()
  }
  fail(reason) {
    this.error = new Error(reason)
    this.pending?.reject(this.error)
  }
  receive(b) {
    const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
    if (['aa01', '2221a800010020e0ff', '2221ae0101001070ff', '2221ae0001000000'].includes(hex))
      this.pause ||= Date.now()
    if (['aa00', '2221a80001003090ff', '2221ae0101000000ff', '2221ae0001001000'].includes(hex))
      this.pause = 0
    const end = 6 + b[4] + 256 * b[5],
      extra = b.length - end
    if (b.length < 6 || b[0] !== 34 || b[1] !== 33 || extra < 0 || extra > 2) return
    if (extra === 1 && ![0, 255].includes(b[end])) return
    if (
      extra === 2 &&
      (b[end] || b[end + 1]) &&
      (b[end + 1] !== 255 || b[end] !== command(0, b.slice(6, end))[end])
    )
      return
    const op = b[2]
    if (op === 179) return this.fail('Принтер запросил авторизацию')
    if (op === 161) {
      if (end < 13) return this.fail('Неполный ответ MXW01')
      this.onBattery?.(b[9] <= 100 ? b[9] : null)
      if (b[12] && end < 14) return this.fail('Ошибка MXW01')
      if (b[12])
        return this.fail(
          { 1: 'Нет бумаги', 9: 'Нет бумаги', 4: 'Перегрев', 8: 'Низкий заряд' }[b[13]] ||
            'Ошибка MXW01',
        )
      if (b[10] >= 50) return this.fail('Перегрев')
      if (this.pending?.op === 161 && b[6]) return this.fail('Принтер занят')
    }
    if (op === 169 && (end < 7 || b[6] !== 0)) return this.fail('Задание отклонено')
    if (op === this.pending?.op) this.pending.resolve()
  }
  async ask(op, data, reply = op) {
    let timer
    const response = new Promise((resolve, reject) => {
      this.pending = { op: reply, resolve, reject }
      timer = setTimeout(
        () => this.fail('Нет подтверждения от MXW01'),
        reply === 170 ? 30000 : 8000,
      )
    })
    try {
      await Promise.all([response, this.write(this.cmd, command(op, data))])
      if (this.error) throw this.error
    } finally {
      clearTimeout(timer)
      this.pending = null
    }
  }
  async check() {
    this.error = null
    this.pause = 0
    await this.ask(161, [0])
  }
  async send(bytes, density, onSent) {
    const h = bytes.length / ROW_BYTES
    if (!Number.isInteger(h) || h < 1 || h > JOB_ROWS) throw Error('Неверная высота растра')
    await this.check()
    await this.write(this.cmd, command(162, [density]))
    await sleep(50)
    if (this.error) throw this.error
    await this.ask(169, [h & 255, h >> 8, ROW_BYTES, 0])
    // Web Bluetooth doesn't expose MTU. Keep 20-byte writes, pace five rows
    // at a time and check printer flow control before each individual write.
    for (let start = 0; start < bytes.length; start += 240) {
      const end = Math.min(start + 240, bytes.length)
      for (let i = start; i < end; i += 20) {
        await this.waitReady()
        await this.write(this.data, bytes.subarray(i, Math.min(i + 20, end)))
      }
      onSent?.(end)
      await sleep(30)
    }
    await this.waitReady()
    await this.ask(173, [0], 170)
    await sleep(350)
  }
  async stop() {
    this.fail('Остановлено')
    if (this.device?.gatt.connected) await this.write(this.cmd, command(172, [0]))
  }
}
