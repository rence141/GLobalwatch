import test from 'node:test'
import assert from 'node:assert/strict'
import { parseEonetFeed } from '../src/data/eonet.ts'

const retrievedAt = Date.UTC(2026, 10, 30, 2, 0, 0)
const observed = '2026-11-30T01:30:00Z'

const event = (id, categories, geometry, extra = {}) => ({
  id,
  title: `<b>${id}</b> title`,
  link: 'https://eonet.gsfc.nasa.gov/api/v3/events/evn-1',
  categories: categories.map((c) => ({ id: c, title: c })),
  geometry: [geometry],
  ...extra,
})

test('EONET parsing maps supported categories, strips HTML and keeps the latest geometry', () => {
  const parsed = parseEonetFeed(
    {
      events: [
        event('evn-1', ['wildfires'], {
          type: 'Point',
          coordinates: [122.5, 7.1],
          date: observed,
        }),
        event('evn-2', ['severeStorms'], {
          type: 'Point',
          coordinates: [121.0, 18.0],
          date: '2026-11-29T10:00:00Z',
        }),
      ],
    },
    retrievedAt,
  )
  assert.equal(parsed.events.length, 2)
  assert.equal(parsed.events[0].calamityType, 'wildfire')
  assert.equal(parsed.events[0].title, 'evn-1 title')
  assert.equal(parsed.events[0].observedAt, Date.parse(observed))
  assert.equal(parsed.events[1].calamityType, 'severe_storm')
  assert.equal(parsed.retrievedAt, retrievedAt)
  assert.equal(parsed.omitted, 0)
})

test('unmapped categories, duplicates and invalid geometry are omitted', () => {
  const parsed = parseEonetFeed({
    events: [
      event('evn-a', ['drought'], {
        type: 'Point',
        coordinates: [120, 10],
        date: observed,
      }),
      event('evn-b', ['floods'], {
        type: 'Point',
        coordinates: [200, 10],
        date: observed,
      }),
      event('evn-c', ['landslides'], {
        type: 'Point',
        coordinates: [121, 16],
        date: observed,
      }),
      event('evn-c', ['landslides'], {
        type: 'Point',
        coordinates: [121, 16],
        date: observed,
      }),
      event('evn-d', ['volcanoes'], {
        type: 'Polygon',
        coordinates: [
          [
            [120, 5],
            [121, 5],
            [121, 6],
            [120, 5],
          ],
        ],
        date: observed,
      }),
    ],
  })
  assert.equal(parsed.events.length, 2)
  const volcano = parsed.events.find((e) => e.id === 'evn-d')
  assert.equal(volcano.calamityType, 'volcano')
  assert.equal(volcano.geometry.type, 'Polygon')
  assert.ok(Math.abs(volcano.longitude - 120.5) < 0.01)
  assert.equal(parsed.omitted, 3)
})

test('invalid feed shape throws instead of producing empty coverage', () => {
  assert.throws(() => parseEonetFeed({ title: 'no events' }))
  assert.throws(() => parseEonetFeed(null))
})
