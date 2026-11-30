import type { MapDestination } from '../cesium/navigation'
export interface SearchResult {
  name: string
  kind: 'countries' | 'cities' | 'airports' | 'ports'
  /** Country references use an EEZ extent when one exists, otherwise land. */
  extent?: 'eez' | 'land'
  iata?: string
  destination: MapDestination
}
let pending: Promise<SearchResult[]> | undefined
export function loadSearchIndex(): Promise<SearchResult[]> {
  pending ??= fetch(`${import.meta.env.BASE_URL}data/search-index.json`, {
    signal: AbortSignal.timeout(10_000),
  })
    .then(async (response) => {
      if (!response.ok) throw new Error('Place index unavailable')
      return (await response.json()) as SearchResult[]
    })
    .catch((error: unknown) => {
      pending = undefined
      throw error
    })
  return pending
}
