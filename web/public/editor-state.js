import { DOTS_PER_MM } from './raster.js'

/** @typedef {'label'|'text'|'photo'|'modular'} EditorMode */
/** @typedef {{rows:string[],size:number,bold:boolean,days:number|null,height:number}} LabelTemplate */

/** Shared controls and template values. No DOM or Bluetooth dependencies. */
export class EditorState {
  /** @type {EditorMode} */
  mode = 'label'
  valid = false
  copies = 1
  labelMm = 15
  /** @type {number|null} Relative days, or null for a fixed first line. */
  offset = 0
  sizes = { label: 40, text: 36 }
  bold = { label: false, text: false }

  get nextLabelMm() {
    return this.labelMm === 15 ? 30 : 15
  }
  get labelMaxSize() {
    return (this.labelMm * DOTS_PER_MM) / 3
  }
  toggleFormat() {
    this.labelMm = this.nextLabelMm
    this.sizes.label = Math.min(this.sizes.label, this.labelMaxSize)
  }
  /** @param {number} delta */
  changeCopies(delta) {
    this.copies = Math.max(1, Math.min(99, this.copies + delta))
    return this.copies
  }
  /** @param {string[]} rows @returns {LabelTemplate} */
  snapshot(rows) {
    return {
      rows,
      size: this.sizes.label,
      bold: this.bold.label,
      days: this.offset,
      height: this.labelMm,
    }
  }
  /** @param {LabelTemplate} template */
  restore(template) {
    this.labelMm = template.height
    this.sizes.label = template.size
    this.bold.label = template.bold
    this.offset = template.days
  }
}
