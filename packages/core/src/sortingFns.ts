// @zvndev/yable-core — Built-in sorting functions

import type { RowData, Row, SortingFn } from './types'

type CompareValues = (a: unknown, b: unknown) => number

// Only built-ins are known to depend on the sort value alone. A custom
// comparator always receives the original row instances and their methods.
const valueComparators = new WeakMap<object, CompareValues>()
function builtin(compare: CompareValues) {
  function sort<TData extends RowData>(a: Row<TData>, b: Row<TData>, id: string): number {
    return compare(a.getValue(id), b.getValue(id))
  }
  valueComparators.set(sort, compare)
  return sort
}

export function getValueComparator<TData extends RowData>(sort: SortingFn<TData>) {
  return valueComparators.get(sort)
}

function natural(a: unknown, b: unknown, caseInsensitive = true) {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime()
  return compareAlphanumeric(toString(a), toString(b), caseInsensitive)
}

export const sortingFns = {
  alphanumeric: builtin(natural),
  alphanumericCaseSensitive: builtin((a, b) => natural(a, b, false)),
  text: builtin((a, b) => toString(a).toLowerCase().localeCompare(toString(b).toLowerCase())),
  textCaseSensitive: builtin((a, b) => toString(a).localeCompare(toString(b))),
  datetime: builtin((a, b) => toDate(a).getTime() - toDate(b).getTime()),
  basic: builtin((a, b) => compareBasic(a as number | string, b as number | string)),
} as const satisfies Record<string, SortingFn<RowData>>

export type BuiltInSortingFn = keyof typeof sortingFns

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toString(val: unknown): string {
  if (val == null) return ''
  if (typeof val === 'number') return String(val)
  if (typeof val === 'boolean') return val ? '1' : '0'
  return String(val)
}

function toDate(val: unknown): Date {
  if (val instanceof Date) return val
  return new Date(val as string | number)
}

function compareBasic(a: number | string, b: number | string): number {
  if (a === b) return 0
  if (a > b) return 1
  return -1
}

/**
 * Alphanumeric comparison that handles mixed text and numbers.
 * "item2" comes before "item10".
 */
function compareAlphanumeric(a: string, b: string, caseInsensitive = true): number {
  const aStr = caseInsensitive ? a.toLowerCase() : a
  const bStr = caseInsensitive ? b.toLowerCase() : b

  const reNum = /(\d+)/
  const aParts = aStr.split(reNum)
  const bParts = bStr.split(reNum)

  const len = Math.min(aParts.length, bParts.length)

  for (let i = 0; i < len; i++) {
    const aPart = aParts[i]!
    const bPart = bParts[i]!

    const aNum = parseInt(aPart, 10)
    const bNum = parseInt(bPart, 10)

    if (!isNaN(aNum) && !isNaN(bNum)) {
      if (aNum !== bNum) return aNum - bNum
    } else {
      if (aPart !== bPart) return aPart.localeCompare(bPart)
    }
  }

  return aParts.length - bParts.length
}
