import { expect, it, vi } from 'vitest'
import { createCommitCoordinator, type CoordinatorOptions } from '../commits/coordinator'
import { emptyCommitsSlice, type CommitsSlice } from '../commits/types'
import { CommitError } from '../commits/CommitError'

function setup(options: CoordinatorOptions) {
  const history: CommitsSlice[] = [emptyCommitsSlice()]
  const coordinator = createCommitCoordinator(
    {
      getSlice: () => history[history.length - 1]!,
      setSlice: (next) => {
        history.push(next)
      },
      getSavedValue: () => 'saved',
      getRow: () => ({}),
      rowExists: () => true,
    },
    options,
  )
  return { coordinator, history }
}

const patch = (rowId: string, columnId: string) => ({
  rowId,
  columnId,
  previousValue: 'saved',
  value: 'edited',
})

it('checks for an empty row once per batch phase, never once per removed cell', async () => {
  const { coordinator, history } = setup({ onCommit: () => {} })
  const patches = Array.from({ length: 256 }, (_, index) => patch('wide', 'col' + index))
  let enumerations = 0
  const keys = Object.keys
  const spy = vi.spyOn(Object, 'keys').mockImplementation((value) => {
    if (Object.hasOwn(value, 'col255')) enumerations++
    return keys(value)
  })
  try {
    await coordinator.dispatch(patches)
  } finally {
    spy.mockRestore()
  }
  expect(enumerations).toBeLessThanOrEqual(2)
  expect(history).toHaveLength(3)
  expect(Object.keys(history[1]!.cells.wide!)).toHaveLength(256)
  expect(history[2]!.cells).toEqual({})
})

it('preserves untouched row references and safely handles object property names', async () => {
  const { coordinator, history } = setup({
    onCommit: () => {
      throw new CommitError({
        ['__proto__']: { constructor: 'failed' },
        stable: { x: 'unrelated' },
      })
    },
  })
  await coordinator.dispatch([patch('stable', 'x')])
  const stable = history.at(-1)!.cells.stable
  await coordinator.dispatch([
    patch('__proto__', 'constructor'),
    patch('__proto__', '__proto__'),
    patch('toString', 'valueOf'),
  ])
  expect(history.at(-1)!.cells.stable).toBe(stable)
  expect(coordinator.getCellStatus('__proto__', 'constructor')).toBe('error')
  expect(coordinator.getRecord('__proto__', '__proto__')).toBeUndefined()
  expect(coordinator.getRecord('toString', 'valueOf')).toBeUndefined()
  coordinator.dismiss('__proto__', 'constructor')
  expect(coordinator.getRecord('__proto__', 'constructor')).toBeUndefined()
  expect(history.at(-1)!.cells.stable).toBe(stable)
})

it('dismissAll clears normalized shadows even when no pending commits remain', async () => {
  const { coordinator } = setup({ onCommit: () => ({ resolved: { r: { name: 'normalized' } } }) })
  await coordinator.dispatch([patch('r', 'name')])
  expect(coordinator.getRenderValue('r', 'name')).toBe('normalized')
  coordinator.dismissAll()
  expect(coordinator.getRenderValue('r', 'name')).toBe('saved')
})

it('publishes one immutable conflict snapshot for repeated identical refreshes', async () => {
  const { coordinator, history } = setup({
    onCommit: () => {
      throw new Error('offline')
    },
  })
  await coordinator.dispatch([{ ...patch('r', 'name'), previousValue: 'prior' }])
  const failed = history.at(-1)!
  coordinator.runConflictDetection()
  const conflict = history.at(-1)!
  coordinator.runConflictDetection()
  expect(history).toHaveLength(4)
  expect(history.at(-1)).toBe(conflict)
  expect(failed.cells.r!.name!.status).toBe('error')
  expect(conflict.cells.r!.name!).toMatchObject({ status: 'conflict', conflictWith: 'saved' })
})

it('does not overwrite a new dispatch from an abort listener', async () => {
  let resend: Promise<void> | undefined
  const { coordinator, history } = setup({
    onCommit: async ([cell]) => {
      if (cell!.columnId === 'first') {
        await new Promise<void>((resolve) =>
          cell!.signal.addEventListener('abort', () => {
            resend = coordinator.dispatch([patch('r', 'second')])
            resolve()
          }),
        )
      } else throw new Error('retry this')
    },
  })
  const original = coordinator.dispatch([patch('r', 'first')])
  coordinator.dismissAll()
  await Promise.all([original, resend])
  expect(history[1]!.cells.r!.first!.status).toBe('pending')
  expect(coordinator.getCellStatus('r', 'second')).toBe('error')
})
