const fs = require('node:fs')
fs.mkdirSync('node_modules/.verification', { recursive: true })
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
;(async () => {
  const browser = await chromium.launch({
    executablePath:
      process.env.GLOBALWATCH_BROWSER_PATH ??
      (process.platform === 'win32'
        ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
        : undefined),
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-webgl'],
  })
  const errors = []
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    })
    const page = await context.newPage()
    await page.addInitScript(() => {
      localStorage.setItem('globalwatch.monitoring.earthquakes', 'false')
      localStorage.setItem('globalwatch.monitoring.hazards', 'false')
    })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(
      process.env.GLOBALWATCH_TEST_URL ?? 'http://127.0.0.1:5175/',
      { waitUntil: 'domcontentloaded', timeout: 60000 },
    )
    await page.getByLabel('Find a place or coordinates').fill('Manila')
    await page
      .getByRole('button', { name: /Manila/ })
      .first()
      .waitFor({ timeout: 60000 })
    assert.equal(
      await page.getByRole('button', { name: /HOLD|RUN|SAVE/ }).count(),
      0,
    )
    assert.equal(
      await page.locator('[aria-label="Reference time"] time').count(),
      2,
    )
    console.log('PASS real clocks and no game controls')
    await page
      .getByRole('button', { name: /Manila/ })
      .first()
      .click()
    await page.waitForTimeout(1500)
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('.source-state')].filter(
          (node) => node.textContent === 'Reference loaded',
        ).length === 2,
    )
    await page.screenshot({
      path: 'node_modules/.verification/foundation-desktop.png',
    })
    const seed = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const r = indexedDB.open('globalwatch-reference-cache')
          r.onerror = () => reject(r.error)
          r.onsuccess = () => {
            const db = r.result
            const tx = db.transaction('references', 'readwrite')
            const store = tx.objectStore('references')
            const q = store.getAll()
            q.onsuccess = () => {
              for (const e of q.result) {
                e.retrievedAt = 0
                store.put(e)
              }
            }
            tx.oncomplete = () => {
              db.close()
              resolve(q.result.length)
            }
          }
        }),
    )
    assert.equal(seed, 2)
    console.log('PASS IndexedDB reference writes')
    await context.route('**/data/render/*.geojson', (route) =>
      route.fulfill({ status: 503, body: 'offline test' }),
    )
    const cached = await context.newPage()
    cached.on('pageerror', (e) => errors.push(e.message))
    await cached.goto(
      process.env.GLOBALWATCH_TEST_URL ?? 'http://127.0.0.1:5175/',
      { waitUntil: 'domcontentloaded', timeout: 60000 },
    )
    await cached.getByLabel('Find a place or coordinates').fill('Manila')
    await cached
      .getByRole('button', { name: /Manila/ })
      .first()
      .waitFor({ timeout: 60000 })
    await cached.waitForFunction(
      () => document.querySelectorAll('.source-state.cached').length === 2,
    )
    await cached.getByRole('tab', { name: 'Sources', exact: true }).click()
    await cached
      .locator('.source-item')
      .filter({ hasText: 'Countries' })
      .locator('summary')
      .click()
    await cached
      .getByText('Stale cached reference; source request failed.', {
        exact: false,
      })
      .first()
      .waitFor()
    await cached
      .locator('.source-item')
      .filter({ hasText: 'Countries' })
      .getByText('Observation time: not provided')
      .waitFor()
    console.log(
      'PASS stale-cache fallback is labelled with source and unknown observation date',
    )
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(500)
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    )
    const v = await page.locator('.viewport').boundingBox(),
      panel = await page.locator('.side-panel').boundingBox()
    assert.ok(v.height > 200 && panel.y >= v.y + v.height - 2)
    await page.screenshot({
      path: 'node_modules/.verification/foundation-mobile.png',
    })
    console.log('PASS mobile map and panel layout')
    assert.deepEqual(errors, [])
    console.log('PASS zero page errors')
  } finally {
    console.log('page errors', errors)
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
