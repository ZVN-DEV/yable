# Async commits

Use `onCommit` to save cell changes and keep rejected values visible. Your app owns the saved rows. Yable tracks drafts and requests by row ID and column ID.

## Save edits to an API

```tsx
import { useTable, Table } from '@zvndev/yable-react'
import type { CellPatch } from '@zvndev/yable-core'

function MyTable() {
  const onCommit = async (patches: CellPatch<Row>[]) => {
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        patches.map(({ rowId, columnId, value }) => ({ rowId, columnId, value })),
      ),
    })
    if (!res.ok) throw new Error('Save failed')
    // Update the rows passed to useTable before this promise resolves.
  }

  const table = useTable({
    data,
    columns,
    enableCellEditing: true,
    onCommit,
    getRowId: (row) => row.id,
  })

  return <Table table={table} />
}
```

Use stable row IDs so sorting and filtering don't change the destination of an edit. Authorize every patch on the server and validate the submitted fields.

## What gets rendered for each status

- **idle** — saved value, no decoration
- **pending** — pending value with reduced opacity + progress cursor
- **error** — pending value with red border, retry icon, dismiss icon
- **conflict** — pending value with orange border, "keep mine" / "accept theirs" buttons

## Per-cell error precision

If your API returns per-field validation errors, throw a `CommitError`:

```tsx
import { CommitError } from '@zvndev/yable-core'

const onCommit = async (patches) => {
  const res = await fetch('/api/save', { ... })
  if (!res.ok) {
    const body = await res.json()
    // body.errors looks like: { row1: { email: 'must be unique' } }
    throw new CommitError(body.errors)
  }
}
```

Cells listed in the error map go to `error`. Cells in the same batch but NOT in the error map are treated as successful.

## Review changes before saving

Enter and blur accept a draft. Escape restores the draft from when the editor opened, even if that draft already differed from the saved value. With `autoCommit: false`, accepting a cell or row doesn't call your save handler.

`table.commit()` rechecks validation and permissions, then submits the current drafts. Later edits stay in the buffer while that request runs. Use `table.getValidationErrors()` to explain blocked changes and `table.discardAllPending()` to abandon drafts. Discarding drafts doesn't cancel requests already in flight.

If you want a "Save all" button instead of saving on Enter, set `autoCommit: false` and call `table.commit()` from your button handler:

```tsx
const table = useTable({
  data,
  columns,
  enableCellEditing: true,
  autoCommit: false,
  onCommit,
})

return (
  <>
    <button onClick={() => table.commit()}>Save all</button>
    <Table table={table} />
  </>
)
```

## Per-column override

Some columns need their own handler (file uploads, bespoke endpoints):

```tsx
helper.accessor('avatar', {
  header: 'Avatar',
  editable: true,
  commit: async (patch) => {
    const url = await uploadFile(patch.value)
    // ... persist
  },
})
```

A column’s `commit` receives one `CellPatch`, even during a bulk save. The table’s `onCommit` receives the remaining patches as an array. A synchronous `editConfig.commit(row, value)` hook runs before dispatch. If it throws, Yable restores the submitted drafts.

## Keep saved data in sync

Update your application’s data after the server accepts a change. Yable does not mutate the rows you pass to `useTable`. If the server normalizes a value, return `{ resolved: { [rowId]: { [columnId]: value } } }` to display it until your next data refresh.

Each patch includes an `AbortSignal`. A newer save to the same cell cancels the older signal. A response that arrives out of order cannot replace a more recent value or error. For batched requests, a single canceled cell need not cancel unrelated cells.

Use `editConfig.validate` for synchronous feedback. A validation failure leaves the draft in place without making a request. Recheck the value and write permissions on the server.

## Recover from errors

- **Retry**: `table.retryCommit(rowId, columnId)` checks current edit permissions and validation before retrying.
- **Dismiss**: `table.dismissCommit(rowId, columnId)` clears the failed or conflicting change.
- **Refresh**: if the saved value now matches the attempted edit, the error clears. If another value replaces the original, Yable reports a conflict.

When `rowCommitRetryMode` is `'batch'`, retrying a failed field retries its row’s batch. Otherwise only the failed field is retried.
