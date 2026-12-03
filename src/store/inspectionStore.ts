import { create } from 'zustand'
import { inspectLocation, type InspectionUpdate } from '../inspection/compose'
import { autoInspectionMode } from '../inspection/modes'
import type {
  GeocodeResult,
  InspectionCard,
  InspectionMode,
  InspectionPoint,
  InspectionStatus,
  Supplement,
} from '../inspection/types'
import { useMapStore } from './mapStore'

interface InspectionState {
  open: boolean
  point: InspectionPoint | null
  mode: InspectionMode | null
  /** Explicit analysis tab; cleared when the basemap changes. */
  override: InspectionMode | null
  card: InspectionCard | null
  place: GeocodeResult | null
  placeStatus: 'idle' | 'loading' | 'ready' | 'error'
  supplements: Supplement[]
  status: InspectionStatus
  error: string
  select: (point: InspectionPoint) => void
  close: () => void
  setMode: (mode: InspectionMode) => void
  retry: () => void
  syncMode: () => void
}

let generation = 0
let controller: AbortController | null = null
let lastAutoMode = autoInspectionMode()
let lastImagery = useMapStore.getState().imagery

function normalizePoint(point: InspectionPoint): InspectionPoint | null {
  if (
    !Number.isFinite(point.longitude) ||
    !Number.isFinite(point.latitude) ||
    Math.abs(point.longitude) > 180 ||
    Math.abs(point.latitude) > 90
  )
    return null
  return {
    longitude: point.longitude,
    latitude: point.latitude,
    height:
      point.height !== null && Number.isFinite(point.height)
        ? point.height
        : null,
    label: point.label,
  }
}

function applyUpdate(gen: number, update: InspectionUpdate) {
  if (gen !== generation) return
  useInspectionStore.setState((state) => {
    if (update.card) {
      return {
        card: update.card,
        status: update.card.status,
        error: update.card.error,
      }
    }
    if (update.place !== undefined || update.placeStatus !== undefined) {
      return {
        place: update.place !== undefined ? update.place : state.place,
        placeStatus: update.placeStatus ?? state.placeStatus,
      }
    }
    if (update.supplement) {
      const supplement = update.supplement
      const supplements = state.supplements.filter(
        (entry) => entry.mode !== supplement.mode,
      )
      return { supplements: [...supplements, supplement].slice(0, 3) }
    }
    return state
  })
}

function run(point: InspectionPoint, mode: InspectionMode, override: InspectionMode | null) {
  generation += 1
  const gen = generation
  controller?.abort()
  const next = new AbortController()
  controller = next
  lastImagery = useMapStore.getState().imagery
  useInspectionStore.setState({
    open: true,
    point,
    mode,
    override,
    card: null,
    place: null,
    placeStatus: 'loading',
    supplements: [],
    status: 'loading',
    error: '',
  })
  void inspectLocation(point, mode, next.signal, (update) =>
    applyUpdate(gen, update),
  ).finally(() => {
    if (gen === generation) controller = null
  })
}

export const useInspectionStore = create<InspectionState>((set, get) => ({
  open: false,
  point: null,
  mode: null,
  override: null,
  card: null,
  place: null,
  placeStatus: 'idle',
  supplements: [],
  status: 'loading',
  error: '',
  select: (point) => {
    const normalized = normalizePoint(point)
    if (!normalized) return
    const auto = autoInspectionMode()
    lastAutoMode = auto
    const mode = get().override ?? auto
    run(normalized, mode, get().override)
  },
  close: () => {
    generation += 1
    controller?.abort()
    controller = null
    set({
      open: false,
      point: null,
      mode: null,
      override: null,
      card: null,
      place: null,
      placeStatus: 'idle',
      supplements: [],
      status: 'loading',
      error: '',
    })
  },
  setMode: (mode) => {
    const point = get().point
    set({ override: mode, mode })
    if (point) run(point, mode, mode)
  },
  retry: () => {
    const point = get().point
    if (!point) return
    run(point, get().mode ?? autoInspectionMode(), get().override)
  },
  syncMode: () => {
    const auto = autoInspectionMode()
    const imagery = useMapStore.getState().imagery
    const basemapChanged = imagery !== lastImagery
    lastImagery = imagery
    const autoChanged = auto !== lastAutoMode
    lastAutoMode = auto
    const state = get()
    if (basemapChanged) {
      if (state.override) set({ override: null })
      if (state.point) run(state.point, auto, null)
      return
    }
    if (!autoChanged) return
    if (state.override) return
    if (state.point) run(state.point, auto, null)
  },
}))
