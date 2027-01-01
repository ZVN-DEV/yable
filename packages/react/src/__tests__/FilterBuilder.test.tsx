import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { FilterGroup } from '@zvndev/yable-core'
import { FilterBuilder } from '../components/FilterBuilder'

const columns = [
  { id: 'owner', label: 'Owner' },
  { id: 'due', label: 'Due date', type: 'date' as const },
  { id: 'total', label: 'Total', type: 'number' as const },
]

it('edits nested groups, date and null operators through labelled controls', () => {
  const changed = vi.fn()
  function Example() {
    const [value, setValue] = useState<FilterGroup>({ logic: 'and', children: [] })
    return (
      <FilterBuilder
        columns={columns}
        value={value}
        onChange={(next) => {
          changed(next)
          setValue(next)
        }}
      />
    )
  }
  render(<Example />)
  fireEvent.click(screen.getByRole('button', { name: 'Add group' }))
  const child = within(screen.getByRole('group', { name: 'Group 1' }))
  fireEvent.change(child.getByLabelText('Match'), { target: { value: 'or' } })
  fireEvent.click(child.getByRole('button', { name: 'Add condition' }))
  fireEvent.change(child.getByLabelText('Column'), { target: { value: 'due' } })
  fireEvent.change(child.getByLabelText('Operator'), { target: { value: 'before' } })
  const date = child.getByLabelText('Value')
  expect(date.getAttribute('type')).toBe('date')
  fireEvent.change(date, { target: { value: '2026-05-01' } })
  expect(changed).toHaveBeenLastCalledWith({
    logic: 'and',
    children: [
      { logic: 'or', children: [{ columnId: 'due', operator: 'before', value: '2026-05-01' }] },
    ],
  })
  fireEvent.change(child.getByLabelText('Operator'), { target: { value: 'isNull' } })
  expect(child.queryByLabelText('Value')).toBeNull()
  expect(changed).toHaveBeenLastCalledWith({
    logic: 'and',
    children: [{ logic: 'or', children: [{ columnId: 'due', operator: 'isNull' }] }],
  })
  fireEvent.click(child.getByRole('button', { name: 'Remove group' }))
  expect(changed).toHaveBeenLastCalledWith({ logic: 'and', children: [] })
})

it('marks removed fields for repair, localizes labels and resets incompatible operators', () => {
  const onChange = vi.fn()
  render(
    <FilterBuilder
      columns={columns}
      labels={{ column: 'Field', removeCondition: 'Delete rule' }}
      onChange={onChange}
      value={{ logic: 'or', children: [{ columnId: 'old', operator: 'contains', value: 'x' }] }}
    />,
  )
  expect(screen.getByLabelText('Field').getAttribute('aria-invalid')).toBe('true')
  fireEvent.change(screen.getByLabelText('Field'), { target: { value: 'total' } })
  expect(onChange).toHaveBeenCalledWith({
    logic: 'or',
    children: [{ columnId: 'total', operator: 'equals', value: '' }],
  })
  fireEvent.click(screen.getByRole('button', { name: 'Delete rule' }))
  expect(onChange).toHaveBeenLastCalledWith({ logic: 'or', children: [] })
})
