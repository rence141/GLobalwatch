import { create } from 'zustand'
import {
  fetchAddress,
  fetchConditions,
  fetchElevation,
  failed,
  loading,
  ready,
  type Conditions,
  type Elevation,
  type GeoAddress,
  type GeoPoint,
  type Section,
} from '../data/inspect'

export interface InspectionDataset {
  point: GeoPoint
  address: Section<GeoAddress>
  conditions: Section<Conditions>
  elevation: Section<Elevation>
}

interface InspectionState {
  point: GeoPoint | null
  dataset: InspectionDataset | null
  select: (point: GeoPoint) => void
  clear: () => void
}

let generation = 0

function load(point: GeoPoint) {
  const gen = generation
  const patch = (section: Partial<InspectionDataset>) => {
    if (gen !== generation) return // a newer selection superseded this one
    useInspectionStore.setState((state) =>
      state.dataset
        ? { dataset: { ...state.dataset, ...section } }
        : state,
    )
  }
  void fetchAddress(point)
    .then((data) => patch({ address: ready(data) }))
    .catch((error) =>
      patch({
        address: failed(
          error instanceof Error ? error.message : 'Geocoding unavailable',
        ),
      }),
    )
  void fetchConditions(point)
    .then((data) => patch({ conditions: ready(data) }))
    .catch((error) =>
      patch({
        conditions: failed(
          error instanceof Error ? error.message : 'Weather unavailable',
        ),
      }),
    )
  void fetchElevation(point)
    .then((data) => patch({ elevation: ready(data) }))
    .catch((error) =>
      patch({
        elevation: failed(
          error instanceof Error ? error.message : 'Elevation unavailable',
        ),
      }),
    )
}

export const useInspectionStore = create<InspectionState>((set) => ({
  point: null,
  dataset: null,
  select: (point) => {
    generation += 1
    set({
      point,
      dataset: {
        point,
        address: loading(),
        conditions: loading(),
        elevation: loading(),
      },
    })
    load(point)
  },
  clear: () => {
    generation += 1
    set({ point: null, dataset: null })
  },
}))
