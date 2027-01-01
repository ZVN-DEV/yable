// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { createTableDOM } from '../createTableDOM'

function mount() {
  const element = document.createElement('div')
  document.body.append(element)
  const onEditCommit = vi.fn()
  const dom = createTableDOM({
    element,
    columns: [{ accessorKey: 'name', header: 'Name', editConfig: { type: 'text' } }],
    data: [{ name: 'first' }],
    onEditCommit,
  })
  return { element, dom, onEditCommit }
}

it('keeps replacement data and never repopulates a destroyed host', async () => {
  const { element, dom } = mount()
  dom.setData([{ name: 'updated' }])
  dom.render()
  expect(element.textContent).toContain('updated')
  dom.destroy()
  element.textContent = 'new host'
  await Promise.resolve()
  dom.table.setGlobalFilter('first')
  dom.setData([{ name: 'late' }])
  dom.destroy()
  expect(element.textContent).toBe('new host')
  element.remove()
})

it('renders once on sort and leaves the active input mounted through change and blur', () => {
  const { element, dom, onEditCommit } = mount()
  const observer = new MutationObserver(() => {})
  observer.observe(element, { childList: true })
  element.querySelector<HTMLElement>('[data-yable-sortable="true"]')!.click()
  expect(observer.takeRecords()).toHaveLength(1)
  observer.disconnect()
  dom.table.startEditing('0', 'name')
  const input = element.querySelector('input')!
  input.focus()
  input.value = 'edited'
  input.dispatchEvent(new Event('change', { bubbles: true }))
  expect(document.activeElement).toBe(input)
  input.blur()
  expect(onEditCommit).toHaveBeenCalledWith({ 0: { name: 'edited' } })
  expect(dom.getState().editing.activeCell).toBeUndefined()
  dom.destroy()
  element.remove()
})
