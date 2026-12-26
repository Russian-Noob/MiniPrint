/**
 * @template {keyof MiniPrintElements} K
 * @param {K} id
 * @returns {MiniPrintElements[K]}
 */
export function $(id) {
  const element = document.getElementById(id)
  if (!element) throw Error('Не найден элемент интерфейса: ' + id)
  return /** @type {MiniPrintElements[K]} */ (element)
}
