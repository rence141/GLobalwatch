import type { IncomingMessage, ServerResponse } from 'node:http'

export interface GeocodeService {
  get(latitude: number, longitude: number): Promise<unknown>
}

export function createGeocodeService(options?: {
  fetcher?: typeof fetch
  now?: () => number
  ttlMs?: number
  timeoutMs?: number
}): GeocodeService

export function createGeocodeHandler(
  service?: GeocodeService,
): (request: IncomingMessage, response: ServerResponse) => Promise<boolean>
