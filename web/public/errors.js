const messages = {
  NotFoundError: 'Принтер не выбран. Включите MXW01 и повторите поиск.',
  NetworkError: 'Проверьте Bluetooth и отключите MXW01 от других устройств.',
  SecurityError: 'Разрешите сайту доступ к Bluetooth и повторите подключение.',
  NotAllowedError: 'Проверьте разрешение на использование Bluetooth.',
  AbortError: 'Операция отменена.',
  TimeoutError: 'MXW01 не ответил вовремя. Проверьте питание и соединение.',
}
/** @param {unknown} error */
export function explain(error, context = 'printer', permissionHint = '') {
  if (context === 'editor') {
    if (error instanceof Error && error.name === 'InvalidStateError')
      return 'Повторно выберите фотографию.'
    return 'Проверьте содержимое или уменьшите размер макета.'
  }
  if (!(error instanceof Error)) return 'Не удалось выполнить операцию. Проверьте принтер.'
  if (permissionHint && (error.name === 'SecurityError' || error.name === 'NotAllowedError'))
    return permissionHint
  if (Object.hasOwn(messages, error.name)) return messages[error.name]
  if (/GATT/i.test(error.message)) return messages.NetworkError
  return error.message || 'Ошибка связи с MXW01. Проверьте подключение.'
}
