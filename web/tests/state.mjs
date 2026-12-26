import assert from 'node:assert/strict'
import { EditorState } from '../public/editor-state.js'
const editor = new EditorState()
assert.equal(editor.changeCopies(-1), 1)
assert.equal(editor.changeCopies(150), 99)
editor.toggleFormat()
editor.sizes.label = 75
editor.offset = null
const template = editor.snapshot(['Тест', 'Продукт', '3'])
editor.toggleFormat()
assert.equal(editor.sizes.label, 40)
assert.equal(editor.sizes.text, 36)
editor.restore(template)
assert.equal(editor.labelMm, 30)
assert.equal(editor.sizes.label, 75)
assert.equal(editor.offset, null)
console.log('PASS isolated editor state, copies and template round trip')
