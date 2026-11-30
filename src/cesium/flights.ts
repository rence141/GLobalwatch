import * as C from 'cesium'
import { useFlightStore } from '../store/flightStore'
import { useDashboardStore } from '../store/dashboardStore'
import { useMapStore } from '../store/mapStore'
import { isFacingCamera } from './visibility'

/**
 * Live ADS-B aircraft from adsb.lol. Positions are receiver reports, not
 * official ATC data. Aircraft render at reported altitude; ground traffic is
 * clamped to the surface.
 */

const AIRCRAFT_ICON = `${import.meta.env.BASE_URL}icons/aircraft.svg`
const ICON_SIZE = 18
const ICON_SIZE_SELECTED = 26
const MAX_RENDERED = 500
const REFRESH_MIN_INTERVAL_MS = 20_000

function inView(
  viewer: C.Viewer,
  longitude: number,
  latitude: number,
): boolean {
  const rect = viewer.camera.computeViewRectangle(C.Ellipsoid.WGS84)
  if (!rect) return true
  const lon =
    rect.west <= rect.east
      ? longitude >= rect.west && longitude <= rect.east
      : longitude >= rect.west || longitude <= rect.east
  return lon && latitude >= rect.south && latitude <= rect.north
}

function viewCenter(viewer: C.Viewer) {
  const rect = viewer.camera.computeViewRectangle(C.Ellipsoid.WGS84)
  if (!rect) return null
  const lon = rect.west <= rect.east ? (rect.west + rect.east) / 2 : 0
  const lat = (rect.south + rect.north) / 2
  // Rough radius: half the view width in degrees → nautical miles.
  const widthDeg =
    rect.west <= rect.east ? rect.east - rect.west : 360 - rect.west + rect.east
  // Whole-globe or degenerate views produce meaningless query centers.
  if (widthDeg >= 350) return null
  const radiusNm = Math.min(600, Math.max(60, (widthDeg / 2) * 60))
  return { latitude: lat, longitude: lon, radiusNm }
}

export function attachFlights(viewer: C.Viewer): () => void {
  const source = new C.CustomDataSource('live-flights')
  void viewer.dataSources.add(source)
  let disposed = false
  let lastFetch = 0

  function draw() {
    if (disposed || viewer.isDestroyed()) return
    source.entities.removeAll()
    const feed = useFlightStore.getState(),
      dashboard = useDashboardStore.getState()
    if (feed.enabled && feed.snapshot) {
      const terrain = useMapStore.getState().terrain
      const showLabels = dashboard.zoomTier !== 'global'
      const candidates = feed.snapshot.aircraft.filter(
        (aircraft) =>
          inView(viewer, aircraft.longitude, aircraft.latitude) &&
          isFacingCamera(viewer, aircraft.longitude, aircraft.latitude),
      )
      for (const aircraft of candidates.slice(0, MAX_RENDERED)) {
        const selected = dashboard.selectedFlightId === aircraft.id
        const size = selected ? ICON_SIZE_SELECTED : ICON_SIZE
        const height = aircraft.onGround
          ? 0
          : (aircraft.altitudeM ?? 0)
        source.entities.add({
          id: `flight:${aircraft.id}`,
          name: aircraft.callsign,
          properties: { flightId: aircraft.id },
          position: C.Cartesian3.fromDegrees(
            aircraft.longitude,
            aircraft.latitude,
            height,
          ),
          billboard: {
            image: AIRCRAFT_ICON,
            width: size,
            height: Math.round((size * 37) / 32),
            heightReference: aircraft.onGround
              ? terrain
                ? C.HeightReference.CLAMP_TO_GROUND
                : C.HeightReference.NONE
              : C.HeightReference.NONE,
            verticalOrigin: C.VerticalOrigin.CENTER,
            // Icon points up = north; billboard rotation is counterclockwise.
            rotation: aircraft.headingDeg
              ? C.Math.toRadians(-aircraft.headingDeg)
              : 0,
            disableDepthTestDistance: 0,
          },
          label: {
            text: aircraft.callsign,
            show: (selected || showLabels) && aircraft.altitudeFt !== null,
            font: '11px sans-serif',
            fillColor: C.Color.WHITE,
            outlineColor: C.Color.BLACK,
            outlineWidth: 3,
            style: C.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new C.Cartesian2(0, -14),
            horizontalOrigin: C.HorizontalOrigin.CENTER,
            verticalOrigin: C.VerticalOrigin.BOTTOM,
            distanceDisplayCondition: new C.DistanceDisplayCondition(
              0,
              4_000_000,
            ),
          },
        })
      }
    }
    viewer.scene.requestRender()
  }

  function refreshForView() {
    const center = viewCenter(viewer)
    if (center) void useFlightStore.getState().refresh(center)
  }

  const onMoveEnd = () => {
    draw()
    const now = Date.now()
    if (now - lastFetch > REFRESH_MIN_INTERVAL_MS) {
      lastFetch = now
      refreshForView()
    }
  }
  const removeMoveEnd = viewer.camera.moveEnd.addEventListener(onMoveEnd)

  const stopFeed = useFlightStore.subscribe((state, previous) => {
    if (
      state.snapshot !== previous.snapshot ||
      state.enabled !== previous.enabled
    )
      draw()
  })
  const stopDashboard = useDashboardStore.subscribe((state, previous) => {
    if (
      state.selectedFlightId !== previous.selectedFlightId ||
      state.zoomTier !== previous.zoomTier
    )
      draw()
  })
  const stopMap = useMapStore.subscribe((state, previous) => {
    if (state.terrain !== previous.terrain) draw()
  })
  draw()
  return () => {
    disposed = true
    removeMoveEnd()
    stopFeed()
    stopDashboard()
    stopMap()
    if (!viewer.isDestroyed()) viewer.dataSources.remove(source, true)
  }
}
