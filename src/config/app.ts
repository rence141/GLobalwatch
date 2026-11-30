export const appConfig = {
  name: 'GLOBAL WATCH',
  description: 'Situational Awareness & Disaster Preparedness',
  requestTimeoutMs: 20_000,
  referenceRequestTimeoutMs: 4_000,
  referenceCacheRevision: 3,
  referenceCacheMaxAgeMs: 7 * 24 * 60 * 60 * 1000,
  cacheDatabase: 'globalwatch-reference-cache',
} as const
