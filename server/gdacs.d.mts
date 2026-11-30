import type { IncomingMessage, ServerResponse } from 'node:http'
export const gdacsTypes: string[]
export interface GDACSResult {
  provider: string
  retrievedAt: number
  stale: boolean
  data: { type: string; features: unknown[] }
}
export interface GDACSService {
  get: (type: string) => Promise<GDACSResult>
}
export function createGDACSService(options?: {
  fetcher?: typeof fetch
  now?: () => number
  ttlMs?: number
  timeoutMs?: number
}): GDACSService
export function createHazardHandler(
  service?: GDACSService,
): (request: IncomingMessage, response: ServerResponse) => Promise<boolean>
