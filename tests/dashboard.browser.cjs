const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')

// Synthetic, explicitly labelled records are confined to this intercepted test.
const now = Date.now()
const makeReport = (id, longitude, latitude, place) => ({
  type: 'Feature',
  id,
  geometry: { type: 'Point', coordinates: [longitude, latitude, 10.5] },
  properties: {
    mag: 4.1,
    place: `TEST ONLY — ${place}`,
    time: now - 15 * 60_000,
    updated: now - 5 * 60_000,
    status: 'automatic',
    type: 'earthquake',
    url: `https://earthquake.usgs.gov/earthquakes/eventpage/${id}`,
  },
})
const features = [
  makeReport('test-ph', 121, 14.6, 'Philippines report'),
  makeReport('test-jp', 140, 35, 'Japan report'),
  makeReport('test-fj', 179, -17, 'Fiji report'),
]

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
  let release
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    })
    const errors = []
    await page.addInitScript(() => {
      localStorage.setItem('globalwatch.monitoring.earthquakes', 'false')
      localStorage.setItem('globalwatch.monitoring.hazards', 'false')
    })
    page.on('pageerror', (error) => errors.push(error.message))
    // Feed/state and map-selection checks must not depend on remote basemap latency.
    await page.route(
      /^https:\/\/(tile\.openstreetmap\.org|services\.arcgisonline\.com|elevation3d\.arcgis\.com|geo\.vliz\.be)\//,
      (route) => route.abort(),
    )
    let mode = 'success',
      requests = 0
    await page.route(
      'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
      async (route) => {
        requests++
        if (mode === 'error') {
          await route.fulfill({ status: 503, body: 'TEST ONLY unavailable' })
          return
        }
        if (mode === 'hold')
          await new Promise((resolve) => {
            release = resolve
          })
        try {
          await route.fulfill({
            contentType: 'application/json',
            body: JSON.stringify({
              type: 'FeatureCollection',
              metadata: {
                generated: mode === 'stale' ? now - 20 * 60_000 : now,
                status: 200,
              },
              features,
            }),
          })
        } catch {
          /* Disconnect deliberately aborts the held request. */
        }
      },
    )
    await page.goto(
      process.env.GLOBALWATCH_TEST_URL ?? 'http://127.0.0.1:5175/',
      { waitUntil: 'domcontentloaded' },
    )
    await page.waitForFunction(
      () => document.querySelector('#country-focus')?.value === 'global',
    )
    assert.equal(
      requests,
      0,
      'Persisted paused preferences must not start observation feeds',
    )
    await page.locator('#country-focus').selectOption('Philippines')
    await page.getByText('EEZ extent', { exact: true }).waitFor()
    await page
      .getByRole('button', { name: 'Connect USGS reports', exact: true })
      .click()
    await page.getByText('1 matching report', { exact: true }).waitFor()
    await page
      .getByRole('button', { name: /TEST ONLY — Philippines report/ })
      .click()
    await page
      .getByRole('region', { name: 'Selected earthquake report' })
      .waitFor()
    assert.match(
      await page
        .getByRole('region', { name: 'Selected earthquake report' })
        .innerText(),
      /10.5 km/,
    )
    console.log(
      'PASS source reports are filtered to the reference area, with event times and source details',
    )
    await page.locator('#country-focus').selectOption('global')
    await page.getByText('3 matching reports', { exact: true }).waitFor()
    mode = 'error'
    await page
      .getByRole('button', { name: 'Refresh reports', exact: true })
      .click()
    await page
      .getByText(/Showing the previous snapshot; current coverage is unknown/)
      .waitFor()
    await page.getByText('3 matching reports', { exact: true }).waitFor()
    console.log(
      'PASS refresh failures preserve and label the previous snapshot instead of presenting zero events',
    )
    mode = 'stale'
    await page
      .getByRole('button', { name: 'Refresh reports', exact: true })
      .click()
    await page.getByText('Outdated snapshot', { exact: true }).waitFor()
    await page
      .getByText('Do not interpret this snapshot as current coverage.', {
        exact: true,
      })
      .waitFor()
    await page.getByText('Custom regional bounds', { exact: true }).click()
    await page
      .getByLabel('Area name', { exact: true })
      .fill('TEST ONLY Fiji extent')
    for (const [key, value] of Object.entries({
      west: '175',
      south: '-20',
      east: '-175',
      north: '-10',
    }))
      await page.getByLabel(`Area ${key}`, { exact: true }).fill(value)
    await page.getByRole('button', { name: 'Apply area', exact: true }).click()
    await page.getByText('1 matching report', { exact: true }).waitFor()
    await page
      .getByRole('button', { name: /TEST ONLY — Fiji report/ })
      .waitFor()
    console.log(
      'PASS stale source timestamps and antimeridian-crossing regional filters',
    )
    mode = 'hold'
    await page
      .getByRole('button', { name: 'Refresh reports', exact: true })
      .click()
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click()
    release?.()
    await page
      .getByRole('button', { name: 'Connect USGS reports', exact: true })
      .waitFor()
    assert.equal(await page.locator('.report-count').count(), 0)
    await page.waitForTimeout(200)
    await page
      .getByText('No observation feed connected', { exact: false })
      .waitFor()
    console.log(
      'PASS disconnect cancels in-flight observations and late results cannot reconnect the source',
    )
    await page
      .getByRole('button', { name: 'Select on map', exact: true })
      .click()
    await page.keyboard.press('Escape')
    assert.equal(
      await page
        .getByRole('button', { name: 'Select on map', exact: true })
        .getAttribute('aria-pressed'),
      'false',
    )
    await page.waitForTimeout(1500)
    await page
      .getByRole('button', { name: 'Select on map', exact: true })
      .click()
    const canvas = await page.locator('.viewport canvas').boundingBox()
    await page.mouse.click(
      canvas.x + canvas.width * 0.4,
      canvas.y + canvas.height * 0.35,
    )
    await page
      .getByText('Choose the opposite corner. Escape cancels.', { exact: true })
      .waitFor()
    await page.mouse.click(
      canvas.x + canvas.width * 0.65,
      canvas.y + canvas.height * 0.65,
    )
    await page
      .locator('.map-focus-badge strong')
      .filter({ hasText: 'Custom map area' })
      .waitFor()
    const focus = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('globalwatch.focus')),
    )
    assert.equal(focus.origin, 'custom')
    assert.ok(
      focus.bounds.south < focus.bounds.north &&
        focus.bounds.west !== focus.bounds.east,
    )
    console.log('PASS two-corner geographic selection and Escape cancellation')
    await page.getByRole('tab', { name: 'Overview', exact: true }).click()
    await page.keyboard.press('ArrowRight')
    assert.equal(
      await page
        .getByRole('tab', { name: 'Layers', exact: true })
        .getAttribute('aria-selected'),
      'true',
    )
    await page.getByRole('button', { name: 'Airports', exact: true }).waitFor()
    await page.getByRole('tab', { name: 'Overview', exact: true }).click()
    await page.setViewportSize({ width: 390, height: 844 })
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    )
    fs.mkdirSync('node_modules/.verification', { recursive: true })
    await page.screenshot({
      path: 'node_modules/.verification/dashboard-mobile.png',
    })
    assert.deepEqual(errors, [])
    console.log('PASS keyboard tabs, mobile layout and zero page errors')
  } finally {
    release?.()
    await browser.close()
  }
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
