import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHazardHandler } from './gdacs.mjs'
import { createAisStreamHandler } from './aisstream.mjs'
import { createFlightHandler } from './flights.mjs'
import { createGeocodeHandler } from './geocode.mjs'
import { createOsmHandler } from './osm.mjs'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const handleHazards = createHazardHandler()
const handleFlights = createFlightHandler()
const handleGeocode = createGeocodeHandler()
const handleOsm = createOsmHandler()
const handleAisUpgrade = createAisStreamHandler()
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.geojson': 'application/geo+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.xml': 'application/xml',
}
const server = createServer(async (request, response) => {
  try {
    if (await handleHazards(request, response)) return
    if (await handleFlights(request, response)) return
    if (await handleGeocode(request, response)) return
    if (await handleOsm(request, response)) return
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405).end()
      return
    }
    const pathname = decodeURIComponent(
      new URL(request.url, 'http://localhost').pathname,
    )
    const filename = path.resolve(
      root,
      `.${pathname === '/' ? '/index.html' : pathname}`,
    )
    const relative = path.relative(root, filename)
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      response.writeHead(403).end()
      return
    }
    const body = await readFile(filename)
    response.setHeader(
      'Content-Type',
      mime[path.extname(filename)] ?? 'application/octet-stream',
    )
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader(
      'Cache-Control',
      pathname.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    )
    response.end(request.method === 'HEAD' ? undefined : body)
  } catch {
    response.writeHead(404).end('Not found')
  }
})
server.on('upgrade', (request, socket, head) => {
  if (!handleAisUpgrade(request, socket, head)) socket.destroy()
})
const port = Number(process.env.PORT ?? 4173)
server.listen(port, '127.0.0.1', () =>
  console.log(`GLOBAL WATCH: http://127.0.0.1:${port}`),
)
