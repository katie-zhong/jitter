import { expect, test, type Page } from '@playwright/test'

const lines = (page: Page) => page.locator('[data-jitter=text] > div')
const stage = (page: Page) => page.getByRole('main', { name: 'Page' })
const insert = (page: Page, name: string) =>
  page.getByRole('region', { name: 'Insert' }).getByRole('button', { name: new RegExp(name) })

/** Builds a transparent PNG (a disc on a clear background) in the page and drops it on the stage. */
async function dropTransparentPng(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.evaluate(async ({ x, y }) => {
    const c = Object.assign(document.createElement('canvas'), { width: 300, height: 300 })
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#2a7f9e'
    ctx.beginPath()
    ctx.arc(150, 150, 150, 0, Math.PI * 2)
    ctx.fill()
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
    const dt = new DataTransfer()
    dt.items.add(new File([blob], 'disc.png', { type: 'image/png' }))
    const main = document.querySelector('main[aria-label="Page"]')!
    main.dispatchEvent(
      new DragEvent('drop', {
        dataTransfer: dt,
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, at)
}

test.beforeEach(async ({ page }) => {
  // Start every test from a clean browser profile state.
  await page.goto('/editor')
  await page.evaluate(() => indexedDB.deleteDatabase('jitter'))
  await page.reload()
  await expect(lines(page).first()).toBeVisible()
})

test('loads the editorial template and lays it out with Pretext', async ({ page }) => {
  expect(await lines(page).count()).toBeGreaterThan(50)
  await expect(page.getByRole('list', { name: 'Layers' }).getByText('Red orb')).toBeVisible()
})

test('drag a text block in, then edit its story', async ({ page }) => {
  const before = await page.getByRole('list', { name: 'Layers' }).getByRole('listitem').count()
  await insert(page, 'Text block').dragTo(stage(page), { targetPosition: { x: 420, y: 700 } })
  await expect(page.getByRole('list', { name: 'Layers' }).getByRole('listitem')).toHaveCount(
    before + 1,
  )
  const story = page.getByLabel('Story (blank line = new paragraph)')
  await story.fill('Zebras wander quietly across the very first line of a brand new block.')
  await expect(lines(page).filter({ hasText: 'Zebras' })).toHaveCount(1)
})

test('a dropped transparent PNG wraps text along its outline', async ({ page }) => {
  await dropTransparentPng(page, { x: 640, y: 450 })
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await expect(inspector.getByText('has transparency')).toBeVisible()
  await expect(inspector.getByLabel('Wrap along')).toHaveValue('alpha')

  const img = page.locator('[data-jitter=images] img').last()
  await expect(img).toBeVisible()
  const box = (await img.boundingBox())!
  // The disc's inscribed square must stay clear of text; the transparent corners may hold text.
  const r = box.width / 2
  const half = r / Math.SQRT2
  const cx = box.x + r
  const cy = box.y + box.height / 2
  const rects = await lines(page).evaluateAll((els) =>
    els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect),
  )
  for (const l of rects) {
    const overlaps =
      l.right > cx - half && l.left < cx + half && l.bottom > cy - half && l.top < cy + half
    expect(overlaps).toBe(false)
  }
})

test('drag moves the selection and the text reflows', async ({ page }) => {
  await page.getByRole('list', { name: 'Layers' }).getByText('Red orb').click()
  const before = await lines(page).allTextContents()
  const x = await page.getByLabel('X', { exact: true }).inputValue()
  const sel = page.locator('[data-jitter-selection]')
  const b = (await sel.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2 + 160, b.y + b.height / 2 + 40, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByLabel('X', { exact: true })).not.toHaveValue(x)
  expect(await lines(page).allTextContents()).not.toEqual(before)
})

test('edits at the phone breakpoint become overrides, the base keeps its value', async ({
  page,
}) => {
  await page.getByRole('list', { name: 'Layers' }).getByText('Red orb').click()
  await page.getByRole('tab', { name: 'Phone' }).click()
  await expect(page.getByText('overrides', { exact: false }).first()).toBeVisible()
  const fill = page.getByLabel('Fill hex')
  await fill.fill('#000000')
  await expect(page.getByRole('button', { name: 'reset' }).first()).toBeVisible()
  await page.getByRole('tab', { name: 'Desktop' }).click()
  await expect(page.getByLabel('Fill hex')).toHaveValue('#e4572e')
})

test('changes persist across a reload', async ({ page }) => {
  await insert(page, 'Headline').click()
  await expect(page.getByText('Saved in this browser')).toBeVisible()
  await page.waitForTimeout(800)
  await page.reload()
  await expect(lines(page).first()).toBeVisible()
  await expect(page.getByRole('list', { name: 'Layers' }).getByText('Headline')).toHaveCount(2)
})

test('starter templates load, including images wrapped by their outline', async ({ page }) => {
  page.on('dialog', (d) => void d.accept())
  await page.getByLabel('New from template').selectOption('image-wrap')
  await expect(page.locator('[data-jitter=images] img')).toHaveCount(2)
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Image-wrap poster')
  expect(await lines(page).count()).toBeGreaterThan(30)
})
