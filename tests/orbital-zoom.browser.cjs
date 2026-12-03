const assert = require('node:assert/strict')
const { chromium } = require('playwright')

// Run against Vite so the test can inspect the same viewer used by the UI.
async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.GLOBALWATCH_BROWSER_PATH ??
      (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined),
    args: ['--use-angle=swiftshader', '--enable-webgl'],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } })
    page.setDefaultTimeout(60000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      localStorage.setItem('globalwatch.settings', JSON.stringify({ quality: 'low' }))
      localStorage.setItem('globalwatch.monitoring.earthquakes', 'false')
      localStorage.setItem('globalwatch.monitoring.hazards', 'false')
    })
    // Simulate unavailable online providers, including the selected street map.
    await page.route('https://**/*', route => route.abort())
    await page.goto(process.env.GLOBALWATCH_TEST_URL ?? 'http://localhost:5173', { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => performance.getEntriesByName('globalwatch:map-first-frame').length > 0)
      .catch(async error => { throw new Error((await page.locator('body').innerText()).slice(0, 1000) + errors.join(), { cause: error }) })
    await page.waitForTimeout(700)
    await page.evaluate(async () => {
      const url = performance.getEntriesByType('resource').find(e => e.name.includes('/src/cesium/viewer.ts')).name
      const viewer = (await import(url)).getViewer()
      window.orbit = { viewer, sizes: [], brightness: [], renderErrors: [] }
      viewer.scene.renderError.addEventListener((_, error) => window.orbit.renderErrors.push(String(error)))
      window.goTo = (longitude, latitude, height) => {
        viewer.camera.cancelFlight()
        viewer.camera.setView({ destination: viewer.camera.position.constructor.fromDegrees(longitude, latitude, height) })
        viewer.scene.requestRender()
      }
      window.goTo(0, 89.9, 8_000_000)
    })
    const settle = () => page.waitForFunction(() => window.orbit.viewer.scene.globe.tilesLoaded)
    await settle()
    // Sample the white polar ice after each drawn frame. A whole-globe dropout
    // produces a dark centre even when the camera position and DOM look fine.
    await page.evaluate(() => {
      const { viewer, sizes, brightness } = window.orbit
      const gl = viewer.canvas.getContext('webgl2')
      const rgba = new Uint8Array(4)
      window.orbit.observer = new MutationObserver(records => sizes.push(...records.map(r => r.attributeName)))
      window.orbit.observer.observe(viewer.canvas, { attributes: true, attributeFilter: ['width', 'height'] })
      window.orbit.stop = viewer.scene.postRender.addEventListener(() => {
        gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
        brightness.push(Math.max(...rgba.subarray(0, 3)))
      })
      viewer.scene.requestRender()
    })
    const canvas = page.locator('.cesium-widget canvas')
    const box = await canvas.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 260)
    await page.waitForFunction(() => window.orbit.viewer.camera.positionCartographic.height > 8_100_000)
      .catch(async error => {
        const state = await page.evaluate(() => {
          const { viewer, renderErrors } = window.orbit
          const box = viewer.canvas.getBoundingClientRect()
          return { height: viewer.camera.positionCartographic.height, renderErrors,
            pointerTarget: document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.outerHTML.slice(0, 160) }
        })
        throw new Error(JSON.stringify(state), { cause: error })
      })
    await page.waitForTimeout(650)
    await page.mouse.wheel(0, 220)
    await page.waitForTimeout(800)
    const result = await page.evaluate(() => {
      const { stop, observer, sizes, brightness, renderErrors, viewer } = window.orbit
      stop()
      observer.disconnect()
      return { sizes, brightness, renderErrors, street: viewer.imageryLayers.get(1).show }
    })
    assert.deepEqual(result.sizes, [], 'wheel zoom must preserve the drawing buffer')
    assert.ok(result.brightness.length > 2 && result.brightness.every(value => value > 70),
      'polar surface disappeared during orbital zoom: ' + JSON.stringify(result.brightness))
    assert.equal(result.street, false)
    assert.deepEqual(result.renderErrors, [])

    for (const [longitude, latitude, height] of [[0, -89.9, 8e6], [179.99, 10, 3.5e6], [120.98, 14.6, 300]]) {
      await page.evaluate(args => window.goTo(...args), [longitude, latitude, height])
      await page.waitForFunction(expected => {
        const { viewer } = window.orbit
        return Math.abs(viewer.imageryLayers.get(1).alpha - expected) < 0.001 &&
          viewer.scene.globe.tilesLoaded
      }, height >= 6e6 ? 0 : height <= 1e6 ? 1 : 0.5)
      const hit = await page.evaluate(() => {
        const { viewer } = window.orbit
        const ray = viewer.camera.getPickRay({ x: viewer.canvas.clientWidth / 2, y: viewer.canvas.clientHeight / 2 })
        const p = viewer.scene.globe.pick(ray, viewer.scene)
        const c = viewer.scene.globe.ellipsoid.cartesianToCartographic(p)
        return [c.longitude * 180 / Math.PI, c.latitude * 180 / Math.PI]
      })
      assert.ok(Math.abs(hit[0] - longitude) < 0.01 && Math.abs(hit[1] - latitude) < 0.01, String(hit))
    }
    assert.deepEqual(errors, [])
    console.log('Orbital wheel zoom retained the polar surface and drawing buffer. Regional blend and street-level picking passed offline.')
  } finally {
    await browser.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
