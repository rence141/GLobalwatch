const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
;(async () => {
 const browser = await chromium.launch({ executablePath: process.env.GLOBALWATCH_BROWSER_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=swiftshader', '--enable-webgl'] })
 try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []; const calls = { weather: 0, marine: 0 }
  const times = Array.from({ length: 49 }, (_, i) => new Date(Date.UTC(2026, 11, 1, i)).toISOString().slice(0,16))
  const tile = fs.readFileSync('node_modules/cesium/Build/Cesium/Assets/Textures/NaturalEarthII/0/0/0.jpg')
  page.on('pageerror', e => errors.push(e.message))
  await page.route('https://**/*', route => {
   const url = new URL(route.request().url())
   if (url.hostname === 'tile.openstreetmap.org') return route.fulfill({ contentType: 'image/jpeg', body: tile })
   if (url.hostname.endsWith('open-meteo.com') && url.searchParams.has('forecast_hours')) {
    const marine = url.hostname.startsWith('marine-api')
    calls[marine ? 'marine' : 'weather']++
    const lats = url.searchParams.get('latitude').split(',').map(Number)
    const lons = url.searchParams.get('longitude').split(',').map(Number)
    return route.fulfill({ json: lats.map((latitude,i) => ({ latitude, longitude: lons[i], hourly: {
      time: times, temperature_2m: times.map(()=>25), wind_speed_10m: times.map(()=>30),
      wind_direction_10m: times.map(()=>90), rain: times.map(()=>1), showers: times.map(()=>0),
      weather_code: times.map(()=>i%3===0?95:3), wave_height: times.map(()=>i%4===0?null:2.5),
    } })) })
   }
   return route.abort()
  })
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('globalwatch.monitoring.gfm','false') })
  await page.goto(process.env.GLOBALWATCH_TEST_URL ?? 'http://localhost:5173')
  await page.waitForSelector('.cesium-widget canvas')
  assert.deepEqual(calls, { weather: 0, marine: 0 }, 'forecasts load only on demand')
  await page.getByRole('button', { name: 'Weather layers', exact: true }).click()
  const wind = page.getByRole('button', { name: 'Winds · 10 m', exact: true })
  await wind.click()
  const legend = page.getByLabel('Globe weather legend')
  await legend.getByText(/60\/60 valid samples/).waitFor({timeout:30000})
  assert.equal(await page.locator('iframe').count(), 0, 'weather must be native to the globe')
  const vectors = await page.evaluate(async () => {
   const url = performance.getEntriesByType('resource').map(e=>e.name).find(u=>u.includes('/src/cesium/viewer.ts'))
   window.forecastViewer = (await import(url)).getViewer()
   const source = window.forecastViewer.dataSources.getByName('globe-weather-forecast')[0]
   const entity = source.entities.values.find(e=>e.polyline)
   const points = entity.polyline.positions.getValue(window.forecastViewer.clock.currentTime)
   return { count: source.entities.values.filter(e=>e.polyline).length, westward: Math.atan2(points[1].y,points[1].x)<Math.atan2(points[0].y,points[0].x) }
  })
  assert.equal(vectors.count,60)
  assert.equal(vectors.westward,true,'meteorological wind FROM east must flow west')
  await wind.click()
  await legend.getByText(/60\/60 valid samples/).waitFor()
  for (const name of ['Temperature · 2 m','Rain accumulation · next 24 h','Thunderstorms · forecast']) {
   await page.getByRole('button',{name,exact:true}).click()
   await legend.getByText(/60\/60 valid samples/).waitFor()
  }
  assert.equal(calls.weather,1,'switching land forecast variables reuses the fetched grid')
  await page.getByRole('combobox',{name:'Globe forecast hour'}).selectOption('24')
  assert.match(await legend.textContent(), /2026-12-02 00:00 UTC/)
  await page.getByRole('button',{name:'Significant wave height',exact:true}).click()
  await legend.getByText(/45\/60 valid samples/).waitFor({timeout:40000})
  assert.equal(calls.marine,1)
  await page.getByRole('button',{name:'Off',exact:true}).click()
  assert.equal(await legend.count(),0)
  assert.equal(await page.evaluate(()=>window.forecastViewer.dataSources.getByName('globe-weather-forecast')[0].entities.values.length),0)
  assert.deepEqual(errors,[])
  console.log('Native globe weather passed: no iframe, five fields, wind direction, cached switching, valid times, marine no-data, clean removal.')
 } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1})

