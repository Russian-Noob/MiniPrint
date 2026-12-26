import { Printer } from './printer.js'
import { explain } from './errors.js'

/**
 * @typedef {{
 * status:(title:string,detail?:string,style?:string)=>void,
 * battery:(level:number|null)=>void, controls:()=>void, pause:()=>void,
 * remember:(id?:string)=>void, retryEnabled:()=>boolean, message:(text:string)=>void
 * permissionHint?:string, error?:(stage:string,error:unknown)=>void
 * }} SessionEvents
 */

/** No DOM ownership. A reconnect restores the link only, never a pending job.
 * @param {SessionEvents} events
 * @param {()=>Bluetooth|null} getBluetooth
 */
export function createSession(events, getBluetooth) {
  /** @type {Printer|null} */
  let link = null
  /** @type {Printer|null} */
  let opening = null
  let retryTimer = 0
  let checking = false
  let printing = false
  let cancelled = false
  let suspended = false
  let stage = 'Ожидание'
  let methods = {}

  function retry(device, attempt) {
    clearTimeout(retryTimer)
    if (attempt > 3 || !events.retryEnabled()) return
    retryTimer = window.setTimeout(
      () => {
        if (link || !events.retryEnabled()) return
        if (suspended) return retry(device, attempt)
        if (printing || checking) return retry(device, attempt)
        void connect(device, attempt)
      },
      1000 * 2 ** (attempt - 1),
    )
  }

  /** @param {BluetoothDevice} [device] */
  async function connect(device, attempt = 0) {
    const bluetooth = getBluetooth()
    if (opening || printing || checking || link || !bluetooth) return
    clearTimeout(retryTimer)
    const candidate = new Printer()
    methods = candidate.methods
    opening = candidate
    stage = device ? 'GATT' : 'Выбор устройства'
    events.status(
      attempt ? 'Повтор ' + attempt + ' из 3' : 'Поиск…',
      device ? 'Восстанавливаем соединение с MXW01…' : 'Выберите MXW01 в окне Bluetooth.',
      'waiting',
    )
    candidate.onBattery = (value) => {
      if (link === candidate || opening === candidate) events.battery(value)
    }
    candidate.onPause = () => {
      if (printing && !cancelled && link === candidate) events.pause()
    }
    let disconnected = false
    try {
      device ??= await bluetooth.requestDevice({
        filters: [{ namePrefix: 'MXW01' }],
        optionalServices: [0xae30],
      })
      events.status('Подключение…', 'Проверяем состояние принтера…', 'waiting')
      stage = 'GATT'
      methods.connect = typeof device.gatt?.connect === 'function'
      methods.disconnect = typeof device.gatt?.disconnect === 'function'
      await candidate.open(device, () => {
        if (disconnected) return
        disconnected = true
        if (link !== candidate) return
        link = null
        stage = 'Обрыв связи'
        events.error?.(stage, new DOMException('Disconnected', 'NetworkError'))
        events.status(
          'Связь потеряна',
          events.retryEnabled()
            ? 'Попробуем подключиться снова.'
            : 'Включите принтер и нажмите «Подключить».',
          'problem',
        )
        retry(device, 1)
      })
      if (disconnected) throw Error('Связь потеряна')
      link = candidate
      stage = 'Подключён'
      events.remember(device.id)
      events.status('Подключён')
      events.message('')
    } catch (error) {
      events.error?.(stage, error)
      stage = 'Ошибка подключения'
      try {
        device?.gatt?.disconnect?.()
      } catch (failure) {
        events.error?.('Отключение', failure)
      }
      events.status('Не подключён', explain(error, 'printer', events.permissionHint), 'problem')
      if (attempt && device && !['NotAllowedError', 'SecurityError', 'AbortError'].includes(error?.name))
        retry(device, attempt + 1)
    } finally {
      opening = null
      events.controls()
    }
  }
  async function restore(id) {
    const bluetooth = getBluetooth()
    if (!id || !bluetooth?.getDevices) return
    try {
      const devices = await bluetooth.getDevices()
      const device = devices.find((d) => d.id === id)
      if (device) await connect(device, 1)
    } catch (error) {
      events.error?.('Восстановление', error)
      events.message('Выберите принтер вручную')
    }
  }
  function disconnect() {
    if (!link || printing || checking) return
    clearTimeout(retryTimer)
    const previous = link
    link = null
    stage = 'Отключён'
    previous.device?.gatt?.disconnect()
    events.remember()
    events.status('Не подключён')
  }
  async function check() {
    if (!link || checking || printing) return
    const current = link
    checking = true
    events.status('Подключён', 'Обновляем данные принтера…')
    try {
      await current.check()
      if (link === current) events.status('Подключён')
    } catch (error) {
      events.error?.('Проверка', error)
      if (link === current) {
        events.battery(null)
        events.status('Подключён', explain(error), 'problem')
      }
    } finally {
      checking = false
      events.controls()
    }
  }
  async function cancel() {
    if (!printing || cancelled) return
    cancelled = true
    events.controls()
    await link?.stop().catch(() => {})
  }
  function suspend() {
    suspended = true
    if (printing) void cancel()
  }
  function resume() {
    suspended = false
    const device = link?.device
    if (!device) return
    try {
      if (getBluetooth() && device.gatt?.connected !== false) return
      device.ongattserverdisconnected?.(new Event('gattserverdisconnected'))
      device.gatt?.disconnect?.()
    } catch (error) {
      events.error?.('Возврат в браузер', error)
      device.ongattserverdisconnected?.(new Event('gattserverdisconnected'))
    }
  }

  /**
   * @param {Uint8Array[]} parts
   * @param {number} total
   * @param {number} density
   * @param {{start:(copy:number,index:number)=>void,progress:(percent:number,waiting:boolean)=>void}} report
   */
  async function send(parts, total, density, report) {
    if (!link || printing || checking) throw Error('Принтер недоступен')
    const current = link
    printing = true
    cancelled = false
    const bytes = total * parts.reduce((sum, p) => sum + p.length, 0)
    let done = 0,
      sent = 0
    /** @type {WakeLockSentinel | undefined} */
    let wake
    let finished = false
    try {
      navigator.wakeLock
        ?.request('screen')
        .then((lock) => {
          if (!finished && !cancelled) wake = lock
          else return lock.release()
        })
        .catch(() => {})
      for (; done < total; done++) {
        for (const [index, part] of parts.entries()) {
          if (cancelled || link !== current) throw Error('Печать прервана')
          report.start(done + 1, index + 1)
          let last = -1
          await current.send(part, density, (count) => {
            if (cancelled || link !== current || finished) return
            const percent = Math.floor((100 * (sent + count)) / bytes)
            if (percent !== last || count === part.length)
              report.progress(percent, count === part.length)
            last = percent
          })
          if (cancelled || link !== current) throw Error('Печать прервана')
          sent += part.length
        }
      }
      return { done, error: '' }
    } catch (error) {
      events.error?.(cancelled ? 'Отмена' : 'Печать', error)
      if (!cancelled && link === current) await current.stop().catch(() => {})
      return { done, error: explain(error) }
    } finally {
      finished = true
      printing = false
      wake?.release().catch(() => {})
      events.controls()
    }
  }
  return {
    suspend,
    resume,
    get diagnostics() {
      return { stage, methods }
    },
    get connected() {
      return !!link
    },
    get connecting() {
      return !!opening
    },
    get checking() {
      return checking
    },
    get busy() {
      return printing
    },
    get cancelled() {
      return cancelled
    },
    connect,
    disconnect,
    restore,
    check,
    send,
    cancel,
  }
}
