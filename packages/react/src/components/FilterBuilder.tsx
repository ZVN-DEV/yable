import type { ReactNode } from 'react'
import {
  getDefaultLocale,
  type FilterExpression,
  type FilterGroup,
  type FilterOperator,
} from '@zvndev/yable-core'

export interface FilterBuilderColumn {
  id: string
  label: string
  type?: 'text' | 'date' | 'number'
}

export type FilterBuilderLabels = Record<
  | FilterOperator
  | 'filters'
  | 'match'
  | 'and'
  | 'or'
  | 'group'
  | 'column'
  | 'operator'
  | 'value'
  | 'missing'
  | 'addCondition'
  | 'removeCondition'
  | 'addGroup'
  | 'removeGroup',
  string
>

export interface FilterBuilderProps {
  /** Supply only columns the user can filter. */
  columns: readonly FilterBuilderColumn[]
  value: FilterGroup
  onChange: (value: FilterGroup) => void
  labels?: Partial<FilterBuilderLabels>
  className?: string
}

const operators: Record<NonNullable<FilterBuilderColumn['type']>, FilterOperator[]> = {
  text: ['equals', 'contains', 'startsWith', 'endsWith', 'isNull', 'isNotNull'],
  date: ['on', 'before', 'after', 'isNull', 'isNotNull'],
  number: ['equals', 'lt', 'lte', 'gt', 'gte', 'isNull', 'isNotNull'],
}
const line = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 } as const
const field = { flex: '1 1 8rem', minWidth: 0 }

/** Controlled editor. Group legends identify each level to screen readers. */
export function FilterBuilder({ columns, value, onChange, labels, className }: FilterBuilderProps) {
  const locale = getDefaultLocale()
  const text: FilterBuilderLabels = {
    filters: locale.sidebarFilters,
    match: 'Match',
    and: 'All (AND)',
    or: 'Any (OR)',
    group: 'Group',
    column: 'Column',
    operator: 'Operator',
    value: 'Value',
    missing: 'Unavailable column',
    addCondition: 'Add condition',
    removeCondition: 'Remove condition',
    addGroup: 'Add group',
    removeGroup: 'Remove group',
    equals: locale.filterEquals,
    contains: locale.filterContains,
    startsWith: locale.filterStartsWith,
    endsWith: locale.filterEndsWith,
    on: 'On',
    before: 'Before',
    after: 'After',
    isNull: 'Is null',
    isNotNull: 'Is not null',
    lt: 'Less than',
    lte: 'At most',
    gt: 'Greater than',
    gte: 'At least',
    ...labels,
  }
  function condition(column: FilterBuilderColumn) {
    return { columnId: column.id, operator: operators[column.type ?? 'text'][0]!, value: '' }
  }
  function group(
    node: FilterGroup,
    update: (next: FilterGroup) => void,
    path: string,
    remove?: () => void,
  ): ReactNode {
    const append = (child: FilterExpression) =>
      update({ ...node, children: [...node.children, child] })
    const first = columns[0]
    return (
      <fieldset
        key={path}
        className="yable-filter-group"
        style={{
          display: 'grid',
          gap: 8,
          margin: 0,
          minWidth: 0,
          border: '1px solid var(--yable-border-color)',
          borderRadius: 'var(--yable-border-radius)',
          color: 'var(--yable-text-primary)',
        }}
      >
        <legend>{path ? text.group + ' ' + path : text.filters}</legend>
        <div style={line}>
          <select
            className="yable-select"
            style={field}
            aria-label={text.match}
            value={node.logic}
            onChange={(e) => update({ ...node, logic: e.target.value === 'or' ? 'or' : 'and' })}
          >
            <option value="and">{text.and}</option>
            <option value="or">{text.or}</option>
          </select>
          {remove && (
            <button type="button" className="yable-sidebar-action-btn" onClick={remove}>
              {text.removeGroup}
            </button>
          )}
        </div>
        {node.children.map((child, index) => {
          const key = path ? path + '.' + (index + 1) : String(index + 1)
          const drop = () =>
            update({ ...node, children: node.children.filter((_, i) => i !== index) })
          const replace = (next: FilterExpression) =>
            update({ ...node, children: node.children.map((old, i) => (i === index ? next : old)) })
          if ('logic' in child) return group(child, replace, key, drop)
          const column = columns.find((c) => c.id === child.columnId)
          const type = column?.type ?? 'text'
          const choices = operators[type]
          const isNull = child.operator === 'isNull' || child.operator === 'isNotNull'
          return (
            <div key={key} role="group" aria-label={text.column + ' ' + key} style={line}>
              <select
                aria-label={text.column}
                className="yable-select"
                style={field}
                value={child.columnId}
                aria-invalid={!column}
                onChange={(e) => {
                  const next = columns.find((c) => c.id === e.target.value)
                  if (next) replace(condition(next))
                }}
              >
                {!column && (
                  <option disabled value={child.columnId}>
                    {text.missing}: {child.columnId}
                  </option>
                )}
                {columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                aria-label={text.operator}
                className="yable-select"
                style={field}
                value={child.operator}
                disabled={!column}
                aria-invalid={!choices.includes(child.operator)}
                onChange={(e) => {
                  const operator = e.target.value as FilterOperator
                  replace({
                    columnId: child.columnId,
                    operator,
                    ...(operator === 'isNull' || operator === 'isNotNull'
                      ? {}
                      : { value: child.value ?? '' }),
                  })
                }}
              >
                {!choices.includes(child.operator) && (
                  <option disabled value={child.operator}>
                    {text[child.operator]}
                  </option>
                )}
                {choices.map((op) => (
                  <option key={op} value={op}>
                    {text[op]}
                  </option>
                ))}
              </select>
              {!isNull && (
                <input
                  aria-label={text.value}
                  type={type}
                  disabled={!column}
                  className="yable-input"
                  style={field}
                  value={child.value ?? ''}
                  onChange={(e) => replace({ ...child, value: e.target.value })}
                />
              )}
              <button type="button" className="yable-sidebar-action-btn" onClick={drop}>
                {text.removeCondition}
              </button>
            </div>
          )
        })}
        <div style={line}>
          <button
            type="button"
            className="yable-sidebar-action-btn"
            disabled={!first}
            onClick={() => first && append(condition(first))}
          >
            {text.addCondition}
          </button>
          <button
            type="button"
            className="yable-sidebar-action-btn"
            disabled={!first}
            onClick={() => append({ logic: 'and', children: [] })}
          >
            {text.addGroup}
          </button>
        </div>
      </fieldset>
    )
  }
  return (
    <div className={['yable-filter-builder', className].filter(Boolean).join(' ')}>
      {group(value, onChange, '')}
    </div>
  )
}
