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
import { attachWeather, viirsObservationGap } from '../cesium/weather'
import { useWeatherStore } from '../store/weatherStore'
import { attachInspectionMarker } from '../cesium/inspectionMarker'
import { useInspectionStore } from '../store/inspectionStore'
import { attachVessels } from '../cesium/vessels'
import { attachGfm } from '../cesium/gfm'
import { attachGlobeWeather } from '../cesium/globeWeather'
import { attachUserLocation } from '../cesium/userLocation'
import { attachProvinces } from '../cesium/provinces'
import { attachCityTemperatures } from '../cesium/cityTemperatures'
import { zoomTierFromAltitude } from '../data/calamity'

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
  const [hoverPlace, setHoverPlace] = useState<{
    x: number
    y: number
    text: string
  } | null>(null)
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
    let detachProvinces = () => {}
    let detachCityTemperatures = () => {}
    let detachInspectionMarker = () => {}
    let removeMoveEnd = () => {}
    let removeFirstFrame = () => {}
    let removePerformanceListeners = () => {}
    let handler: C.ScreenSpaceEventHandler | undefined
    let started = false
    let navigationTimer: ReturnType<typeof setTimeout> | undefined
    const cleanup = () => {
      clearTimeout(navigationTimer)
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
      detachProvinces()
      detachCityTemperatures()
      detachInspectionMarker()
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
          // Do not consume a queued geolocation flight during renderer setup:
          // show the initial globe before starting the camera animation.
          navigationTimer = setTimeout(() => {
            detachNavigation = bindNavigation(handleNavigation)
          }, 450)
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
        detachProvinces = attachProvinces(viewer)
        detachCityTemperatures = attachCityTemperatures(viewer)
        detachInspectionMarker = attachInspectionMarker()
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
        const handleNavigation = (destination: import('../cesium/navigation').MapDestination) => {
          if (destination.type === 'point')
            viewer.camera.flyTo({
              destination: C.Cartesian3.fromDegrees(
                destination.longitude,
                destination.latitude,
                150_000,
              ),
              duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : destination.duration ?? 1.6,
              easingFunction: C.EasingFunction.CUBIC_IN_OUT,
            })
          else
            viewer.camera.flyTo({
              destination: C.Rectangle.fromDegrees(
                destination.west,
                destination.south,
                destination.east,
                destination.north,
              ),
              duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : destination.duration ?? 2.5,
              easingFunction: C.EasingFunction.CUBIC_IN_OUT,
            })
        }
        handler = new C.ScreenSpaceEventHandler(viewer.scene.canvas)
        handler.setInputAction((event: { position: C.Cartesian2 }) => {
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
            // Hazard and vehicle pins keep their detail popup and take
            // priority over a coordinate inspection.
            if (typeof id === 'string') {
              useInspectionStore.getState().close()
              state.selectEvent(id)
              return
            }
            if (typeof hazardId === 'string') {
              useInspectionStore.getState().close()
              state.selectHazard(hazardId)
              return
            }
            if (typeof naturalId === 'string') {
              useInspectionStore.getState().close()
              state.selectNatural(naturalId)
              return
            }
            if (typeof flightId === 'string') {
              useInspectionStore.getState().close()
              state.selectFlight(flightId)
              return
            }
            if (typeof vesselId === 'string') {
              useInspectionStore.getState().close()
              state.selectVessel(vesselId)
              return
            }
            if (typeof placeName === 'string' && placeName) {
              const position = picked?.id?.position?.getValue(
                C.JulianDate.now(),
              )
              const carto = position
                ? C.Cartographic.fromCartesian(position)
                : undefined
              if (carto) {
                state.clearEventSelection()
                useInspectionStore.getState().select({
                  longitude: C.Math.toDegrees(carto.longitude),
                  latitude: C.Math.toDegrees(carto.latitude),
                  height: carto.height > 0 ? carto.height : null,
                  label: placeName,
                })
                return
              }
            }
            state.clearEventSelection()
            // Bare-globe click: resolve the coordinate and inspect it.
            const ray = viewer.camera.getPickRay(event.position)
            const hit = ray
              ? viewer.scene.globe.pick(ray, viewer.scene)
              : undefined
            const carto = hit
              ? C.Cartographic.fromCartesian(hit)
              : undefined
            if (carto)
              useInspectionStore.getState().select({
                longitude: C.Math.toDegrees(carto.longitude),
                latitude: C.Math.toDegrees(carto.latitude),
                height: carto.height > 0 ? carto.height : null,
              })
            // Surface coverage gaps honestly instead of implying clear skies.
            const weather = useWeatherStore.getState()
            const viirsActive =
              weather.layers.clouds ||
              weather.layers.thermal ||
              useMapStore.getState().imagery === 'clouds' ||
              useMapStore.getState().imagery === 'thermal'
            if (carto && viirsActive && viirsObservationGap(carto))
              setHoverPlace({
                x: event.position.x,
                y: event.position.y,
                text: 'No current satellite observation available',
              })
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
            setHoverPlace(null)
            return
          }
          const point = C.Cartographic.fromCartesian(position)
          setCoordinates(
            `${C.Math.toDegrees(point.latitude).toFixed(4)}°, ${C.Math.toDegrees(point.longitude).toFixed(4)}° · ${Math.round(point.height)} m`,
          )
          // Cities have no permanent labels — show the name on hover instead.
          const picked = viewer.scene.pick(event.endPosition)
          const kind = picked?.id?.properties?.placeKind?.getValue()
          const name = picked?.id?.properties?.placeName?.getValue()
          setHoverPlace(
            kind === 'city' && typeof name === 'string' && name
              ? { x: event.endPosition.x, y: event.endPosition.y, text: name }
              : null,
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
      {hoverPlace && (
        <div
          className="map-tooltip"
          style={{ left: hoverPlace.x, top: hoverPlace.y }}
        >
          {hoverPlace.text}
        </div>
      )}
    </div>
  )
}
