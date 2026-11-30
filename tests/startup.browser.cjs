const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')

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
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    })
    const errors = [],
      requestedLayers = []
    await page.addInitScript(() => {
      localStorage.setItem('globalwatch.monitoring.earthquakes', 'false')
      localStorage.setItem('globalwatch.monitoring.hazards', 'false')
    })
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('request', (request) => {
      if (request.url().endsWith('.geojson'))
        requestedLayers.push(request.url())
    })
    await page.addInitScript(() => {
      window.renderClears = 0
      for (const Context of [
        window.WebGLRenderingContext,
        window.WebGL2RenderingContext,
      ]) {
        if (!Context) continue
        const original = Context.prototype.clear
        Context.prototype.clear = function (...args) {
          window.renderClears++
          window.lastRenderClear = performance.now()
          return original.apply(this, args)
        }
      }
    })
    let release
    const delayed = new Promise((resolve) => {
      release = resolve
    })
    await page.route(
      /\/assets\/MapViewport-[^/]+\.js$|\/src\/components\/MapViewport\.tsx/,
      async (route) => {
        await delayed
        await route.continue()
      },
    )
    await page.route(
      /^https:\/\/(tile\.openstreetmap\.org|services\.arcgisonline\.com|elevation3d\.arcgis\.com|geo\.vliz\.be)\//,
      (route) => route.abort(),
    )
    const started = Date.now()
    await page.goto(
      process.env.GLOBALWATCH_TEST_URL ?? 'http://127.0.0.1:5175/',
      { waitUntil: 'domcontentloaded' },
    )
    await page.getByLabel('Find a place or coordinates').fill('MNL')
    await page.getByRole('button', { name: /Ninoy Aquino/ }).waitFor()
    console.log(
      `Controls and IATA search ready while renderer is delayed: ${Date.now() - started} ms`,
    )
    assert.equal(
      requestedLayers.length,
      0,
      'Search must not download full geographic layers',
    )
    assert.equal(await page.locator('.viewport canvas').count(), 0)
    await page.getByRole('button', { name: /Ninoy Aquino/ }).click()
    release()
    await page.locator('.viewport canvas').waitFor({ timeout: 30000 })
    await page
      .locator('.source-item')
      .filter({ hasText: 'Bundled Earth basemap' })
      .locator('.source-state.ready')
      .waitFor({ state: 'attached' })
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('.source-state')].filter(
          (node) => node.textContent === 'Reference loaded',
        ).length === 2,
    )
    assert.equal(
      requestedLayers.some((url) => /airports|ports/.test(url)),
      false,
      'Optional layers should remain unloaded',
    )
    await page.waitForFunction(
      () =>
        window.lastRenderClear &&
        performance.now() - window.lastRenderClear > 1200,
      { timeout: 30000 },
    )
    const before = await page.evaluate(() => window.renderClears)
    await page.waitForTimeout(1000)
    const clears = (await page.evaluate(() => window.renderClears)) - before
    assert.ok(
      clears <= 4,
      `Idle map kept rendering (${clears} WebGL clears in one second)`,
    )
    console.log(
      `PASS local Earth without online tiles; idle WebGL clears in one second: ${clears}`,
    )
    fs.mkdirSync('node_modules/.verification', { recursive: true })
    await page.screenshot({
      path: 'node_modules/.verification/startup-local-earth.png',
    })
    assert.deepEqual(errors, [])
    console.log(
      'PASS delayed renderer does not block controls, queued navigation, lazy layers, zero page errors',
    )
  } finally {
    await browser.close()
  }
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
