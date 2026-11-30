import react from '@vitejs/plugin-react'
import cesium from 'vite-plugin-cesium'
import { defineConfig, type Plugin, type ViteDevServer } from 'vite'
import { createHazardHandler } from './server/gdacs.mjs'
import { createAisStreamHandler } from './server/aisstream.mjs'
import { createFlightHandler } from './server/flights.mjs'

function hazardGateway(): Plugin {
  const hazards = createHazardHandler()
  const flights = createFlightHandler()
  const install = (server: Pick<ViteDevServer, 'middlewares'>) => {
    server.middlewares.use(async (request, response, next) => {
      try {
        if (await hazards(request, response)) return
        if (await flights(request, response)) return
        next()
      } catch (error) {
        next(error)
      }
    })
  }
  return {
    name: 'globalwatch-hazard-gateway',
    configureServer: install,
    configurePreviewServer: install,
  }
}

function aisStreamGateway(): Plugin {
  let handler: ReturnType<typeof createAisStreamHandler> | null = null
  const install = (server: { httpServer?: { on: Function } | null }) => {
    handler ??= createAisStreamHandler()
    server.httpServer?.on('upgrade', (request: never, socket: never, head: never) => {
      // Non-matching upgrades (e.g. Vite HMR) are left untouched.
      handler?.(request, socket, head)
    })
  }
  return {
    name: 'globalwatch-aisstream-gateway',
    configureServer: install,
    configurePreviewServer: install,
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    cesium({ rebuildCesium: true, devMinifyCesium: true }),
    hazardGateway(),
    aisStreamGateway(),
  ],
})
