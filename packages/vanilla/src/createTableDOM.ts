// @zvndev/yable-vanilla — createTableDOM factory

import {
  createInitialTableState,
  createTable,
  functionalUpdate,
  type RowData,
  type TableOptions,
  type TableState,
  type Table,
  type Updater,
} from '@zvndev/yable-core'
import { renderTable, renderPagination } from './renderer'
import {
  attachEventDelegation,
  type VanillaEventHandlers,
  type VanillaEventHandler,
} from './events'

export interface CreateTableDOMOptions<TData extends RowData> extends Omit<
  TableOptions<TData>,
  'state' | 'onStateChange'
> {
  element: HTMLElement
  /** Optional initial state override */
  initialState?: Partial<TableState>

  // Display options
  stickyHeader?: boolean
  striped?: boolean
  bordered?: boolean
  compact?: boolean
  theme?: string
  clickableRows?: boolean
  footer?: boolean
  emptyMessage?: string

  // Pagination display options
  pagination?:
    | boolean
    | {
        showPageSize?: boolean
        pageSizes?: number[]
        showInfo?: boolean
      }
}

export interface TableDOM<TData extends RowData> {
  /** The underlying core table instance */
  table: Table<TData>
  /** Re-render the table */
  render: () => void
  /** Update data and re-render */
  setData: (data: TData[]) => void
  /** Get current state */
  getState: () => TableState
  /** Update table options */
  setOptions: (opts: Partial<CreateTableDOMOptions<TData>>) => void
  /** Register event handler */
  on: (event: string, handler: VanillaEventHandler) => void
  /** Remove event handler */
  off: (event: string) => void
  /** Destroy the table instance and clean up */
  destroy: () => void
}

export function createTableDOM<TData extends RowData>(
  options: CreateTableDOMOptions<TData>,
): TableDOM<TData> {
  const { element, initialState, ...tableOpts } = options
  const {
    stickyHeader,
    striped,
    bordered,
    compact,
    theme,
    clickableRows,
    footer,
    emptyMessage,
    pagination: paginationOpts,
    ...coreOptions
  } = tableOpts

  let state = createInitialTableState(initialState)
  let destroyed = false

  // Display options (mutable for updates)
  let displayOpts = {
    stickyHeader,
    striped,
    bordered,
    compact,
    theme,
    clickableRows,
    footer,
    emptyMessage,
  }

  let paginationDisplayOpts =
    typeof paginationOpts === 'object' ? paginationOpts : paginationOpts ? {} : undefined

  // Event handlers (registered via .on())
  const handlers: VanillaEventHandlers = {}

  // Create core table
  const coreTable = createTable<TData>({
    ...coreOptions,
    initialState,
    state,
    onStateChange: (updater: Updater<TableState>) => {
      if (destroyed) return
      state = functionalUpdate(updater, state)
      render()
    },
  } as TableOptions<TData>)

  function render() {
    if (destroyed) return
    coreTable.setOptions((prev) => ({ ...prev, ...coreOptions, state }))

    // A change event precedes blur. Preserve the editor until blur commits it.
    const active = state.editing.activeCell
    const focused = events.focusedEditor
    if (
      active &&
      focused &&
      element.contains(focused) &&
      focused.dataset.yableInput === active.columnId &&
      focused.dataset.yableInputRow === active.rowId
    )
      return

    // Generate HTML
    let html = renderTable(coreTable, displayOpts)

    if (paginationDisplayOpts !== undefined) {
      html += renderPagination(coreTable, paginationDisplayOpts)
    }

    element.innerHTML = html
  }

  const events = attachEventDelegation(element, coreTable, handlers)
  // Initial render
  render()

  const instance: TableDOM<TData> = {
    table: coreTable,

    render,

    setData(data: TData[]) {
      if (destroyed) return
      coreOptions.data = data
      render()
    },

    getState() {
      return state
    },

    setOptions(opts) {
      if (destroyed) return
      const rest: Partial<CreateTableDOMOptions<TData>> = { ...opts }
      delete rest.element
      delete rest.initialState
      const {
        stickyHeader: sh,
        striped: st,
        bordered: bd,
        compact: cp,
        theme: th,
        clickableRows: cr,
        footer: ft,
        emptyMessage: em,
        pagination: pg,
        ...core
      } = rest

      if (
        sh !== undefined ||
        st !== undefined ||
        bd !== undefined ||
        cp !== undefined ||
        th !== undefined ||
        cr !== undefined ||
        ft !== undefined ||
        em !== undefined
      ) {
        displayOpts = {
          ...displayOpts,
          stickyHeader: sh ?? displayOpts.stickyHeader,
          striped: st ?? displayOpts.striped,
          bordered: bd ?? displayOpts.bordered,
          compact: cp ?? displayOpts.compact,
          theme: th ?? displayOpts.theme,
          clickableRows: cr ?? displayOpts.clickableRows,
          footer: ft ?? displayOpts.footer,
          emptyMessage: em ?? displayOpts.emptyMessage,
        }
      }

      if (pg !== undefined) {
        paginationDisplayOpts = typeof pg === 'object' ? pg : pg ? {} : undefined
      }

      if (Object.keys(core).length > 0) {
        Object.assign(coreOptions, core)
      }

      render()
    },

    on(event: string, handler: VanillaEventHandler) {
      if (!destroyed) handlers[event] = handler
    },

    off(event: string) {
      delete handlers[event]
    },

    destroy() {
      if (destroyed) return
      destroyed = true
      events.destroy()
      coreTable.events.removeAllListeners()
      for (const event of Object.keys(handlers)) delete handlers[event]
      element.innerHTML = ''
    },
  }

  return instance
}
