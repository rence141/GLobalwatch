import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
export function createAisStreamHandler(options?: {
  apiKey?: string
  upstreamUrl?: string
}): (
  request: IncomingMessage,
  socket: Duplex,
  head: Buffer,
) => boolean
