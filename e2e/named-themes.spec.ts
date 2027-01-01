import { expect, test } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

const directory = join(process.cwd(), 'packages/themes/src/themes')
const themes = readdirSync(directory).filter((file) => file.endsWith('.css'))

test('named palettes follow the nearest explicit scheme before the OS', async ({ page }) => {
  await page.addStyleTag({ path: join(directory, '../tokens.css') })
  for (const file of themes) {
    await page.addStyleTag({ path: join(directory, file) })
  }
  for (const file of themes) {
    const name = file.slice(0, -4)
    for (const selector of [`class="yable-theme-${name}"`, `class="yable" data-theme="${name}"`]) {
      await page.locator('body').evaluate((body, attrs) => {
        body.innerHTML = `
          <div ${attrs}></div>
          <section data-yable-theme="light">
            <div ${attrs}></div>
            <section data-yable-theme="dark"><div ${attrs}></div></section>
            <div ${attrs} data-yable-theme="dark"></div>
          </section>
          <section data-yable-theme="dark">
            <div ${attrs}></div>
            <section data-yable-theme="light"><div ${attrs}></div></section>
            <div ${attrs} data-yable-theme="light"></div>
          </section>`
      }, selector)
      const palette = async (colorScheme: 'light' | 'dark') => {
        await page.emulateMedia({ colorScheme })
        await page.waitForFunction(
          (scheme) => matchMedia(`(prefers-color-scheme: ${scheme})`).matches,
          colorScheme,
        )
        return page
          .locator('div')
          .evaluateAll((cells) =>
            cells.map((cell) => getComputedStyle(cell).getPropertyValue('--yable-bg').trim()),
          )
      }
      const lightOS = await palette('light')
      const darkOS = await palette('dark')
      const light = lightOS[0]
      const dark = darkOS[0]
      expect(light, selector).not.toEqual(dark)
      const pinned = [light, dark, dark, dark, light, light]
      expect(lightOS.slice(1), selector).toEqual(pinned)
      expect(darkOS.slice(1), selector).toEqual(pinned)
    }
  }
})
