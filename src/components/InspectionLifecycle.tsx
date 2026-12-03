import { useEffect } from 'react'
import { useDashboardStore } from '../store/dashboardStore'
import { useGlobeWeatherStore } from '../store/globeWeatherStore'
import { useInspectionStore } from '../store/inspectionStore'
import { useMapStore } from '../store/mapStore'
import { useWeatherStore } from '../store/weatherStore'

/**
 * Keeps the inspection card aligned with the basemap and active analysis
 * layers. A basemap change clears an explicit analysis tab; layer changes
 * re-derive the automatic context without discarding an explicit tab.
 */
export function InspectionLifecycle() {
  useEffect(() => {
    const sync = () => useInspectionStore.getState().syncMode()
    const stops = [
      useMapStore.subscribe(sync),
      useWeatherStore.subscribe(sync),
      useGlobeWeatherStore.subscribe(sync),
    ]
    const stopSelection = useDashboardStore.subscribe((state, previous) => {
      const selected =
        state.selectedEventId ||
        state.selectedHazardId ||
        state.selectedNaturalId ||
        state.selectedFlightId ||
        state.selectedVesselId ||
        state.selectedPlace
      const previouslySelected =
        previous.selectedEventId ||
        previous.selectedHazardId ||
        previous.selectedNaturalId ||
        previous.selectedFlightId ||
        previous.selectedVesselId ||
        previous.selectedPlace
      if ((selected && !previouslySelected) || (state.selecting && !previous.selecting))
        useInspectionStore.getState().close()
    })
    return () => {
      for (const stop of stops) stop()
      stopSelection()
    }
  }, [])
  return null
}
