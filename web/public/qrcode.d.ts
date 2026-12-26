interface QR {
  addData(text: string, mode: string): void
  make(): void
  getModuleCount(): number
  isDark(row: number, column: number): boolean
}
declare function qrcode(version: number, correction: string): QR
declare namespace qrcode {
  let stringToBytes: (text: string) => number[]
}
export default qrcode
