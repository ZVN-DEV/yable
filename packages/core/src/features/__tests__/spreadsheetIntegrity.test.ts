import { describe, expect, it, vi } from 'vitest'
import { createTable } from '../../core/table'
import { parseClipboardText, prepareClipboardCut, prepareClipboardPaste } from '../clipboard'
import { exportToCsv, exportToJson } from '../export'

function grid() {
  return createTable({
    data: [1, 2, 3, 4].map((n) => ({ n, label: '@team' })),
    getRowId: (row) => 'order-' + row.n,
    enableUndoRedo: true,
    columns: [
      { accessorKey: 'label', header: '=Title', editable: true },
      {
        accessorKey: 'n',
        header: 'N',
        editable: (row) => row.original.n !== 2,
        editConfig: {
          type: 'number',
          validate: (value) => (Number(value) > 0 ? null : 'positive only'),
        },
      },
    ],
  })
}

describe('spreadsheet integrity', () => {
  it('does not replay a range after editing is disabled', () => {
    const table = grid()
    table.pasteFromClipboard('7', 'order-1', 'n')
    table.undo()
    table.setOptions((prev) => ({ ...prev, enableCellEditing: false }))
    table.redo()
    expect(table.hasPendingChanges()).toBe(false)
    expect(table.canRedo()).toBe(true)
  })

  it('publishes a large paste once for nonnumeric row IDs', () => {
    const table = createTable({
      data: Array.from({ length: 3200 }, (_, i) => ({ key: 'order-' + i, n: 0 })),
      getRowId: (row) => row.key,
      columns: [{ accessorKey: 'n', editConfig: { type: 'number' } }],
      enableUndoRedo: true,
    })
    table.setPageSize(3200)
    const publish = vi.spyOn(table, 'setEditing')
    table.pasteFromClipboard('7\n'.repeat(3200), 'order-0', 'n')
    expect(publish).toHaveBeenCalledTimes(1)
    expect(Object.keys(table.getAllPendingChanges())).toHaveLength(3200)
    table.undo()
    expect(table.hasPendingChanges()).toBe(false)
  })

  it('uses pinned visual order, visible columns and the top-left of a reversed range', () => {
    const table = grid()
    table.setRowPinning({ top: ['order-3'], bottom: [] })
    table.setColumnVisibility({ label: false })
    table.startCellRangeSelection({ rowIndex: 1, columnIndex: 0 })
    table.updateCellRangeSelection({ rowIndex: 0, columnIndex: 0 })
    table.endCellRangeSelection()
    expect(table.copyToClipboard()).toBe('3\n1')
    const paste = prepareClipboardPaste(table)
    table.setRowPinning({ top: [], bottom: [] })
    paste?.('8\n9')
    expect(table.getAllPendingChanges()).toEqual({ 'order-3': { n: 8 }, 'order-1': { n: 9 } })
    expect(table.copyToClipboard()).toBe('9\n2')
  })
  it('parses quoted CRLF, escaped quotes and trailing fields before splitting rows', () => {
    expect(
      parseClipboardText('"a\r\nb""c"\t\r\nd\t\r\n', { delimiter: '\t', rowDelimiter: '\n' }),
    ).toEqual([
      ['a\r\nb"c', ''],
      ['d', ''],
    ])
  })

  it('protects headers and text in CSV and TSV without changing negative numbers', () => {
    const table = createTable({
      data: [{ label: ' @team', n: -2 }],
      columns: [
        { accessorKey: 'label', header: '=Title' },
        { accessorKey: 'n', header: 'N' },
      ],
    })
    table.setRowSelection({ '0': true })
    expect(table.exportData({ format: 'csv' })).toBe('\t=Title,N\n\t @team,-2')
    expect(exportToCsv(table, { bom: false })).toBe(table.exportData({ format: 'csv' }))
    expect(table.copyToClipboard({ includeHeaders: true })).toBe("'=Title\tN\n' @team\t-2")
    expect(table.exportData({ format: 'csv', raw: true })).toBe('=Title,N\n @team,-2')
  })

  it('uses IDs instead of overwriting duplicate JSON labels', () => {
    const table = createTable({
      data: [{ x: 1, y: 2 }],
      columns: [
        { accessorKey: 'x', header: 'Value' },
        { accessorKey: 'y', header: 'Value' },
      ],
    })
    expect(JSON.parse(exportToJson(table))).toEqual([{ x: 1, y: 2 }])
  })

  it('stages only allowed values in one publication and one history entry', () => {
    const table = grid()
    const publish = vi.spyOn(table, 'setEditing')
    table.pasteFromClipboard('7\n8\n-3\n9', 'order-1', 'n')
    expect(publish).toHaveBeenCalledTimes(1)
    const changes = { 'order-1': { n: 7 }, 'order-4': { n: 9 } }
    expect(table.getAllPendingChanges()).toEqual(changes)
    table.undo()
    expect(table.hasPendingChanges()).toBe(false)
    expect(table.canUndo()).toBe(false)
    table.redo()
    expect(table.getAllPendingChanges()).toEqual(changes)
  })

  it('captures focus for paste and clears only the rows actually copied after confirmation', () => {
    const table = grid()
    table.setFocusedCell({ rowIndex: 0, columnIndex: 1 })
    const paste = prepareClipboardPaste(table)
    table.setRowSelection({ 'order-3': true })
    const cut = prepareClipboardCut(table)
    expect(table.hasPendingChanges()).toBe(false)
    table.setRowSelection({ 'order-4': true })
    paste?.('10')
    cut?.commit()
    expect(table.getAllPendingChanges()).toEqual({ 'order-1': { n: 10 }, 'order-3': { label: '' } })
  })

  it('guards fill and respects permission revocation during clipboard reads and writes', () => {
    const table = grid()
    const source = { startRow: 0, startCol: 1, endRow: 0, endCol: 1 }
    table.fillRange(source, { ...source, endRow: 2 })
    expect(table.getAllPendingChanges()).toEqual({ 'order-3': { n: 3 } })
    table.setFocusedCell({ rowIndex: 0, columnIndex: 0 })
    const paste = prepareClipboardPaste(table)
    const cut = prepareClipboardCut(table)
    table.setOptions((prev) => ({ ...prev, enableCellEditing: false }))
    paste?.('bad')
    cut?.commit()
    table.fillRange(source, { ...source, endRow: 3 })
    expect(table.getAllPendingChanges()).toEqual({ 'order-3': { n: 3 } })
  })
})
