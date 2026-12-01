import { create } from 'zustand'
import { isBounds, type Bounds, type GeoPoint } from '../data/area'
import type { ZoomTier } from '../data/calamity'

export interface FocusArea {
  /** Camera framing bounds need not be drawn as a selected area. */
  hideBoundary?: boolean
  name: string
  bounds: Bounds
  origin: 'global' | 'reference' | 'custom'
}
export type WorkspaceTab = 'overview' | 'layers' | 'sources'
export type WorkspacePanel = WorkspaceTab | null
export const globalArea: FocusArea = {
  name: 'Global overview',
  origin: 'global',
  bounds: { west: -180, south: -90, east: 180, north: 90 },
}
const FOCUS_VERSION = '2'
const FOCUS_VERSION_KEY = 'globalwatch.focus.version'
function readArea(): FocusArea | null {
  try {
    const value = JSON.parse(
      localStorage.getItem('globalwatch.focus') ?? 'null',
    )
    const area =
      value &&
      typeof value.name === 'string' &&
      value.name.trim() &&
      value.name.length <= 80 &&
      isBounds(value.bounds) &&
      ['global', 'reference', 'custom'].includes(value.origin)
        ? (value as FocusArea)
        : null
    if (!area) return null
    if (localStorage.getItem(FOCUS_VERSION_KEY) !== FOCUS_VERSION) {
      try {
        localStorage.setItem(FOCUS_VERSION_KEY, FOCUS_VERSION)
      } catch {
        /* Version marker is optional. */
      }
      // Country reference extents changed from land to EEZ bounds.
      if (area.origin === 'reference') return null
    }
    return area
  } catch {
    return null
  }
}
interface DashboardState {
  area: FocusArea
  panel: WorkspacePanel
  selecting: boolean
  anchor: GeoPoint | null
  selectionError: string
  selectedEventId: string | null
  selectedHazardId: string | null
  selectedNaturalId: string | null
  selectedFlightId: string | null
  selectedVesselId: string | null
  selectedPlace: { name: string; longitude: number; latitude: number } | null
  hazardScope: 'global' | 'focus'
  showEarthquakes: boolean
  showAreaOutline: boolean
  zoomTier: ZoomTier
  setArea: (area: FocusArea, persist?: boolean) => void
  setPanel: (panel: WorkspacePanel) => void
  beginSelection: () => void
  cancelSelection: () => void
  setAnchor: (point: GeoPoint) => void
  setSelectionError: (message: string) => void
  selectEvent: (id: string) => void
  selectHazard: (id: string) => void
  selectNatural: (id: string) => void
  selectFlight: (id: string) => void
  selectVessel: (id: string) => void
  selectPlace: (place: DashboardState['selectedPlace']) => void
  clearEventSelection: () => void
  setHazardScope: (scope: 'global' | 'focus') => void
  toggleEarthquakes: () => void
  toggleAreaOutline: () => void
  setZoomTier: (tier: ZoomTier) => void
}
const AREA_OUTLINE_KEY = 'globalwatch.areaOutline'
function readAreaOutline(): boolean {
  try {
    return localStorage.getItem(AREA_OUTLINE_KEY) === 'true'
  } catch {
    return false
  }
}
const persisted = readArea()
export const useDashboardStore = create<DashboardState>((set, get) => ({
  area: persisted ?? globalArea,
  panel: null,
  selecting: false,
  anchor: null,
  selectionError: '',
  selectedEventId: null,
  selectedHazardId: null,
  selectedNaturalId: null,
  selectedFlightId: null,
  selectedVesselId: null,
  selectedPlace: null,
  hazardScope: 'global',
  showEarthquakes: true,
  showAreaOutline: readAreaOutline(),
  zoomTier: 'global',
  setArea: (area, persist = true) => {
    if (!isBounds(area.bounds) || !area.name.trim()) return
    const normalized = { ...area, name: area.name.trim().slice(0, 80) }
    set({
      area: normalized,
      selecting: false,
      anchor: null,
      selectionError: '',
      selectedEventId: null,
      selectedHazardId: null,
      selectedNaturalId: null,
      selectedFlightId: null,
      selectedVesselId: null,
      selectedPlace: null,
    })
    if (!persist) return
    try {
      localStorage.setItem('globalwatch.focus', JSON.stringify(normalized))
    } catch {
      /* Focus remains usable in memory. */
    }
  },
  setPanel: (panel) => set({ panel }),
  beginSelection: () =>
    set({
      panel: 'overview',
      selectedEventId: null,
      selectedHazardId: null,
      selectedNaturalId: null,
      selectedFlightId: null,
      selectedVesselId: null,
      selectedPlace: null,
      selecting: true,
      anchor: null,
      selectionError: '',
    }),
  cancelSelection: () =>
    set({ selecting: false, anchor: null, selectionError: '' }),
  setAnchor: (anchor) => set({ anchor, selectionError: '' }),
  setSelectionError: (selectionError) => set({ selectionError }),
  selectEvent: (selectedEventId) =>
    set({
      selectedEventId,
      selectedHazardId: null,
      selectedNaturalId: null,
      selectedFlightId: null,
      selectedVesselId: null,
      selectedPlace: null,
    }),
  selectHazard: (selectedHazardId) =>
    set({
      selectedHazardId,
      selectedEventId: null,
      selectedNaturalId: null,
      selectedFlightId: null,
      selectedVesselId: null,
      selectedPlace: null,
    }),
  selectNatural: (selectedNaturalId) =>
    set({
      selectedNaturalId,
      selectedEventId: null,
      selectedHazardId: null,
      selectedFlightId: null,
      selectedVesselId: null,
      selectedPlace: null,
    }),
  selectFlight: (selectedFlightId) =>
    set({
      selectedFlightId,
      selectedEventId: null,
      selectedHazardId: null,
      selectedNaturalId: null,
      selectedVesselId: null,
      selectedPlace: null,
    }),
  selectVessel: (selectedVesselId) =>
    set({
      selectedVesselId,
      selectedEventId: null,
      selectedHazardId: null,
      selectedNaturalId: null,
      selectedFlightId: null,
      selectedPlace: null,
    }),
  selectPlace: (selectedPlace) =>
    set({
      selectedPlace,
      selectedEventId: null,
      selectedHazardId: null,
      selectedNaturalId: null,
      selectedFlightId: null,
      selectedVesselId: null,
    }),
  clearEventSelection: () =>
    set({
      selectedEventId: null,
      selectedHazardId: null,
      selectedNaturalId: null,
      selectedFlightId: null,
      selectedVesselId: null,
      selectedPlace: null,
    }),
  setHazardScope: (hazardScope) =>
    set({
      hazardScope,
      selectedEventId: null,
      selectedHazardId: null,
      selectedNaturalId: null,
      selectedFlightId: null,
      selectedVesselId: null,
      selectedPlace: null,
    }),
  toggleEarthquakes: () => set({ showEarthquakes: !get().showEarthquakes }),
  toggleAreaOutline: () => {
    const showAreaOutline = !get().showAreaOutline
    set({ showAreaOutline })
    try {
      localStorage.setItem(AREA_OUTLINE_KEY, String(showAreaOutline))
    } catch {
      /* Preference remains usable in memory. */
    }
  },
  setZoomTier: (zoomTier) => {
    if (get().zoomTier !== zoomTier) set({ zoomTier })
  },
}))
