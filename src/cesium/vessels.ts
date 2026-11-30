import * as C from 'cesium'
import { useVesselStore } from '../store/vesselStore'
import { useDashboardStore } from '../store/dashboardStore'
import { useMapStore } from '../store/mapStore'
import { isFacingCamera } from './visibility'

/**
 * Live AIS vessels from the /api/aisstream relay. Positions are
 * receiver-reported; icons are oriented by course over ground.
 */

const VESSEL_ICON = `${import.meta.env.BASE_URL}icons/vessel.svg`
const ICON_SIZE = 18
const ICON_SIZE_SELECTED = 26
const MAX_RENDERED = 600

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

export function attachVessels(viewer: C.Viewer): () => void {
  const source = new C.CustomDataSource('ais-vessels')
  void viewer.dataSources.add(source)
  let disposed = false

  function draw() {
    if (disposed || viewer.isDestroyed()) return
    source.entities.removeAll()
    const feed = useVesselStore.getState(),
      dashboard = useDashboardStore.getState()
    if (feed.enabled && feed.vessels.length) {
      const terrain = useMapStore.getState().terrain
      const reference = terrain
        ? C.HeightReference.CLAMP_TO_GROUND
        : C.HeightReference.NONE
      const showLabels = dashboard.zoomTier !== 'global'
      const candidates = feed.vessels.filter(
        (vessel) =>
          inView(viewer, vessel.longitude, vessel.latitude) &&
          isFacingCamera(viewer, vessel.longitude, vessel.latitude),
      )
      for (const vessel of candidates.slice(0, MAX_RENDERED)) {
        const selected = dashboard.selectedVesselId === vessel.mmsi
        const size = selected ? ICON_SIZE_SELECTED : ICON_SIZE
        const heading = vessel.cogDeg ?? vessel.headingDeg ?? null
        const label =
          vessel.name ??
          vessel.callsign ??
          `MMSI ${vessel.mmsi}`
        source.entities.add({
          id: `vessel:${vessel.mmsi}`,
          name: label,
          properties: { vesselId: vessel.mmsi },
          position: C.Cartesian3.fromDegrees(
            vessel.longitude,
            vessel.latitude,
          ),
          billboard: {
            image: VESSEL_ICON,
            width: size,
            height: Math.round((size * 37) / 32),
            heightReference: reference,
            verticalOrigin: C.VerticalOrigin.CENTER,
            // Icon points up = north; billboard rotation is counterclockwise.
            rotation: heading === null ? 0 : C.Math.toRadians(-heading),
            disableDepthTestDistance: 0,
          },
          label: {
            text: label.slice(0, 40),
            show: (selected || showLabels) && dashboard.zoomTier !== 'global',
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
              3_000_000,
            ),
          },
        })
      }
    }
    viewer.scene.requestRender()
  }

  const stopFeed = useVesselStore.subscribe((state, previous) => {
    if (
      state.vessels !== previous.vessels ||
      state.enabled !== previous.enabled
    )
      draw()
  })
  const stopDashboard = useDashboardStore.subscribe((state, previous) => {
    if (
      state.selectedVesselId !== previous.selectedVesselId ||
      state.zoomTier !== previous.zoomTier
    )
      draw()
  })
  const stopMap = useMapStore.subscribe((state, previous) => {
    if (state.terrain !== previous.terrain) draw()
  })
  const removeMoveEnd = viewer.camera.moveEnd.addEventListener(draw)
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
