const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')

// Explicit TEST ONLY source records. Production has no artificial observation fallback.
const now = Date.now()
const quake = (id, longitude, latitude, place, time) => ({
  type: 'Feature',
  id,
  geometry: { type: 'Point', coordinates: [longitude, latitude, 12] },
  properties: {
    mag: 4.7,
    place: `TEST ONLY ${place}`,
    time,
    updated: now,
    type: 'earthquake',
    status: 'reviewed',
    url: `https://earthquake.usgs.gov/earthquakes/eventpage/${id}`,
  },
})
const natural = (type) => ({
  type: 'Feature',
  geometry: {
    type: 'Point',
    coordinates:
      type === 'FL' ? [121.5, 14.5] : type === 'TC' ? [140, 15] : [125, 12],
  },
  properties: {
    eventtype: type,
    eventid: 1001,
    Class: 'Point_Centroid',
    name: `TEST ONLY ${type} model/report location`,
    source: 'TEST ONLY provider',
    datemodified: '2026-11-30T09:00:00',
    fromdate: '2026-11-28T00:00:00',
    todate: '2026-11-30T00:00:00',
    alertlevel: 'Orange',
    url: {
      report: `https://www.gdacs.org/report.aspx?eventtype=${type}&eventid=1001`,
    },
  },
})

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
  let page
  try {
    page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    const errors = [],
      calls = { quakes: 0, FL: 0, TC: 0, VO: 0 }
    let quakeMode = 'initial',
      staleModels = false
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route(
      /^https:\/\/(tile\.openstreetmap\.org|services\.arcgisonline\.com|elevation3d\.arcgis\.com|geo\.vliz\.be)\//,
      (route) => route.abort(),
    )
    await page.route(
      'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
      async (route) => {
        calls.quakes++
        if (quakeMode === 'error') {
          await route.fulfill({
            status: 503,
            body: 'TEST ONLY outage',
            headers: { 'access-control-allow-origin': '*' },
          })
          return
        }
        await route.fulfill({
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({
            type: 'FeatureCollection',
            metadata: { generated: now, status: 200 },
            features: [
              quake(
                'test-map-quake',
                -145,
                -10,
                quakeMode === 'initial'
                  ? 'Pacific epicenter'
                  : 'UPDATED Pacific epicenter',
                now - 60_000,
              ),
              quake(
                'test-other-quake',
                130,
                20,
                'second epicenter',
                now - 120_000,
              ),
            ],
          }),
        })
      },
    )
    await page.route(/\/api\/hazards\/gdacs\/(FL|TC|VO)$/, async (route) => {
      const type = route.request().url().split('/').pop()
      calls[type]++
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          provider: 'GDACS',
          retrievedAt: now,
          stale: staleModels,
          data: { type: 'FeatureCollection', features: [natural(type)] },
        }),
      })
    })
    await page.goto(
      process.env.GLOBALWATCH_TEST_URL ?? 'http://127.0.0.1:4176/',
      { waitUntil: 'domcontentloaded' },
    )
    await page.getByRole('tab', { name: 'Sources', exact: true }).click()
    await page.waitForFunction(
      () =>
        document.querySelector('.map-feed-time') &&
        [...document.querySelectorAll('.map-location-count')].every(
          (button) => !button.disabled,
        ),
    )
    assert.ok(
      calls.quakes >= 1 && calls.FL >= 1 && calls.TC >= 1 && calls.VO >= 1,
    )
    console.log(
      'PASS all source layers start automatically without opening Overview or clicking Connect',
    )
    const menu = page.getByRole('button', { name: /Hazards on map/ })
    if ((await menu.getAttribute('aria-expanded')) === 'false')
      await menu.click()
    await page
      .getByRole('button', { name: 'Latest quake in feed', exact: true })
      .click()
    const popup = page.getByRole('region', {
      name: 'Map event details',
      exact: true,
    })
    await popup
      .getByRole('heading', { name: /TEST ONLY Pacific epicenter/ })
      .waitFor()
    assert.equal(
      await page
        .getByRole('tab', { name: 'Sources', exact: true })
        .getAttribute('aria-selected'),
      'true',
    )
    await page.locator('.viewport canvas').waitFor()
    await page.waitForTimeout(1800)
    await page
      .getByRole('button', { name: 'Close map event details', exact: true })
      .click()
    const canvas = await page.locator('.viewport canvas').boundingBox()
    await page.waitForTimeout(200)
    await page.mouse.click(
      canvas.x + canvas.width / 2,
      canvas.y + canvas.height / 2,
    )
    await popup
      .getByRole('heading', { name: /TEST ONLY Pacific epicenter/ })
      .waitFor()
    console.log(
      'PASS an actual earthquake marker click opens details on the map with Sources still selected',
    )
    quakeMode = 'updated'
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    )
    await popup
      .getByRole('heading', { name: /TEST ONLY UPDATED Pacific epicenter/ })
      .waitFor()
    assert.equal(
      await page
        .getByRole('tab', { name: 'Sources', exact: true })
        .getAttribute('aria-selected'),
      'true',
    )
    quakeMode = 'error'
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    )
    await popup
      .getByText(
        'Source snapshot may be outdated. Current coverage is unknown.',
        { exact: true },
      )
      .waitFor()
    await popup
      .getByRole('heading', { name: /TEST ONLY UPDATED Pacific epicenter/ })
      .waitFor()
    console.log(
      'PASS map refresh is independent of the dashboard and failures retain labelled source data',
    )
    await page
      .getByRole('button', { name: 'Close map event details', exact: true })
      .click()
    await page
      .getByRole('button', { name: 'Locate Flood reports', exact: true })
      .click()
    await popup
      .getByRole('heading', {
        name: 'TEST ONLY FL model/report location',
        exact: true,
      })
      .waitFor()
    await popup
      .getByText(/source timezone not supplied/)
      .first()
      .waitFor()
    await page.waitForTimeout(1600)
    await page
      .getByRole('button', { name: 'Close map event details', exact: true })
      .click()
    await page.waitForTimeout(200)
    await page.mouse.click(
      canvas.x + canvas.width / 2,
      canvas.y + canvas.height / 2,
    )
    await popup
      .getByRole('heading', {
        name: 'TEST ONLY FL model/report location',
        exact: true,
      })
      .waitFor()
    staleModels = true
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    )
    await popup
      .getByText('Retained source locations; refresh unavailable.', {
        exact: true,
      })
      .waitFor()
    console.log(
      'PASS actual flood-report marker picking, source estimate/timezone labels and stale gateway snapshots',
    )
    assert.equal(
      await page
        .getByRole('checkbox', { name: 'Tsunami warnings', exact: true })
        .isDisabled(),
      true,
    )
    assert.equal(
      await page
        .getByRole('checkbox', { name: '3D flood depth', exact: true })
        .isDisabled(),
      true,
    )
    await page
      .getByRole('button', { name: 'Close map event details', exact: true })
      .click()
    await page
      .getByRole('button', { name: 'Pause updates', exact: true })
      .click()
    const before = { ...calls }
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    )
    await page.waitForTimeout(300)
    assert.deepEqual(calls, before)
    assert.equal(
      await page
        .getByRole('checkbox', { name: 'Earthquakes', exact: true })
        .isChecked(),
      false,
    )
    assert.equal(
      await page
        .getByRole('region', { name: 'Map event details', exact: true })
        .count(),
      0,
    )
    await page.setViewportSize({ width: 390, height: 844 })
    const heading = page.getByRole('button', { name: /Hazards on map/ })
    if ((await heading.getAttribute('aria-expanded')) === 'true')
      await heading.click()
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    )
    fs.mkdirSync('node_modules/.verification', { recursive: true })
    await page.screenshot({
      path: 'node_modules/.verification/live-map-mobile.png',
    })
    assert.deepEqual(errors, [])
    console.log(
      'PASS pause controls, unavailable warning/depth feeds, mobile layout and zero page errors',
    )
  } catch (error) {
    if (page) {
      console.log(
        await page
          .locator('.map-hazard-controls')
          .innerText()
          .catch(() => 'No map controls'),
      )
      await page
        .screenshot({ path: 'node_modules/.verification/live-map-failure.png' })
        .catch(() => {})
    }
    throw error
  } finally {
    await browser.close()
  }
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
