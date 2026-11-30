import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createGDACSService, createHazardHandler } from '../server/gdacs.mjs'
import { parseHazardFeed, sourceTime } from '../src/data/hazards.ts'

const feature = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [121.5, 14.5] },
  properties: {
    eventtype: 'FL',
    eventid: 1001,
    Class: 'Point_Centroid',
    name: 'TEST ONLY model location',
    source: 'TEST ONLY source',
    datemodified: '2026-11-30T09:00:00',
    fromdate: '2026-11-28T00:00:00',
    todate: '2026-11-30T00:00:00',
    alertlevel: 'Orange',
    url: {
      report: 'https://www.gdacs.org/report.aspx?eventtype=FL&eventid=1001',
    },
  },
}
const collection = { type: 'FeatureCollection', features: [feature] }

test('GDACS gateway deduplicates requests, caches snapshots and uses only fixed upstream URLs', async () => {
  let calls = 0
  const service = createGDACSService({
    now: () => 1000,
    fetcher: async (url) => {
      calls++
      assert.equal(
        url,
        'https://www.gdacs.org/gdacsapi/api/events/geteventlist/map?eventtype=FL',
      )
      return new Response(JSON.stringify(collection))
    },
  })
  const [first, second] = await Promise.all([
    service.get('FL'),
    service.get('FL'),
  ])
  assert.deepEqual(first, second)
  await service.get('FL')
  assert.equal(calls, 1)
  assert.equal(first.stale, false)
  await assert.rejects(
    service.get('https://example.com/private'),
    /Unsupported/,
  )
  assert.equal(calls, 1)
})

test('failed source refresh retains a labelled stale snapshot and recovers after backoff', async () => {
  let clock = 1000,
    fail = false,
    calls = 0
  const service = createGDACSService({
    now: () => clock,
    ttlMs: 100,
    fetcher: () => {
      calls++
      if (fail) throw new Error('TEST ONLY outage')
      return Promise.resolve(new Response(JSON.stringify(collection)))
    },
  })
  await service.get('FL')
  clock += 200
  fail = true
  const stale = await service.get('FL')
  assert.equal(stale.stale, true)
  assert.equal(stale.retrievedAt, 1000)
  assert.equal(stale.data.features.length, 1)
  await service.get('FL')
  assert.equal(calls, 2)
  clock += 16_000
  fail = false
  assert.equal((await service.get('FL')).stale, false)
  assert.equal(calls, 3)
  const unavailable = createGDACSService({
    fetcher: async () => new Response('<html>error</html>'),
  })
  await assert.rejects(unavailable.get('FL'), /unavailable/)
})

test('normalizer uses reported centroids only, does not create flood depths, and preserves uncertain source timezones', () => {
  const data = {
    ...collection,
    features: [
      feature,
      feature,
      {
        ...feature,
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [121, 14],
              [122, 14],
              [122, 15],
              [121, 14],
            ],
          ],
        },
      },
      {
        ...feature,
        properties: {
          ...feature.properties,
          eventid: 1002,
          Class: 'Point_Affected',
        },
      },
    ],
  }
  const parsed = parseHazardFeed(
    { provider: 'GDACS', retrievedAt: 1000, stale: true, data },
    'FL',
  )
  assert.equal(parsed.reports.length, 1)
  assert.equal(parsed.omitted, 3)
  assert.equal(parsed.reports[0].modified, '2026-11-30T09:00:00')
  assert.match(sourceTime(parsed.reports[0].modified), /timezone not supplied/)
  assert.equal(parsed.reports[0].impactClass, 'Orange')
  assert.equal('depth' in parsed.reports[0], false)
  assert.equal(parsed.stale, true)
  assert.throws(() =>
    parseHazardFeed({ provider: 'GDACS', data: { features: [] } }, 'FL'),
  )
})

test('same-origin hazard API is read-only and refuses arbitrary proxy destinations', async () => {
  let calls = 0
  const handler = createHazardHandler({
    get: async (type) => {
      calls++
      assert.equal(type, 'FL')
      return {
        provider: 'GDACS',
        data: collection,
        retrievedAt: 1000,
        stale: false,
      }
    },
  })
  const server = createServer(async (request, response) => {
    if (!(await handler(request, response))) response.writeHead(404).end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const valid = await fetch(`${base}/api/hazards/gdacs/FL`)
    assert.equal(valid.status, 200)
    assert.equal((await valid.json()).provider, 'GDACS')
    assert.equal(
      (await fetch(`${base}/api/hazards/gdacs/FL`, { method: 'POST' })).status,
      405,
    )
    assert.equal(
      (await fetch(`${base}/api/hazards/gdacs/EQ?url=https://example.com`))
        .status,
      400,
    )
    assert.equal(calls, 1)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
})
