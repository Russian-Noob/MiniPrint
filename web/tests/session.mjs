import assert from 'node:assert/strict'
import { createSession } from '../public/session.js'
import { Printer } from '../public/printer.js'
import { explain } from '../public/errors.js'

const device = { id: 'mock', gatt: { disconnect() {} } }
const bluetooth = { requestDevice: async () => device }
const noop = () => {}
let status, remembered, battery
const session = createSession(
  {
    status: (title) => (status = title),
    controls: noop,
    pause: noop,
    message: noop,
    battery: (value) => (battery = value),
    remember: (id) => (remembered = id),
    retryEnabled: () => false,
  },
  () => bluetooth,
)
const part = new Uint8Array(48)
const report = { start: noop, progress: noop }
let lost, active
Printer.prototype.open = async function (d, onLost) {
  this.device = d
  active = this
  lost = onLost
}
await session.connect()
assert.equal(remembered, device.id)
const old = active
let calls = 0
Printer.prototype.send = async () => {
  calls++
  lost()
}
let result = await session.send([part], 3, 100, report)
assert.equal(session.connected, false)
assert.equal(result.done, 0)
assert.equal(calls, 1)
assert.ok(result.error)
await session.connect()
active.onBattery(75)
old.onBattery(10)
assert.equal(battery, 75)
let finish
Printer.prototype.send = () => new Promise((resolve) => (finish = resolve))
Printer.prototype.stop = async () => finish()
const pending = session.send([part], 2, 100, report)
await session.cancel()
result = await pending
assert.equal(result.done, 0)
assert.ok(result.error)
assert.equal(session.busy, false)
const backgroundJob = session.send([part], 2, 100, report)
session.suspend()
session.resume()
result = await backgroundJob
assert.equal(result.done, 0)
assert.ok(result.error)
assert.equal(session.busy, false)
session.disconnect()
assert.equal(remembered, undefined)
Printer.prototype.open = async (d, onLost) => onLost()
await session.connect()
assert.equal(session.connected, false)
assert.equal(status, 'Не подключён')
assert.match(explain(new DOMException('Denied', 'NotAllowedError')), /Bluetooth/)
assert.match(explain(new Error('GATT error')), /Bluetooth/)
console.log('PASS disconnect, late signals, cancellation, connection race and errors')
