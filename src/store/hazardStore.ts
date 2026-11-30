import { create } from 'zustand'
import {
  hazardTypes,
  parseHazardFeed,
  type HazardType,
  type HazardSnapshot,
} from '../data/hazards'
import { useProviderStore } from './providerStore'

export interface HazardFeed {
  state: 'idle' | 'loading' | 'ready' | 'cached' | 'error'
  snapshot: HazardSnapshot | null
  error: string
}
interface HazardState {
  enabled: boolean
  visible: Record<HazardType, boolean>
  feeds: Record<HazardType, HazardFeed>
  setEnabled: (enabled: boolean) => void
  toggle: (type: HazardType) => void
  refresh: () => Promise<void>
}
const key = 'globalwatch.monitoring.hazards'
function enabledByDefault() {
  try {
    return localStorage.getItem(key) !== 'false'
  } catch {
    return true
  }
}
let generation = 0
const controllers = new Map<HazardType, AbortController>()
const idle = (): HazardFeed => ({ state: 'idle', snapshot: null, error: '' })
export const useHazardStore = create<HazardState>((set, get) => ({
  enabled: enabledByDefault(),
  visible: { FL: true, TC: true, VO: true },
  feeds: { FL: idle(), TC: idle(), VO: idle() },
  setEnabled: (enabled) => {
    generation++
    for (const controller of controllers.values()) controller.abort()
    controllers.clear()
    set((state) => ({
      enabled,
      feeds: {
        FL: { ...state.feeds.FL, state: 'idle' },
        TC: { ...state.feeds.TC, state: 'idle' },
        VO: { ...state.feeds.VO, state: 'idle' },
      },
    }))
    if (!enabled)
      for (const type of hazardTypes)
        useProviderStore.getState().remove(`gdacs${type}`)
    try {
      localStorage.setItem(key, String(enabled))
    } catch {
      /* Session state still works. */
    }
  },
  toggle: (type) =>
    set((state) => ({
      visible: { ...state.visible, [type]: !state.visible[type] },
    })),
  refresh: async () => {
    if (!get().enabled) return
    const current = generation
    await Promise.all(
      hazardTypes.map(async (type) => {
        if (controllers.has(type)) return
        const controller = new AbortController()
        controllers.set(type, controller)
        const timeout = setTimeout(() => controller.abort(), 15_000)
        set((state) => ({
          feeds: {
            ...state.feeds,
            [type]: { ...state.feeds[type], state: 'loading', error: '' },
          },
        }))
        const provider = `gdacs${type}` as const
        useProviderStore
          .getState()
          .update(provider, {
            state: 'loading',
            retrievedAt: get().feeds[type].snapshot?.retrievedAt ?? null,
          })
        try {
          const response = await fetch(
            `${import.meta.env.BASE_URL}api/hazards/gdacs/${type}`,
            { signal: controller.signal },
          )
          if (!response.ok) throw new Error('GDACS source unavailable')
          const snapshot = parseHazardFeed(await response.json(), type)
          if (current !== generation || !get().enabled) return
          const state = snapshot.stale ? 'cached' : 'ready'
          set((value) => ({
            feeds: { ...value.feeds, [type]: { state, snapshot, error: '' } },
          }))
          useProviderStore
            .getState()
            .update(provider, {
              state,
              retrievedAt: snapshot.retrievedAt,
              message: snapshot.stale
                ? 'Source refresh failed; cached model/report locations are not current coverage.'
                : 'GDACS model/report locations; not official Philippine warnings or measured inundation.',
            })
        } catch {
          if (current !== generation || !get().enabled) return
          const error = 'Source unavailable; current coverage is unknown.'
          set((state) => ({
            feeds: {
              ...state.feeds,
              [type]: { ...state.feeds[type], state: 'error', error },
            },
          }))
          useProviderStore
            .getState()
            .update(provider, {
              state: 'error',
              retrievedAt: get().feeds[type].snapshot?.retrievedAt ?? null,
              message: error,
            })
        } finally {
          clearTimeout(timeout)
          if (controllers.get(type) === controller) controllers.delete(type)
        }
      }),
    )
  },
}))
