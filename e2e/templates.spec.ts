import { expect, test, type Locator } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('invoice drill-down reconciles branch totals and exports all filtered invoices', async ({
  page,
}) => {
  await page.goto('/gallery/invoices')
  await expect(page.getByText('Net variance: $170')).toBeVisible()
  const customer = page.getByRole('button', { name: 'Quarry Press', exact: true })
  await customer.click()
  const vendor = page.getByRole('button', { name: 'Quarry Press / Mill Paper' })
  await vendor.click()
  await expect(page.getByRole('row').filter({ has: vendor })).toContainText('$120')
  await expect(page.getByRole('row').filter({ hasText: 'INV-904' })).toContainText('Rush delivery')
  await page.getByLabel('Customer', { exact: true }).selectOption('Quarry Press')
  await page.getByRole('button', { name: 'Differences only' }).click()
  await expect(page.getByText('Net variance: $80')).toBeVisible()
  await page.getByRole('button', { name: 'Save view' }).click()
  await page.reload()
  await expect(page.getByText('Net variance: $170')).toBeVisible()
  await page.getByRole('button', { name: 'Restore view' }).click()
  await expect(page.getByText('Net variance: $80')).toBeVisible()
  await expect(page.getByLabel('Customer', { exact: true })).toHaveValue('Quarry Press')
  await expect(customer).toHaveAttribute('aria-expanded', 'false')
  await expect(vendor).toHaveCount(0)
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export 2 invoices (CSV)' }).click()
  const csv = await readFile(await (await downloaded).path(), 'utf8')
  expect(csv.trim().split(/\r?\n/).slice(1)).toEqual([
    'INV-904,Quarry Press,Mill Paper,840,960,120,Rush delivery',
    'INV-906,Quarry Press,Cove Bindery,750,710,-40,Volume credit',
  ])
})

test('only approves eligible orders across pages and retries the individual failure', async ({
  page,
}) => {
  await page.goto('/gallery/orders')
  const select = (id: string) => page.getByLabel(`Select order ${id}`)
  await expect(select('4814')).toBeDisabled()
  await expect(select('4815')).toBeDisabled()
  await page.getByLabel('Owner for 4815').selectOption('Lee')
  await expect(select('4815')).toBeEnabled()
  await page.getByRole('button', { name: 'Select ready on page' }).click()
  await page.getByRole('button', { name: 'Next page' }).click()
  await select('4818').check()
  await page.getByRole('button', { name: 'Approve selected (5)' }).click()
  await expect(page.getByText(/4 approved\. Order 4813/)).toBeVisible()
  await expect(select('4818')).toBeDisabled()
  await page.getByRole('button', { name: 'Previous page' }).click()
  await expect(select('4813')).toBeChecked()
  await expect(page.getByText('Payment check timed out', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Approve selected (1)' }).click()
  await expect(select('4813')).toBeDisabled()
  await page.getByLabel('Approval status').selectOption('Approved')
  await page.getByPlaceholder('Order, customer or owner').fill('Quarry')
  await expect(select('4812')).toHaveCount(0)
  await expect(select('4813')).toBeVisible()
})

async function paste(target: Locator, text: string) {
  await target.focus()
  await target.evaluate((input, value) => {
    const event = new ClipboardEvent('paste', {
      clipboardData: new DataTransfer(),
      bubbles: true,
      cancelable: true,
    })
    // Firefox creates its own DataTransfer instead of reusing the constructor argument.
    event.clipboardData!.setData('text/plain', value)
    input.dispatchEvent(event)
  }, text)
}

test('previews typed ranges, undoes the entire paste and saves reviewed edits only', async ({
  page,
}) => {
  await page.goto('/gallery/budget')
  const start = page.getByLabel('Paper February')
  const end = page.getByLabel('Printing March')
  const dialog = page.getByRole('dialog')
  const actual = page.locator('tr[data-row-id="Paper"] td[data-column-id="actual"]')
  const variance = page.locator('tr[data-row-id="Paper"] td[data-column-id="variance"]')
  await expect(actual).toHaveText('$4,800')
  await expect(actual.locator('input')).toHaveCount(0)
  await paste(start, '4500\t5100\r\n3000\tbad')
  await expect(page.getByText(/Printing, March: enter whole dollars/)).toBeVisible()
  await expect(start).toHaveValue('5200')
  await paste(end, '4500\t5100')
  await expect(page.getByText(/rectangular range/)).toBeVisible()
  await paste(start, '4500\t5100\r\n3000\t3200')
  await expect(dialog.getByRole('listitem')).toHaveCount(4)
  await expect(start).toHaveValue('5200')
  await dialog.getByText('Apply paste').click()
  await expect(variance).toHaveText('-$600')
  await expect(end).toHaveValue('3200')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(start).toHaveValue('5200')
  await expect(end).toHaveValue('4100')
  await start.fill('2000')
  await start.press('Escape')
  await expect(start).toHaveValue('5200')
  await start.fill('4200')
  await start.press('Enter')
  await expect(variance).toHaveText('$100')
  await page.getByRole('button', { name: 'Review changes (1)' }).click()
  await expect(dialog).toContainText('Paper, February: $5,200 → $4,200')
  await dialog.getByText('Save forecast').click()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Review changes (0)' })).toBeDisabled()
  await expect(actual).toHaveText('$4,800')
})

test('mobile receiving preserves the count and focus on retry and filters saved differences', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/gallery/receiving')
  await expect(page.locator('article[data-row-id="Paper"]')).toBeVisible()
  const input = page.getByLabel('Cartons received: Paper')
  await input.fill('-1')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('button', { name: 'Save count: Paper' })).toBeDisabled()
  await input.fill('21')
  await input.press('Enter')
  await expect(page.getByText('Connection lost. Retry to save.')).toBeVisible()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('21')
  await page.getByRole('button', { name: 'Retry count: Paper' }).click()
  await expect(page.getByText('Saved: 3 short')).toBeVisible()
  await page.getByRole('button', { name: 'Discrepancies only (3)' }).click()
  await expect(page.locator('article[data-row-id]')).toHaveCount(3)
  await expect(page.getByLabel('Cartons received: Mailers')).toHaveCount(0)
})

test('audit log stays read-only and exports matching rows and visible columns only', async ({
  page,
}) => {
  await page.goto('/gallery/audit-log')
  await page.getByLabel('From', { exact: true }).fill('2026-12-31')
  await page.getByLabel('Through', { exact: true }).fill('2026-12-30')
  await expect(page.getByText('The end date must be on or after the start date.')).toBeVisible()
  await page.getByLabel('From', { exact: true }).fill('2026-12-30')
  await page.getByLabel('Result', { exact: true }).selectOption('Rejected')
  await page.getByRole('button', { name: 'Show actor' }).click()
  const cell = page.locator('td[data-column-id="order"]')
  await expect(cell).toHaveText('4813')
  await cell.dblclick()
  await cell.press('F2')
  await expect(page.getByRole('grid').locator('input')).toHaveCount(0)
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CSV (1 row)' }).click()
  const csv = await readFile(await (await downloaded).path(), 'utf8')
  expect(csv.trim().split(/\r?\n/)).toEqual([
    'Time (UTC),Order,Field,Before,Requested,Result',
    '2026-12-30 23:59,4813,Status,Held,Approved,Rejected',
  ])
})
