import type { IncomingMessage, ServerResponse } from 'node:http'

export interface OsmService {
  get(latitude: number, longitude: number, radius?: number): Promise<unknown>
}

export function createOsmService(options?: {
  fetcher?: typeof fetch
  now?: () => number
  ttlMs?: number
  timeoutMs?: number
}): OsmService

export function createOsmHandler(
  service?: OsmService,
): (request: IncomingMessage, response: ServerResponse) => Promise<boolean>
