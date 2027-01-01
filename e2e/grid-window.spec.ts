import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/grid-window')
  await expect(
    page.getByRole('grid', { name: 'Wide grid' }).getByRole('gridcell').first(),
  ).toBeVisible()
})

test('RTL navigation mounts both axes, focuses the destination and lets Tab leave', async ({
  page,
}) => {
  const grid = page.getByRole('grid', { name: 'Wide grid' })
  const first = grid.getByRole('gridcell', { name: 'Item 1:1', exact: true })
  await first.click()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByLabel('Before grid')).toBeFocused()

  await grid.locator('.yable-horizontal-scroll-container').evaluate((el) => {
    el.scrollLeft = -1100
  })
  const middle = grid.getByRole('gridcell', { name: 'Item 1:12', exact: true })
  await expect(middle).toBeInViewport()
  await middle.click()
  await expect(middle).toHaveAttribute('aria-colindex', '12')
  await page.keyboard.press('End')
  await expect(grid.getByRole('gridcell', { name: 'Item 1:25' })).toBeFocused()
  await page.keyboard.press('Control+Home')
  await expect(first).toBeFocused()
  await page.keyboard.press('Control+End')
  const last = grid.getByRole('gridcell', { name: 'Item 200:25' })
  await expect(last).toBeFocused()
  await expect(last).toBeInViewport()
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('After grid')).toBeFocused()
})

test('empty virtual grids keep the filter usable and the footer mounted', async ({ page }) => {
  const grid = page.getByRole('grid', { name: 'Items' })
  const filter = grid.getByLabel('Filter Name')
  await filter.fill('no matches')
  await expect(grid).toHaveAttribute('aria-rowcount', '0')
  await expect(grid.locator('tfoot')).toHaveText('Items')
  await filter.click()
  await filter.clear()
  const button = grid.getByRole('button', { name: 'Open Item 1', exact: true })
  await button.focus()
  await page.keyboard.press('ArrowDown')
  await expect(button).toBeFocused()
})

test('pointer cancellation clears an active drag without committing its order', async ({
  page,
}) => {
  const grid = page.getByRole('grid', { name: 'Items' })
  const headers = grid.locator('th[data-column-id]')
  const handle = headers.first().locator('.yable-th-content')
  await handle.scrollIntoViewIfNeeded()
  const box = await handle.boundingBox()
  if (!box) throw new Error('Missing reorder handle')
  // Track the real mouse pointer; only the platform cancellation is synthetic.
  await handle.evaluate((el) =>
    el.addEventListener(
      'pointerdown',
      (event) => {
        el.setAttribute('data-drag-id', String((event as PointerEvent).pointerId))
      },
      { once: true },
    ),
  )
  await page.mouse.move(box.x + 10, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 330, box.y + box.height / 2, { steps: 6 })
  const ghost = page.locator('.yable-col-drag-ghost')
  await expect(ghost).toBeVisible()
  await handle.dispatchEvent('pointercancel', {
    pointerId: Number(await handle.getAttribute('data-drag-id')),
  })
  await expect(ghost).toHaveCount(0)
  await page.mouse.up()
  await expect(headers.first()).toHaveAttribute('data-column-id', 'name')
})

test.describe('touch cards', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('taps through bounded pages and preserves the logical row offset', async ({ page }) => {
    const grid = page.getByRole('grid', { name: 'Items' })
    const cards = grid.locator('article')
    await expect(cards).toHaveCount(25)
    const pager = grid.getByRole('navigation', { name: 'Card pagination' })
    await pager.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await expect(pager).toBeInViewport({ ratio: 1 })
    await pager.getByRole('button', { name: 'Next page' }).tap()
    await expect(cards.first()).toHaveAttribute('data-row-index', '25')
    await expect(cards.first()).toContainText('Item 26')
    await pager.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await expect(pager).toBeInViewport({ ratio: 1 })
    await pager.getByRole('button', { name: 'Previous page' }).tap()
    await expect(cards.first()).toHaveAttribute('data-row-index', '0')
  })
})
