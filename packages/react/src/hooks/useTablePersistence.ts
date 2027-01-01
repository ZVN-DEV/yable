// @zvndev/yable-react — useTablePersistence hook
// Persists selected table state slices to localStorage (or custom storage).

import { useState, useCallback, useMemo, useEffect } from 'react'
import {
  createInitialTableState,
  functionalUpdate,
  type TableState,
  type Updater,
} from '@zvndev/yable-core'

/** Keys from TableState that are safe to persist by default. */
const DEFAULT_PERSISTED_KEYS: (keyof TableState)[] = [
  'columnVisibility',
  'columnOrder',
  'columnSizing',
  'columnPinning',
]

export interface UseTablePersistenceOptions {
  /** Storage key used for getItem/setItem. */
  key: string
  /** Which TableState slices to persist. Defaults to column layout keys. */
  persistedKeys?: (keyof TableState)[]
  /** Milliseconds to debounce storage writes. Default: 100. */
  debounce?: number
  /** Schema version — bumping this discards any stale stored data. */
  version?: number
  /** Custom Storage implementation. Default: localStorage. */
  storage?: Storage
}

interface PersistedEnvelope {
  version: number
  state: Partial<TableState>
}

// The callback carries a stable reset baseline even when the consumer passes
// only state and onStateChange. Ordinary initialState objects remain mount-only.
const baselines = new WeakMap<UseTablePersistenceReturn['onStateChange'], Partial<TableState>>()

export function persistenceBaseline(handler?: UseTablePersistenceReturn['onStateChange']) {
  return handler && baselines.get(handler)
}

/**
 * Resolve storage safely (SSR-safe).
 * Returns `undefined` if running on the server or storage is unavailable.
 */
function resolveStorage(custom?: Storage): Storage | undefined {
  if (custom) return custom
  if (typeof window !== 'undefined') {
    try {
      return window.localStorage
    } catch {
      return undefined
    }
  }
  return undefined
}

/**
 * Pick a subset of keys from an object.
 */
function pick<T extends object>(obj: T, keys: (keyof T)[]): Partial<T> {
  const result: Partial<T> = {}
  for (const k of keys) {
    if (k in obj) {
      result[k] = obj[k]
    }
  }
  return result
}

/**
 * Read persisted state from storage.
 * Returns an empty object on any failure.
 */
function readState(
  storage: Storage | undefined,
  key: string,
  version: number,
  persistedKeys: (keyof TableState)[],
): Partial<TableState> {
  if (!storage) return {}
  try {
    const raw = storage.getItem(key)
    if (!raw) return {}
    const envelope: PersistedEnvelope = JSON.parse(raw)
    if (envelope.version !== version) {
      // Version mismatch — discard stale data
      storage.removeItem(key)
      return {}
    }
    return pick(envelope.state, persistedKeys)
  } catch {
    // Corrupted data — log and move on
    if (typeof console !== 'undefined') {
      console.warn(`[yable] Failed to read persisted state for key "${key}"`)
    }
    return {}
  }
}

/**
 * Write persisted state to storage.
 * Silently swallows errors (e.g. quota exceeded).
 */
function writeState(
  storage: Storage | undefined,
  key: string,
  version: number,
  state: Partial<TableState>,
): void {
  if (!storage) return
  try {
    const envelope: PersistedEnvelope = { version, state }
    storage.setItem(key, JSON.stringify(envelope))
  } catch {
    if (typeof console !== 'undefined') {
      console.warn(`[yable] Failed to persist state for key "${key}" (storage may be full)`)
    }
  }
}

export interface UseTablePersistenceReturn {
  /**
   * Partial state hydrated from storage — pass to `useTable({ initialState })`.
   * Only useful when NOT passing `onStateChange` (i.e., uncontrolled mode).
   */
  initialState: Partial<TableState>
  /**
   * State-change handler that persists relevant slices on each update.
   * When passed to `useTable({ onStateChange })`, the persistence hook
   * takes over state management (controlled mode). You MUST also pass
   * `state` to useTable in this case.
   */
  onStateChange: (updater: Updater<TableState>) => void
  /**
   * Current table state managed by the persistence hook.
   * Pass to `useTable({ state })` alongside `onStateChange`.
   */
  state: TableState
  /** Manually clear all persisted state for this key. */
  clearPersistedState: () => void
}

/**
 * React hook that persists selected table state slices to storage.
 *
 * Returns `initialState` (hydrated from storage), `state`, and
 * `onStateChange` — pass all three to `useTable` so that persisted
 * slices survive page reloads.
 *
 * @example
 * ```tsx
 * const persistence = useTablePersistence({ key: 'my-table', version: 1 })
 *
 * // Controlled mode (recommended) — persistence manages state:
 * const table = useTable({
 *   data,
 *   columns,
 *   initialState: persistence.initialState,
 *   state: persistence.state,
 *   onStateChange: persistence.onStateChange,
 * })
 *
 * // Uncontrolled mode — only hydrate, no live persistence:
 * const table = useTable({
 *   data,
 *   columns,
 *   initialState: persistence.initialState,
 * })
 * ```
 */
export function useTablePersistence(
  options: UseTablePersistenceOptions,
): UseTablePersistenceReturn {
  const {
    key,
    persistedKeys = DEFAULT_PERSISTED_KEYS,
    debounce: debounceMs = 100,
    version = 0,
    storage: customStorage,
  } = options

  const storage = useMemo(() => resolveStorage(customStorage), [customStorage])

  // Inline persistedKeys arrays with identical contents share the same scope.
  const keys = JSON.stringify(persistedKeys)
  const scope = useMemo(() => {
    const slices: (keyof TableState)[] = JSON.parse(keys)
    const initialState = readState(storage, key, version, slices)
    return {
      initialState,
      slices,
      active: true,
      current: createInitialTableState(initialState),
      timer: null as ReturnType<typeof setTimeout> | null,
    }
  }, [storage, key, version, keys])

  const [snapshot, setSnapshot] = useState(() => ({ scope, state: scope.current }))
  if (snapshot.scope !== scope) {
    setSnapshot({ scope, state: scope.current })
  }

  const cancelWrite = useCallback(() => {
    if (scope.timer !== null) clearTimeout(scope.timer)
    scope.timer = null
  }, [scope])

  useEffect(() => {
    scope.active = true
    return () => {
      scope.active = false
      cancelWrite()
    }
  }, [cancelWrite, scope])

  const onStateChange = useCallback(
    (updater: Updater<TableState>) => {
      if (!scope.active) return
      // Keep successive functional updates synchronous and timers outside React updaters.
      const next = functionalUpdate(updater, scope.current)
      scope.current = next
      setSnapshot({ scope, state: next })
      cancelWrite()
      scope.timer = setTimeout(() => {
        const sliced = pick(next, scope.slices)
        writeState(storage, key, version, sliced)
        scope.timer = null
      }, debounceMs)
    },
    [cancelWrite, debounceMs, key, scope, storage, version],
  )
  baselines.set(onStateChange, scope.initialState)

  const clearPersistedState = useCallback(() => {
    if (!scope.active) return
    cancelWrite()
    try {
      storage?.removeItem(key)
    } catch {
      // Storage can become unavailable after hydration.
    }
  }, [cancelWrite, storage, key, scope])

  return {
    initialState: scope.initialState,
    state: snapshot.state,
    onStateChange,
    clearPersistedState,
  }
}
