import { useEffect, useRef, useState } from 'react'
import * as C from 'cesium'
import {
  createViewer,
  destroyViewer,
  applyQuality,
  getViewer,
} from '../cesium/viewer'
import { attachLayers } from '../cesium/layers'
import { bindNavigation } from '../cesium/navigation'
import { useSettingsStore } from '../store/settingsStore'
import { useMapStore } from '../store/mapStore'
import { attachDashboard } from '../cesium/dashboard'
import { useDashboardStore } from '../store/dashboardStore'
import { boundsFromCorners } from '../data/area'
import { attachNaturalHazards } from '../cesium/naturalHazards'
import { attachNaturalEvents } from '../cesium/naturalEvents'
import { attachFlights } from '../cesium/flights'
import { attachWeather } from '../cesium/weather'
import { attachVessels } from '../cesium/vessels'
import { attachGfm } from '../cesium/gfm'
import { attachGlobeWeather } from '../cesium/globeWeather'
import { attachUserLocation } from '../cesium/userLocation'
import { zoomTierFromAltitude } from '../data/calamity'
import { useForecastStore } from '../store/forecastStore'
import { useStreetViewStore } from '../store/streetViewStore'

function applyMode(mode: '2d' | '3d') {
  const viewer = getViewer()
  if (!viewer) return
  if (mode === '2d' && viewer.scene.mode !== C.SceneMode.SCENE2D)
    viewer.scene.morphTo2D(0)
  if (mode === '3d' && viewer.scene.mode !== C.SceneMode.SCENE3D)
    viewer.scene.morphTo3D(0)
}

export function MapViewport() {
  const [failed, setFailed] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const quality = useSettingsStore((s) => s.quality)
  const mode = useMapStore((s) => s.mode)
  const [coordinates, setCoordinates] = useState(
    'Move over the map for coordinates',
  )
  useEffect(() => {
    let detachLayers = () => {}
    let detachNavigation = () => {}
    let detachDashboard = () => {}
    let detachHazards = () => {}
    let detachEvents = () => {}
    let detachFlights = () => {}
    let detachWeather = () => {}
    let detachVessels = () => {}
    let detachGfm = () => {}
    let detachGlobeWeather = () => {}
    let detachUserLocation = () => {}
    let removeMoveEnd = () => {}
    let removeFirstFrame = () => {}
    let removePerformanceListeners = () => {}
    let handler: C.ScreenSpaceEventHandler | undefined
    let started = false
    const cleanup = () => {
      removeFirstFrame()
      removePerformanceListeners()
      removeMoveEnd()
      if (handler && !handler.isDestroyed()) handler.destroy()
      detachNavigation()
      detachDashboard()
      detachHazards()
      detachEvents()
      detachFlights()
      detachWeather()
      detachVessels()
      detachGfm()
      detachGlobeWeather()
      detachUserLocation()
      detachLayers()
      if (started) {
        destroyViewer()
        started = false
      }
    }
    // StrictMode can clean up before this frame: do not initialize WebGL twice.
    const frame = requestAnimationFrame(() => {
      try {
        if (!containerRef.current) return
        const viewer = createViewer(containerRef.current)
        started = true
        applyQuality(useSettingsStore.getState().quality)
        const updateQuality = () => applyQuality(useSettingsStore.getState().quality)
        const updateVisibility = () => {
          viewer.useDefaultRenderLoop = !document.hidden
          if (!document.hidden) viewer.scene.requestRender()
        }
        const mobileQuery = window.matchMedia('(max-width: 900px), (pointer: coarse)')
        mobileQuery.addEventListener('change', updateQuality)
        document.addEventListener('visibilitychange', updateVisibility)
        updateVisibility()
        removePerformanceListeners = () => {
          mobileQuery.removeEventListener('change', updateQuality)
          document.removeEventListener('visibilitychange', updateVisibility)
        }
        applyMode(useMapStore.getState().mode)
        removeFirstFrame = viewer.scene.postRender.addEventListener(() => {
          performance.mark('globalwatch:map-first-frame')
          removeFirstFrame()
        })
        detachLayers = attachLayers(viewer)
        detachDashboard = attachDashboard(viewer)
        detachHazards = attachNaturalHazards(viewer)
        detachEvents = attachNaturalEvents(viewer)
        detachFlights = attachFlights(viewer)
        detachWeather = attachWeather(viewer)
        detachVessels = attachVessels(viewer)
        detachGfm = attachGfm(viewer)
        detachGlobeWeather = attachGlobeWeather(viewer)
        detachUserLocation = attachUserLocation()
        removeMoveEnd = viewer.camera.moveEnd.addEventListener(() => {
          const carto = viewer.camera.positionCartographic
          const altitude = carto ? Math.max(0, carto.height) : 0
          useDashboardStore
            .getState()
            .setZoomTier(zoomTierFromAltitude(altitude))
        })
        const carto = viewer.camera.positionCartographic
        if (carto)
          useDashboardStore
            .getState()
            .setZoomTier(zoomTierFromAltitude(Math.max(0, carto.height)))
        detachNavigation = bindNavigation((destination) => {
          if (destination.type === 'point')
            viewer.camera.flyTo({
              destination: C.Cartesian3.fromDegrees(
                destination.longitude,
                destination.latitude,
                150_000,
              ),
              duration: 1,
            })
          else
            viewer.camera.flyTo({
              destination: C.Rectangle.fromDegrees(
                destination.west,
                destination.south,
                destination.east,
                destination.north,
              ),
              duration: 1,
            })
        })
        handler = new C.ScreenSpaceEventHandler(viewer.scene.canvas)
        handler.setInputAction((event: { position: C.Cartesian2 }) => {
          if (useStreetViewStore.getState().picking) {
            const ray = viewer.camera.getPickRay(event.position)
            const position = ray ? viewer.scene.globe.pick(ray, viewer.scene) : undefined
            if (position) {
              const point = C.Cartographic.fromCartesian(position)
              useStreetViewStore.setState({ picking: false, point: {
                latitude: C.Math.toDegrees(point.latitude),
                longitude: C.Math.toDegrees(point.longitude),
              } })
            }
            return
          }
          const state = useDashboardStore.getState()
          if (!state.selecting) {
            const picked = viewer.scene.pick(event.position)
            const id = picked?.id?.properties?.earthquakeId?.getValue()
            const hazardId = picked?.id?.properties?.hazardId?.getValue()
            const naturalId =
              picked?.id?.properties?.naturalEventId?.getValue()
            const flightId = picked?.id?.properties?.flightId?.getValue()
            const vesselId = picked?.id?.properties?.vesselId?.getValue()
            const placeName = picked?.id?.properties?.placeName?.getValue()
            if (typeof id === 'string') state.selectEvent(id)
            else if (typeof hazardId === 'string') state.selectHazard(hazardId)
            else if (typeof naturalId === 'string')
              state.selectNatural(naturalId)
            else if (typeof flightId === 'string') state.selectFlight(flightId)
            else if (typeof vesselId === 'string') state.selectVessel(vesselId)
            else if (typeof placeName === 'string' && placeName) {
              const position = picked?.id?.position?.getValue(
                C.JulianDate.now(),
              )
              const carto = position
                ? C.Cartographic.fromCartesian(position)
                : undefined
              if (carto) {
                const place = {
                  name: placeName,
                  longitude: C.Math.toDegrees(carto.longitude),
                  latitude: C.Math.toDegrees(carto.latitude),
                }
                state.selectPlace(place)
                void useForecastStore
                  .getState()
                  .loadPlace(place.latitude, place.longitude)
              } else state.clearEventSelection()
            } else state.clearEventSelection()
            return
          }
          const ray = viewer.camera.getPickRay(event.position)
          const position = ray
            ? viewer.scene.globe.pick(ray, viewer.scene)
            : undefined
          if (!position) {
            state.setSelectionError('Choose a location on the Earth.')
            return
          }
          const point = C.Cartographic.fromCartesian(position)
          const corner = {
            longitude: C.Math.toDegrees(point.longitude),
            latitude: C.Math.toDegrees(point.latitude),
          }
          if (!state.anchor) {
            state.setAnchor(corner)
            return
          }
          try {
            state.setArea({
              name: 'Custom map area',
              origin: 'custom',
              bounds: boundsFromCorners(state.anchor, corner),
            })
          } catch (error) {
            state.setSelectionError(
              error instanceof Error ? error.message : 'Area selection failed',
            )
          }
        }, C.ScreenSpaceEventType.LEFT_CLICK)
        let lastUpdate = 0
        handler.setInputAction((event: { endPosition: C.Cartesian2 }) => {
          // Touch dragging is navigation; avoid terrain raycasts and React
          // coordinate updates while a phone is already rendering the globe.
          if (window.matchMedia('(hover: none)').matches) return
          if (performance.now() - lastUpdate < 80) return
          lastUpdate = performance.now()
          const ray = viewer.camera.getPickRay(event.endPosition)
          const position = ray
            ? viewer.scene.globe.pick(ray, viewer.scene)
            : undefined
          if (!position) {
            setCoordinates('Outside globe')
            return
          }
          const point = C.Cartographic.fromCartesian(position)
          setCoordinates(
            `${C.Math.toDegrees(point.latitude).toFixed(4)}°, ${C.Math.toDegrees(point.longitude).toFixed(4)}° · ${Math.round(point.height)} m`,
          )
        }, C.ScreenSpaceEventType.MOUSE_MOVE)
      } catch {
        cleanup()
        setFailed(true)
      }
    })
    return () => {
      cancelAnimationFrame(frame)
      cleanup()
    }
  }, [])
  useEffect(() => {
    applyQuality(quality)
  }, [quality])
  useEffect(() => {
    applyMode(mode)
  }, [mode])
  if (failed)
    return (
      <div className="viewport map-loading" role="alert">
        Map renderer unavailable.{' '}
        <button className="btn" onClick={() => location.reload()}>
          Reload map
        </button>
      </div>
    )
  return (
    <div className="viewport">
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />
      <output className="map-coordinates">{coordinates}</output>
    </div>
  )
}
