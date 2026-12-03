export function abortError(): DOMException {
  return new DOMException('Inspection request cancelled', 'AbortError')
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  )
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError()
}

export function withAbort<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(abortError())
  return new Promise<T>((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener('abort', abort)
      reject(abortError())
    }
    signal.addEventListener('abort', abort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', abort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', abort)
        reject(error)
      },
    )
  })
}

export function fetchJson(
  url: string,
  options: {
    signal?: AbortSignal
    timeoutMs?: number
    headers?: Record<string, string>
    method?: string
    body?: string
  } = {},
): Promise<unknown> {
  const timeout = options.timeoutMs ?? 15_000
  const signal = options.signal
    ? AbortSignal.any([options.signal, AbortSignal.timeout(timeout)])
    : AbortSignal.timeout(timeout)
  return fetch(url, {
    method: options.method ?? 'GET',
    headers: options.headers,
    body: options.body,
    signal,
  }).then(async (response) => {
    if (!response.ok)
      throw new Error(`Source request failed (${response.status})`)
    return response.json()
  })
}

interface CacheEntry {
  value: unknown
  storedAt: number
  expiresAt: number
}

interface InflightEntry<T> {
  promise: Promise<T>
  controller: AbortController
  subscribers: number
  settled: boolean
}

const entries = new Map<string, CacheEntry>()
const inflight = new Map<string, InflightEntry<unknown>>()
const MAX_ENTRIES = 96

function trim() {
  if (entries.size <= MAX_ENTRIES) return
  const oldest = [...entries.entries()]
    .sort((a, b) => a[1].storedAt - b[1].storedAt)
    .slice(0, entries.size - MAX_ENTRIES)
  for (const [key] of oldest) entries.delete(key)
}

export interface CachedResult<T> {
  value: T
  stale: boolean
  retrievedAt: number
}

/**
 * Provider-specific freshness cache with in-flight de-duplication and an
 * explicit stale fallback. Aborted user requests never resolve from cache.
 *
 * A shared request owns an internal AbortController. Individual callers only
 * stop waiting when their own signal aborts; the upstream request is aborted
 * only after the last subscriber has gone away. This lets a quick mode switch
 * rejoin the same in-flight request instead of poisoning it with the previous
 * selection's abort.
 */
export async function cached<T>(options: {
  key: string
  ttlMs: number
  load: (signal: AbortSignal) => Promise<T>
  signal?: AbortSignal
  staleOk?: boolean
}): Promise<CachedResult<T>> {
  throwIfAborted(options.signal)
  const now = Date.now()
  const previous = entries.get(options.key) as CacheEntry | undefined
  if (previous && now < previous.expiresAt) {
    return {
      value: previous.value as T,
      stale: false,
      retrievedAt: previous.storedAt,
    }
  }
  let entry = inflight.get(options.key) as InflightEntry<T> | undefined
  if (!entry) {
    const controller = new AbortController()
    let created: InflightEntry<T>
    const promise = options
      .load(controller.signal)
      .then((value) => {
        const storedAt = Date.now()
        entries.set(options.key, {
          value,
          storedAt,
          expiresAt: storedAt + options.ttlMs,
        })
        trim()
        return value
      })
      .finally(() => {
        created.settled = true
        if (inflight.get(options.key) === created) inflight.delete(options.key)
      })
    created = { promise, controller, subscribers: 0, settled: false }
    entry = created
    inflight.set(options.key, created)
  }
  const active = entry
  active.subscribers += 1
  let released = false
  const release = () => {
    if (released) return
    released = true
    active.subscribers -= 1
    if (active.subscribers <= 0) {
      if (!active.settled) active.controller.abort()
      if (inflight.get(options.key) === active) inflight.delete(options.key)
    }
  }
  const onAbort = () => release()
  options.signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const value = await withAbort(active.promise, options.signal)
    return { value, stale: false, retrievedAt: Date.now() }
  } catch (error) {
    if (
      previous &&
      options.staleOk !== false &&
      !isAbortError(error) &&
      !options.signal?.aborted
    ) {
      return {
        value: previous.value as T,
        stale: true,
        retrievedAt: previous.storedAt,
      }
    }
    throw error
  } finally {
    options.signal?.removeEventListener('abort', onAbort)
    release()
  }
}

/** Exposed for verification and tests; no UI path clears provider caches. */
export function clearInspectionCache(): void {
  entries.clear()
  for (const entry of inflight.values()) entry.controller.abort()
  inflight.clear()
}
