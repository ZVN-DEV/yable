// @zvndev/yable-react — useTable hook

import { useState, useMemo, useCallback, useEffect } from 'react'
import {
  createTable,
  createInitialTableState,
  resolveTableOptions,
  functionalUpdate,
  type RowData,
  type TableOptions,
  type TableOptionsResolved,
  type TableState,
  type Table,
  type Updater,
  type SortingState,
} from '@zvndev/yable-core'
import { useYableDefaults } from './YableProvider'
import { persistenceBaseline } from './hooks/useTablePersistence'
import { applyYableConfigToColumns, getYableDefaultColumnDef, resolveYableProfile } from './config'
import type { YableConfig, YableTableProfile } from './config'

export type UseTableOptions<TData extends RowData> = TableOptions<TData> & {
  /** Table-local config; overrides provider config for this table instance. */
  config?: YableConfig<TData>
  /** Named profile from `YableProvider config`; overrides provider `tableProfile`. */
  configProfile?: string
}

/** Structural equality for a `SortingState` (order-sensitive). */
function sortingStateEqual(a: SortingState, b: SortingState): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    const y = b[i]
    if (x === undefined || y === undefined) return false
    if (x.id !== y.id || x.desc !== y.desc) return false
  }
  return true
}

/**
 * React hook that wraps the framework-agnostic core table engine.
 *
 * Returns a stable {@link Table} instance whose `state` reflects either
 * the consumer's controlled `options.state` or the hook's internal state.
 *
 * Re-renders are triggered by `setState` from the default `onStateChange`
 * implementation. Consumers may pass their own `onStateChange` to control
 * state externally.
 *
 * The instance keeps the latest `options.onStateChange`, so a fresh
 * function identity from the parent is always invoked — even if every other
 * option key is shallow-equal to the previous render.
 */
export function useTable<TData extends RowData>(options: UseTableOptions<TData>): Table<TData> {
  const provider = useYableDefaults()
  const config = options.config ?? provider.config
  const name = options.configProfile ?? provider.tableProfile
  const profile = useMemo(
    () => (config ? (resolveYableProfile(config, name) as YableTableProfile<TData>) : undefined),
    [config, name],
  )
  // A fresh options object is normal for a React hook. Only rebuild column
  // definitions when their own inputs change, not on every focus or edit.
  const columns = useMemo(
    () => applyYableConfigToColumns(options.columns, profile),
    [options.columns, profile],
  )
  const defaultColumnDef = useMemo(() => {
    const defaults = {
      ...getYableDefaultColumnDef(profile),
      ...provider.defaultColumnDef,
      ...options.defaultColumnDef,
    }
    return Object.keys(defaults).length ? defaults : undefined
  }, [profile, provider.defaultColumnDef, options.defaultColumnDef])
  const baseline = persistenceBaseline(options.onStateChange)
  const initialState = options.initialState ?? baseline
  const [local, setLocal] = useState(() => ({
    baseline,
    state: createInitialTableState(initialState),
  }))
  if (local.baseline !== baseline) {
    setLocal({ baseline, state: createInitialTableState(initialState) })
  }
  const instance = useMemo(
    () => ({
      table: null as Table<TData> | null,
      baseline,
      handler: undefined as TableOptions<TData>['onStateChange'],
      active: true,
      keys: [] as string[],
    }),
    [baseline],
  )

  // Never share a newer scope's callback with a retiring table.
  instance.handler = options.onStateChange

  const onStateChange = useCallback(
    (updater: Updater<TableState>) => {
      const table = instance.table
      if (!table || !instance.active) return
      const previousState = table.getState()
      const nextState = functionalUpdate(updater, previousState)
      // The coordinator may issue several dependent updates in one React batch.
      // Make the next read see the exact snapshot we just scheduled. Do not
      // mutate the consumer's object; controlled values win again on render.
      table.options.state = nextState
      if (instance.handler) instance.handler(updater)
      else setLocal({ baseline: instance.baseline, state: nextState })
      table.events.emit('state:change', { state: nextState, previousState })
      if (!sortingStateEqual(previousState.sorting, nextState.sorting)) {
        table.events.emit('sort:change', { sorting: nextState.sorting })
      }
    },
    [instance],
  )
  const resolvedOptions: TableOptions<TData> = {
    ...options,
    columns,
    defaultColumnDef,
    rowClassName: options.rowClassName ?? profile?.rows?.className,
    rowStyle: options.rowStyle ?? profile?.rows?.style,
    initialState,
    state: options.state ? { ...local.state, ...options.state } : local.state,
    onStateChange,
    onCommit: options.onCommit,
    onEditCommit: options.onEditCommit,
  }
  if (!instance.table) {
    instance.table = createTable(resolvedOptions)
  } else {
    // Core merges option updates. Explicitly retire props that disappeared
    // from React and then restore core defaults for omitted feature flags.
    const removed = Object.fromEntries(
      instance.keys.filter((key) => !(key in resolvedOptions)).map((key) => [key, undefined]),
    )
    instance.table.setOptions({
      ...removed,
      ...resolveTableOptions(resolvedOptions),
    } as TableOptionsResolved<TData>)
  }
  instance.keys = Object.keys(resolvedOptions)
  const table = instance.table

  useEffect(() => {
    instance.active = true
    return () => {
      instance.active = false
      if (Object.keys(table.getState().commits.cells).length) table.dismissAllCommits()
    }
  }, [instance, table])

  useEffect(() => {
    const unsubscribers = [
      options.onCellClick && table.events.on('cell:click', options.onCellClick),
      options.onCellDoubleClick && table.events.on('cell:dblclick', options.onCellDoubleClick),
      options.onCellContextMenu && table.events.on('cell:contextmenu', options.onCellContextMenu),
      options.onRowClick && table.events.on('row:click', options.onRowClick),
      options.onRowDoubleClick && table.events.on('row:dblclick', options.onRowDoubleClick),
      options.onRowContextMenu && table.events.on('row:contextmenu', options.onRowContextMenu),
      options.onHeaderClick && table.events.on('header:click', options.onHeaderClick),
      options.onHeaderContextMenu &&
        table.events.on('header:contextmenu', options.onHeaderContextMenu),
    ].filter((unsubscribe): unsubscribe is () => void => Boolean(unsubscribe))

    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe())
    }
  }, [
    table,
    options.onCellClick,
    options.onCellContextMenu,
    options.onCellDoubleClick,
    options.onHeaderClick,
    options.onHeaderContextMenu,
    options.onRowClick,
    options.onRowContextMenu,
    options.onRowDoubleClick,
  ])

  return table
}
