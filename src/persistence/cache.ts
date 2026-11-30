import { appConfig } from '../config/app'

export interface CacheEntry<T> {
  id: string
  retrievedAt: number
  data: T
}
const STORE = 'references'

function openCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let blocked = false
    const request = indexedDB.open(appConfig.cacheDatabase, 1)
    request.onupgradeneeded = () =>
      request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      blocked = true
      reject(new Error('Reference cache is blocked by another tab'))
    }
    request.onsuccess = () => {
      if (blocked) {
        request.result.close()
        return
      }
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
  })
}

async function transaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openCache()
  return new Promise<T>((resolve, reject) => {
    try {
      const tx = db.transaction(STORE, mode)
      const request = action(tx.objectStore(STORE))
      // A successful request is not a committed write: resolve only on completion.
      tx.oncomplete = () => {
        db.close()
        resolve(request.result)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error ?? new Error('Reference cache transaction aborted'))
      }
      tx.onerror = () => {
        /* onabort reports the final transaction failure. */
      }
    } catch (error) {
      db.close()
      reject(error)
    }
  })
}

export function readCache<T>(id: string): Promise<CacheEntry<T> | undefined> {
  return transaction(
    'readonly',
    (store) => store.get(id) as IDBRequest<CacheEntry<T> | undefined>,
  )
}
export function writeCache<T>(entry: CacheEntry<T>): Promise<IDBValidKey> {
  return transaction('readwrite', (store) => store.put(entry))
}
