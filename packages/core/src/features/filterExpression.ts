import type { FilterFn, Row, RowData, Table } from '../types'

const operators = [
  'equals',
  'contains',
  'startsWith',
  'endsWith',
  'before',
  'on',
  'after',
  'isNull',
  'isNotNull',
  'lt',
  'lte',
  'gt',
  'gte',
] as const

export type FilterOperator = (typeof operators)[number]
export interface FilterCondition {
  columnId: string
  operator: FilterOperator
  value?: string
}
export interface FilterGroup {
  logic: 'and' | 'or'
  children: FilterExpression[]
}
export type FilterExpression = FilterCondition | FilterGroup

export function serializeFilterExpression(expression: FilterGroup): string {
  return JSON.stringify({ version: 1, expression })
}

/** Validate stored filters, optionally dropping fields no longer available to the user. */
export function parseFilterExpression(json: string, columnIds?: readonly string[]): FilterGroup {
  const payload = JSON.parse(json)
  if (payload?.version !== 1) throw new Error('Unsupported filter expression version')
  const allowed = columnIds && new Set(columnIds)
  function parse(node: unknown, depth: number): FilterExpression | undefined {
    if (!node || typeof node !== 'object' || depth > 32)
      throw new Error('Invalid filter expression')
    if (
      'logic' in node &&
      (node.logic === 'and' || node.logic === 'or') &&
      'children' in node &&
      Array.isArray(node.children)
    ) {
      const children: FilterExpression[] = []
      for (const child of node.children) {
        const parsed = parse(child, depth + 1)
        if (parsed) children.push(parsed)
      }
      if (allowed && depth && !children.length) return
      return { logic: node.logic, children }
    }
    const { columnId, operator, value } = node as Partial<FilterCondition>
    if (
      typeof columnId !== 'string' ||
      !operator ||
      !operators.includes(operator) ||
      (value !== undefined && typeof value !== 'string')
    )
      throw new Error('Invalid filter condition')
    if (allowed && !allowed.has(columnId)) return
    return { columnId, operator, ...(value === undefined ? {} : { value }) }
  }
  const group = parse(payload.expression, 0)
  if (!group || !('logic' in group)) throw new Error('Expected a filter group')
  return group
}

/** Compare calendar days in UTC. Reject invalid dates instead of rolling them forward. */
function day(value: unknown): string | undefined {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : undefined
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)) return
  const date = value.slice(0, 10)
  if (day(new Date(date)) !== date) return
  return value.length === 10 ? date : day(new Date(value))
}

function matches(raw: unknown, { operator, value = '' }: FilterCondition): boolean {
  if (operator === 'isNull') return raw == null
  if (operator === 'isNotNull') return raw != null
  if (raw == null) return false
  if (operator === 'on' || operator === 'before' || operator === 'after') {
    const a = day(raw)
    const b = day(value)
    if (!a || !b) return false
    return operator === 'on' ? a === b : operator === 'before' ? a < b : a > b
  }
  if (operator === 'lt' || operator === 'lte' || operator === 'gt' || operator === 'gte') {
    if (!(typeof raw === 'number' || (typeof raw === 'string' && raw.trim())) || !value.trim())
      return false
    const a = Number(raw)
    const b = Number(value)
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false
    if (operator === 'lt') return a < b
    if (operator === 'lte') return a <= b
    return operator === 'gt' ? a > b : a >= b
  }
  const text = String(raw).toLowerCase()
  const target = value.toLowerCase()
  if (operator === 'contains') return text.includes(target)
  if (operator === 'startsWith') return text.startsWith(target)
  if (operator === 'endsWith') return text.endsWith(target)
  return text === target
}

export const expressionPredicate = Symbol('yable.expressionPredicate')
export type ExpressionFilter<T extends RowData> = FilterFn<T> & {
  [expressionPredicate]?: (row: Row<T>, table: Table<T>) => boolean
}

/**
 * Pair with state.globalFilter = serializeFilterExpression(group). When used
 * as globalFilterFn, missing and globally disabled fields are ignored in both
 * AND and OR groups. An entirely empty expression leaves all rows visible.
 * For server queries, enforce the same column allow-list on the server.
 */
export function createExpressionFilter<T extends RowData>(
  expression: FilterExpression,
): FilterFn<T> {
  function test(row: Row<T>, table?: Table<T>) {
    function visit(node: FilterExpression): boolean | undefined {
      if ('columnId' in node) {
        if (table && !table.getColumn(node.columnId)?.getCanGlobalFilter()) return
        return matches(row.getValue(node.columnId), node)
      }
      let result: boolean | undefined
      for (const child of node.children) {
        const match = visit(child)
        if (match === undefined) continue
        if (match === (node.logic === 'or')) return match
        result = match
      }
      return result
    }
    return visit(expression) ?? true
  }
  const filter: ExpressionFilter<T> = (row) => test(row)
  filter[expressionPredicate] = test
  return filter
}
