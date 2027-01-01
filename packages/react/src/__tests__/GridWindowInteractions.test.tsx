import { afterEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom'
import { createColumnHelper } from '@zvndev/yable-core'
import { useTable } from '../useTable'
import { Table } from '../components/Table'

const col = createColumnHelper<{ name: string }>()
const columns = Array.from({ length: 25 }, (_, index) =>
  col.accessor((row) => row.name + index, { id: 'c' + index, header: 'C' + index, size: 100 }),
)
const data = [{ name: 'A' }]
const options = { data, columns, enableClipboard: true }
let table: ReturnType<typeof useTable<{ name: string }>>

function Grid({ rtl = false }: { rtl?: boolean }) {
  table = useTable(options)
  return (
    <Table
      table={table}
      direction={rtl ? 'rtl' : 'ltr'}
      columnVirtualization
      columnVirtualizationOverscan={0}
    />
  )
}

afterEach(() => vi.restoreAllMocks())

it('aborts touch resize, restores widths, and detaches move listeners', () => {
  const { container, unmount } = render(<Grid />)
  const handle = container.querySelector('.yable-resize-overlay-handle')!
  fireEvent.touchStart(handle, { touches: [{ clientX: 100 }] })
  fireEvent.touchMove(document, { touches: [{ clientX: 140 }] })
  expect(table.getColumn('c0')!.getSize()).toBe(140)
  fireEvent.touchCancel(document)
  fireEvent.mouseMove(document, { clientX: 180 })
  expect(table.getState().columnSizingInfo.isResizingColumn).toBe(false)
  expect(table.getColumn('c0')!.getSize()).toBe(100)
  fireEvent.mouseDown(handle, { clientX: 100 })
  const resize = vi.spyOn(table, 'setColumnSizing')
  unmount()
  resize.mockClear()
  fireEvent.mouseMove(document, { clientX: 190 })
  expect(resize).not.toHaveBeenCalled()
})

it('rebinds the horizontal scroller after pinning and unpinning', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
  const { container } = render(<Grid />)
  const scroll = () => container.querySelector<HTMLElement>('.yable-horizontal-scroll-container')!
  const initial = scroll()
  act(() => table.getColumn('c0')!.pin('left'))
  expect(scroll()).toBeNull()
  act(() => table.getColumn('c0')!.pin(false))
  expect(scroll()).not.toBe(initial)
  scroll().scrollLeft = 1600
  fireEvent.scroll(scroll())
  await waitFor(() => expect(container.querySelector('td')).toHaveAttribute('aria-colindex', '17'))
  expect(container.querySelector('td')).toHaveAttribute('tabindex', '0')
  fireEvent.mouseDown(container.querySelector('td')!)
  expect(table.getFocusedCell()?.columnIndex).toBe(16)
  const setData = vi.fn()
  fireEvent.copy(document.activeElement!, { clipboardData: { setData } })
  expect(setData).toHaveBeenCalledWith('text/plain', 'A16')
})

it('uses idle pending values in built-in renderers', () => {
  const badge = { data, columns: [col.accessor('name', { cellType: 'badge' })] }
  function Badge() {
    table = useTable(badge)
    return <Table table={table} />
  }
  const { container } = render(<Badge />)
  act(() => table.setPendingValue(table.getRowModel().rows[0]!.id, 'name', 'draft'))
  expect(container.querySelector('.yable-cell-badge')).toHaveTextContent('draft')
})

it('supports keyboard entry and exit for a sortable header', () => {
  const { container } = render(<Grid />)
  const cell = container.querySelector('td')!
  act(() => cell.focus())
  fireEvent.keyDown(cell, { key: 'ArrowUp' })
  const button = container.querySelector('th button')!
  expect(button).toHaveFocus()
  fireEvent.click(button)
  expect(table.getState().sorting[0]?.id).toBe('c0')
  fireEvent.keyDown(button, { key: 'ArrowDown' })
  expect(cell).toHaveFocus()
})

it('waits for both windows when Ctrl+End leaves the mounted rows and columns', async () => {
  const virtual = {
    ...options,
    data: Array(200).fill(data[0]),
    enableVirtualization: true,
    overscan: 0,
  }
  function Both() {
    table = useTable(virtual)
    return <Table table={table} columnVirtualization columnVirtualizationOverscan={0} />
  }
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
  const { container } = render(<Both />)
  const first = container.querySelector('td[data-row-index]')!
  act(() => (first as HTMLElement).focus())
  fireEvent.keyDown(first, { key: 'End', ctrlKey: true })
  fireEvent.scroll(container.querySelector('.yable-virtual-scroll-container')!)
  await waitFor(() => expect(container.querySelector('td[data-row-index="199"]')).toBeTruthy())
  fireEvent.scroll(container.querySelector('.yable-horizontal-scroll-container')!)
  await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-colindex', '25'))
  expect(document.activeElement).toHaveAttribute('aria-rowindex', '200')
})

it('aborts reorder on pointercancel and ignores an unrelated release', () => {
  const { container } = render(<Grid />)
  const header = container.querySelector('.yable-th-content')!
  const pointer = (type: string, target: EventTarget, clientX: number, pointerId = 1) => {
    const event = new MouseEvent(type, { bubbles: true, clientX, button: 0 })
    Object.defineProperty(event, 'pointerId', { value: pointerId })
    act(() => {
      target.dispatchEvent(event)
    })
  }
  pointer('pointerdown', header, 0)
  pointer('pointermove', window, 300)
  expect(document.body.style.cursor).toBe('grabbing')
  pointer('pointerup', window, 300, 2)
  expect(document.body.style.cursor).toBe('grabbing')
  pointer('pointercancel', window, 300)
  expect(document.body.style.cursor).toBe('')
  expect(table.getVisibleLeafColumns()[0]?.id).toBe('c0')
})

it('bounds adaptive cards and opens the page containing an edited row', () => {
  const virtual = { ...options, data: Array(125).fill(data[0]), enableVirtualization: true }
  function Cards() {
    table = useTable(virtual)
    return <Table table={table} adaptiveLayout={{ mode: 'cards' }} />
  }
  const { container } = render(<Cards />)
  expect(container.querySelectorAll('article').length).toBeLessThan(125)
  act(() => table.startEditing(table.getRowModel().rows[110]!.id, 'c0'))
  expect(container.querySelector('article[data-row-index="110"]')).toBeTruthy()
})

it.each([false, true])('mounts and focuses the absolute End column (rtl=%s)', async (rtl) => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
  const { container } = render(<Grid rtl={rtl} />)
  const scroller = container.querySelector<HTMLElement>('.yable-horizontal-scroll-container')!
  const first = container.querySelector('td')!
  act(() => first.focus())
  expect(fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })).toBe(true)
  fireEvent.keyDown(first, { key: 'End' })
  expect(scroller.scrollLeft * (rtl ? -1 : 1)).toBeGreaterThan(2000)
  fireEvent.scroll(scroller)
  await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-colindex', '25'))
  expect(fireEvent.keyDown(document.activeElement!, { key: 'Tab' })).toBe(true)
  expect(table.getFocusedCell()?.columnIndex).toBe(24)
})

it('leaves focus and keyboard events with nested controls', () => {
  function Controls() {
    const grid = useTable({
      data,
      columns: [col.accessor('name', { cell: () => <button>Action</button> })],
    })
    return <Table table={grid} />
  }
  const { getByText } = render(<Controls />)
  const button = getByText('Action')
  act(() => button.focus())
  expect(button).toHaveFocus()
  expect(fireEvent.keyDown(button, { key: 'ArrowDown' })).toBe(true)
})

it('keeps virtual filters and footer visible without rows', () => {
  function Empty() {
    const grid = useTable({ ...options, enableVirtualization: true, data: [] })
    return <Table table={grid} floatingFilters footer />
  }
  const { container } = render(<Empty />)
  expect(container.querySelector('.yable-virtual-scroll-container')).not.toHaveStyle({
    height: '0px',
  })
  expect(container.querySelector('tfoot')).toBeInTheDocument()
})

it('updates pinned cells and widths with stable options', () => {
  function Stable() {
    table = useTable(options)
    return <Table table={table} />
  }
  const { container } = render(<Stable />)
  act(() => table.getColumn('c0')!.pin('left'))
  expect(container.querySelector('td')).toHaveStyle({ position: 'sticky' })
  act(() => table.setColumnSizing({ c0: 180 }))
  expect(container.querySelector('td')).toHaveStyle({ width: '180px' })
})
