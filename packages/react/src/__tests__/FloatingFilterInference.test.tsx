import { render } from '@testing-library/react'
import { createTable } from '@zvndev/yable-core'
import { expect, it, vi } from 'vitest'
import { FloatingFilter } from '../components/FloatingFilter'

it('skips facet reads for disabled controls and bounds automatic filter inference', () => {
  const table = createTable({
    data: [{ id: 'a', label: 'Alpha' }],
    columns: [{ accessorKey: 'id', enableColumnFilter: false }, { accessorKey: 'label' }],
  })
  const id = table.getColumn('id')!
  const label = table.getColumn('label')!
  const disabled = vi.spyOn(id, 'getFacetedUniqueValues')
  const sample = vi.spyOn(label, 'getFacetedUniqueValues').mockReturnValue(new Map())
  const { rerender } = render(<FloatingFilter column={id} />)
  expect(disabled).not.toHaveBeenCalled()
  rerender(<FloatingFilter column={label} />)
  expect(sample).toHaveBeenCalledWith(13)
})
