// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { createTableDOM } from '../createTableDOM'

it('keeps the native change target attached when focus already reports the body before blur', () => {
  const element = document.createElement('div')
  document.body.append(element)
  const onEditCommit = vi.fn()
  const dom = createTableDOM({
    element,
    columns: [{ accessorKey: 'a', editable: true, editConfig: { type: 'text' } }],
    data: [{ a: 'Letter' }, { a: 'Apple' }],
    onEditCommit,
  })
  dom.table.startEditing('0', 'a')
  const editor = element.querySelector('input')!
  editor.focus()
  editor.value = 'Hello'
  // Chromium and WebKit clear activeElement before dispatching the native change.
  const focus = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(document.body)
  try {
    editor.dispatchEvent(new Event('change', { bubbles: true }))
    expect(editor.isConnected).toBe(true)
    editor.dispatchEvent(new FocusEvent('blur'))
    expect(onEditCommit).toHaveBeenCalledExactlyOnceWith({ 0: { a: 'Hello' } })
    expect(dom.table.getAllPendingChanges()).toEqual({})
    expect(dom.getState().editing.activeCell).toBeUndefined()
    expect(element.querySelector('input')).toBeNull()
  } finally {
    focus.mockRestore()
    dom.destroy()
    element.remove()
  }
})
