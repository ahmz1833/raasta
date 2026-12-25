import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('edit and reopen offline, import and export Persian Markdown', async ({ page, context }) => {
  await page.goto('/')
  const title = page.getByLabel('Note title', { exact: true })
  await title.fill('First')
  const body = page.locator('.ProseMirror').first()
  await body.click()
  await page.keyboard.type('Here is my note')
  await expect(page.getByText('Saved locally')).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.reload()
  await expect(title).toHaveValue('First')
  await expect(body).toContainText('Here is my note')
  await page.getByText('New note').click()
  await expect(title).toHaveValue('')
  await title.fill('Second')
  await page.getByRole('navigation').getByText('First').click()
  await expect(title).toHaveValue('First')
  await expect(page.getByRole('navigation')).toContainText('Second')
  const md = '# سلام\n\nمی‌روم'
  await page
    .locator('aside input[type=file]')
    .setInputFiles({ name: 'Test.md', mimeType: 'text/markdown', buffer: Buffer.from(md) })
  await expect(title).toHaveValue('Test')
  const event = page.waitForEvent('download')
  await page.getByLabel('Export Markdown').click()
  expect(await readFile(await (await event).path(), 'utf8')).toBe(md)
})

test('protects competing edits in two tabs', async ({ page, context }) => {
  await page.goto('/')
  await page.getByLabel('Note title').waitFor()
  const other = await context.newPage()
  await other.goto('/')
  await other.getByLabel('Note title').fill('Saved elsewhere')
  await expect(other.getByText('Saved locally')).toBeVisible()
  await page.getByLabel('Note title').fill('Local copy')
  await expect(page.getByRole('alert')).toContainText('another tab')
  await page.reload()
  await expect(page.getByLabel('Note title')).toHaveValue('Saved elsewhere')
})

test('mobile drawer, search and delete the last note', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await page.goto('/')
  const title = page.getByLabel('Note title')
  await title.fill('Shopping')
  await expect(page.getByText('Saved locally')).toBeVisible()
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375)
  await page.getByLabel('Toggle notes').click()
  await page.getByPlaceholder('Search notes').fill('abc')
  await expect(page.getByText('No matching notes')).toBeVisible()
  await page.getByPlaceholder('Search notes').fill('shop')
  await page.getByRole('navigation').getByText('Shopping').click()
  await page.getByRole('button', { name: 'Delete note', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(title).toHaveValue('')
  await page.reload()
  await expect(title).toHaveValue('')
})

test('upgrade old notes, organize and read offline without losing the draft', async ({
  page,
  context,
}) => {
  await page.goto('/mark.svg')
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('raasta-notes', 10)
        request.onupgradeneeded = () => {
          const store = request.result.createObjectStore('notes', { keyPath: 'id' })
          store.createIndex('updatedAt', 'updatedAt')
          store.add({
            id: 'legacy',
            title: 'Original',
            content: '**سلام**',
            createdAt: 1,
            updatedAt: 1,
            revision: 1,
          })
        }
        request.onsuccess = () => {
          request.result.close()
          resolve()
        }
        request.onerror = () => reject(request.error)
      }),
  )
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(page.getByLabel('Note title')).toHaveValue('Original')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await button('New folder').click()
  await page.getByLabel('Folder name').fill('Work')
  await page.getByLabel('Folder name').press('Enter')
  await expect(button('Work')).toBeVisible()
  await page.getByLabel('Move to folder').click()
  await page.getByRole('option', { name: 'Work' }).click()
  await page.getByLabel('Add tag').fill('#Daily')
  await page.getByLabel('Add tag').press('Enter')
  const tagsToggle = page.getByRole('button', { name: /Tags/i })
  await expect(tagsToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(button('#daily')).toBeHidden()
  await tagsToggle.click()
  await expect(tagsToggle).toHaveAttribute('aria-expanded', 'true')
  await button('#daily').click()
  await expect(page.getByRole('navigation')).toContainText('Original')
  await button('New note').click()
  await expect(page.getByLabel('Note title')).toHaveValue('')
  await expect(button('Remove tag daily')).toBeVisible()
  await expect(page.getByLabel('Move to folder')).toHaveText('Work')
  await page.getByRole('navigation').getByText('Original').click()
  await page.getByLabel('Note title').fill('Journal')
  await button('Reading view').click()
  await expect(page.locator('article strong')).toHaveText('سلام')
  await expect(page.locator('[contenteditable=true]:visible')).toHaveCount(0)
  await button('Edit note').click()
  await expect(page.getByText('Saved locally')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Note title')).toHaveValue('Journal')
  await button('Work').hover()
  await button('Work').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.getByLabel('Folder name').fill('Office')
  await page.getByLabel('Folder name').press('Enter')
  await button('Office').hover()
  await button('Office').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete folder' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByLabel('Move to folder')).toContainText('Unfiled')
  await button('Remove tag daily').click()
  await page.getByRole('button', { name: /Tags/i }).click()
  await button('#daily').click()
  await expect(page.getByRole('navigation')).not.toContainText('Journal')
})
