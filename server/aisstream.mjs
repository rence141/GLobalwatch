import { WebSocketServer, WebSocket } from 'ws'

// Loads server/.env when present (Node 20.12+/22+). Vite does not expose
// non-VITE_* variables, so the module reads the file itself.
try {
  process.loadEnvFile(new URL('./.env', import.meta.url))
} catch {
  /* Environment may be provided by the shell instead. */
}

const PATH = '/api/aisstream'
const MAX_PAYLOAD = 16_384

/**
 * Authenticated WebSocket relay for AISStream (aisstream.io).
 * The upstream API key is injected server-side and never reaches the browser.
 * Clients may choose bounding boxes and message filters; resending a
 * subscription replaces the upstream configuration, matching AISStream.
 */
export function createAisStreamHandler({
  apiKey = process.env.AISSTREAM_API_KEY,
  upstreamUrl =
    process.env.AISSTREAM_WS_URL ?? 'wss://stream.aisstream.io/v0/stream',
} = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD })

  function handleUpgrade(request, socket, head) {
    let pathname
    try {
      pathname = new URL(request.url ?? '/', 'http://localhost').pathname
    } catch {
      return false
    }
    if (pathname !== PATH) return false
    if (!apiKey) {
      socket.write(
        'HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n',
      )
      socket.destroy()
      return true
    }
    wss.handleUpgrade(request, socket, head, (client) => {
      const upstream = new WebSocket(upstreamUrl, {
        perMessageDeflate: true,
        handshakeTimeout: 15_000,
      })
      const pending = []
      upstream.on('open', () => {
        for (const message of pending.splice(0)) upstream.send(message)
      })
      client.on('message', (data) => {
        let parsed
        try {
          parsed = JSON.parse(data.toString())
        } catch {
          return
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
          return
        const subscription = { ...parsed, APIKey: apiKey }
        const encoded = JSON.stringify(subscription)
        if (upstream.readyState === WebSocket.OPEN) upstream.send(encoded)
        else if (pending.length < 8) pending.push(encoded)
      })
      upstream.on('message', (data) => {
        if (client.readyState === WebSocket.OPEN) client.send(data)
      })
      const closeBoth = () => {
        try {
          upstream.close()
        } catch {
          /* Already closed. */
        }
        try {
          client.close()
        } catch {
          /* Already closed. */
        }
      }
      upstream.on('error', closeBoth)
      upstream.on('close', closeBoth)
      client.on('close', closeBoth)
      client.on('error', closeBoth)
    })
    return true
  }
  return handleUpgrade
}
