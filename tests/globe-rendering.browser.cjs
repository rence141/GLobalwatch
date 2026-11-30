const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')

// Run against the Vite server: inspect the same viewer module used by the app.
;(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.GLOBALWATCH_BROWSER_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-webgl'],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 960 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const tile = fs.readFileSync('node_modules/cesium/Build/Cesium/Assets/Textures/NaturalEarthII/0/0/0.jpg')
    await page.route('https://**/*', (route) => {
      if (route.request().url().startsWith('https://tile.openstreetmap.org/'))
        return route.fulfill({ contentType: 'image/jpeg', body: tile })
      return route.abort()
    })
    await page.addInitScript(() => {
      localStorage.clear()
      // Reproduce the old persisted mismatch from the reported screenshot.
      localStorage.setItem('globalwatch.map', JSON.stringify({ imagery: 'street' }))
      localStorage.setItem('globalwatch.weather.layers', JSON.stringify({ clouds: true, thermal: true, himawari: true }))
      localStorage.setItem('globalwatch.monitoring.earthquakes', 'false')
      localStorage.setItem('globalwatch.monitoring.hazards', 'false')
    })
    await page.goto(process.env.GLOBALWATCH_TEST_URL ?? 'http://localhost:5173')
    await page.waitForSelector('.cesium-widget canvas')
    await page.waitForFunction(() => performance.getEntriesByName('globalwatch:map-first-frame').length > 0)
    const initial = await page.evaluate(async () => {
      const url = performance.getEntriesByType('resource').map((e) => e.name).find((u) => u.includes('/src/cesium/viewer.ts'))
      window.globeTest = (await import(url)).getViewer()
      const v = window.globeTest
      return { mode: v.scene.mode, weather: Array.from({ length: v.imageryLayers.length }, (_, i) => v.imageryLayers.get(i)).filter((l) => l.show && l.imageryProvider.url?.includes('gibs.earthdata')).length,
        south: v.imageryLayers.get(0).imageryProvider.rectangle.south,
        north: v.imageryLayers.get(0).imageryProvider.rectangle.north }
    })
    assert.equal(initial.mode, 3)
    assert.equal(initial.weather, 0, 'default weather composites must not obscure the street basemap')
    assert.equal(initial.north, Math.PI / 2)
    assert.equal(initial.south, -Math.PI / 2)
    const failure = await page.evaluate(async () => {
      const v = window.globeTest
      const street = v.imageryLayers.get(1)
      street.imageryProvider.errorEvent.raiseEvent({ message: 'TEST ONLY failed tile' })
      const visibleAfterFailure = street.show
      await street.imageryProvider.requestImage(0, 0, 0)
      return { visibleAfterFailure, visibleAfterRecovery: street.show, fallbackVisible: v.imageryLayers.get(0).show }
    })
    assert.deepEqual(failure, { visibleAfterFailure: true, visibleAfterRecovery: true, fallbackVisible: true })
    await page.getByRole('button', { name: /Hazards on map/ }).click()
    const clouds = page.getByLabel(/Satellite clouds/)
    const thermal = page.getByLabel(/Thermal.*VIIRS/)
    await clouds.check()
    await thermal.check()
    assert.equal(await clouds.isChecked(), false, 'weather controls must not stack opaque composites')
    assert.equal(await thermal.isChecked(), true)
    await thermal.uncheck()
    assert.equal(await clouds.isChecked(), false)
    await page.route('https://view.eumetsat.int/**', (route) => {
      const url = new URL(route.request().url())
      if (url.searchParams.get('request') === 'GetCapabilities')
        return route.fulfill({ contentType: 'application/xml', body: '<WMS_Capabilities><Capability><Layer><Layer><Name>mumi:worldcloudmap_ir108</Name><Dimension name="time" default="2026-11-30T15:00:00Z" /></Layer></Layer></Capability></WMS_Capabilities>' })
      return route.fulfill({ contentType: 'image/jpeg', body: tile })
    })
    await page.getByLabel(/Global infrared/).check()
    await page.waitForFunction(() => {
      const v = window.globeTest
      return Array.from({ length: v.imageryLayers.length }, (_, i) => v.imageryLayers.get(i)).some((l) => l.show && l.imageryProvider.layers === 'mumi:worldcloudmap_ir108')
    })
    const mosaic = await page.evaluate(() => {
      const v = window.globeTest
      const layers = Array.from({ length: v.imageryLayers.length }, (_, i) => v.imageryLayers.get(i)).filter((l) => l.show && l.imageryProvider.url?.includes('eumetsat'))
      const layer = layers[0]
      return { count: layers.length, west: layer.rectangle.west, east: layer.rectangle.east, credit: layer.imageryProvider.credit.html }
    })
    assert.equal(mosaic.count, 1, 'use the combined mosaic rather than a partial regional stack')
    assert.equal(mosaic.west, -Math.PI)
    assert.equal(mosaic.east, Math.PI)
    assert.match(mosaic.credit, /2026-11-30T15:00:00Z/, 'attribute the advertised observation time')
    await page.getByLabel(/Global infrared/).uncheck()
    // Use the real bundled fallback for visual inspection at both poles and dateline.
    await page.evaluate(() => { const v = window.globeTest; v.imageryLayers.get(1).show = false; v.dataSources.removeAll(); v.scene.requestRender() })
    fs.mkdirSync('node_modules/.verification', { recursive: true })
    for (const [name, longitude, latitude] of [['north', 0, 89], ['south', 0, -89], ['dateline', 179, 20]]) {
      await page.evaluate(({ longitude, latitude }) => {
        const v = window.globeTest
        v.camera.setView({ destination: v.camera.position.constructor.fromDegrees(longitude, latitude, 20000000) })
        v.scene.requestRender()
      }, { longitude, latitude })
      await page.waitForTimeout(1500)
      await page.screenshot({ path: `node_modules/.verification/globe-${name}-fixed.png` })
    }
    assert.deepEqual(errors, [])
    console.log('Globe rendering passed: clean defaults, tile failure/recovery, full polar fallback; no page errors.')
  } finally { await browser.close() }
})().catch((error) => { console.error(error); process.exitCode = 1 })
