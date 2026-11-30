import type { IncomingMessage, ServerResponse } from 'node:http'
export function createFlightHandler(options?: {
  fetcher?: typeof fetch
  timeoutMs?: number
  maxBytes?: number
}): (request: IncomingMessage, response: ServerResponse) => Promise<boolean>
