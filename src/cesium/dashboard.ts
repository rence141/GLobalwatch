import * as C from 'cesium'
import { useDashboardStore } from '../store/dashboardStore'
import { useEarthquakeStore } from '../store/earthquakeStore'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import {
  geometryStats,
  type GeoPolygonGeometry,
  type LngLat,
} from '../data/area'
import { areaContainsPointCached } from './areaCache'
import { getCachedCountryPolygon, loadEezPolygons } from '../data/eez'
import { ZOOM_TIER_INFO } from '../data/calamity'
import { CALAMITY_ICONS } from '../data/mapIcons'
import { isFacingCamera } from './visibility'

const AREA_COLOR = C.Color.fromCssColorString('#38bdf8')
const AREA_FILL = AREA_COLOR.withAlpha(0.055)

function ringToCartesians(ring: readonly LngLat[]): C.Cartesian3[] {
  const flat: number[] = []
  for (const [longitude, latitude] of ring) {
    flat.push(longitude, latitude)
  }
  return C.Cartesian3.fromDegreesArray(flat)
}

function addRectangleArea(
  areas: C.CustomDataSource,
  name: string,
  bounds: { west: number; south: number; east: number; north: number },
) {
  areas.entities.add({
    name: `${name} — area of interest, not a jurisdiction`,
    rectangle: {
      coordinates: C.Rectangle.fromDegrees(
        bounds.west,
        bounds.south,
        bounds.east,
        bounds.north,
      ),
      height: 0,
      fill: false,
      material: AREA_FILL,
      outline: true,
      outlineColor: AREA_COLOR,
    },
  })
}

function addPolygonArea(
  areas: C.CustomDataSource,
  name: string,
  geometry: GeoPolygonGeometry,
  clampToGround: boolean,
) {
  const polygons =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  const heightReference = clampToGround
    ? C.HeightReference.CLAMP_TO_GROUND
    : C.HeightReference.NONE
  const entityName = `${name} — area of interest, not a jurisdiction`

  for (const rings of polygons) {
    if (rings.length === 0 || rings[0].length < 3) continue
    const [outer, ...holes] = rings
    const outerPositions = ringToCartesians(outer)
    const holeHierarchies = holes
      .filter((hole) => hole.length >= 3)
      .map((hole) => new C.PolygonHierarchy(ringToCartesians(hole)))

    areas.entities.add({
      name: entityName,
      polygon: {
        hierarchy: new C.PolygonHierarchy(outerPositions, holeHierarchies),
        height: 0,
        heightReference,
        fill: true,
        material: AREA_FILL,
        outline: false,
      },
      polyline: {
        positions: outerPositions,
        width: 2,
        material: AREA_COLOR,
        clampToGround,
      },
    })

    for (const hole of holes) {
      if (hole.length < 3) continue
      areas.entities.add({
        name: entityName,
        polyline: {
          positions: ringToCartesians(hole),
          width: 2,
          material: AREA_COLOR,
          clampToGround,
        },
      })
    }
  }
}

export function attachDashboard(viewer: C.Viewer): () => void {
  let disposed = false
  const areas = new C.CustomDataSource('area-of-interest')
  const reports = new C.CustomDataSource('earthquake-reports')
  void viewer.dataSources.add(areas)
  void viewer.dataSources.add(reports)
  let previousArea: unknown, previousAnchor: unknown
  let previousOutline: boolean | undefined
  let eezLoadFailed = false

  function drawArea(force = false) {
    if (disposed || viewer.isDestroyed()) return
    const state = useDashboardStore.getState()
    viewer.canvas.style.cursor = state.selecting ? 'crosshair' : ''
    if (
      !force &&
      state.area === previousArea &&
      state.anchor === previousAnchor &&
      state.showAreaOutline === previousOutline
    )
      return
    previousArea = state.area
    previousAnchor = state.anchor
    previousOutline = state.showAreaOutline
    areas.entities.removeAll()

    const clampToGround = useMapStore.getState().terrain
    const showOutline = state.showAreaOutline && !state.area.hideBoundary
    if (state.area.origin === 'reference') {
      const polygon = getCachedCountryPolygon(state.area.name)
      if (polygon) {
        const stats = geometryStats(polygon)
        // Very dense boundaries exceed Cesium's tessellation limits; fall
        // back to the area rectangle rather than failing the geometry worker.
        if (showOutline)
          if (stats.vertices > 2500 || stats.span > 170)
            addRectangleArea(areas, state.area.name, state.area.bounds)
          else addPolygonArea(areas, state.area.name, polygon, clampToGround)
      } else if (eezLoadFailed) {
        if (showOutline)
          addRectangleArea(areas, state.area.name, state.area.bounds)
      } else {
        const requestedArea = state.area
        loadEezPolygons()
          .then((polygons) => {
            if (disposed || viewer.isDestroyed()) return
            if (useDashboardStore.getState().area !== requestedArea) return
            if (polygons[requestedArea.name]) {
              drawArea(true)
              drawReports()
            } else if (showOutline) {
              addRectangleArea(areas, requestedArea.name, requestedArea.bounds)
              viewer.scene.requestRender()
            }
          })
          .catch(() => {
            if (disposed || viewer.isDestroyed()) return
            eezLoadFailed = true
            if (useDashboardStore.getState().area === requestedArea) {
              drawArea(true)
            }
          })
      }
    } else if (state.area.origin === 'custom' && showOutline) {
      addRectangleArea(areas, state.area.name, state.area.bounds)
    }

    if (state.anchor)
      areas.entities.add({
        name: 'First selection corner',
        position: C.Cartesian3.fromDegrees(
          state.anchor.longitude,
          state.anchor.latitude,
        ),
        point: {
          pixelSize: 10,
          color: C.Color.YELLOW,
          outlineColor: C.Color.BLACK,
          outlineWidth: 2,
        },
      })
    viewer.scene.requestRender()
  }
  function drawReports() {
    if (disposed || viewer.isDestroyed()) return
    reports.entities.removeAll()
    const dashboard = useDashboardStore.getState(),
      feed = useEarthquakeStore.getState()
    if (feed.enabled && dashboard.showEarthquakes && feed.snapshot) {
      const reference = useMapStore.getState().terrain
        ? C.HeightReference.CLAMP_TO_GROUND
        : C.HeightReference.NONE
      const minMagnitude =
        dashboard.zoomTier === 'global'
          ? ZOOM_TIER_INFO.global.minMagnitudeGlobalFilter
          : 0
      const viewRect = viewer.camera.computeViewRectangle(C.Ellipsoid.WGS84)
      const polygon =
        dashboard.hazardScope === 'focus' &&
        dashboard.area.origin === 'reference'
          ? getCachedCountryPolygon(dashboard.area.name)
          : null
      const candidates: typeof feed.snapshot.reports = []
      for (const report of feed.snapshot.reports) {
        if ((report.magnitude ?? 0) < minMagnitude) continue
        if (viewRect) {
          const lon =
            viewRect.west <= viewRect.east
              ? report.longitude >= viewRect.west &&
                report.longitude <= viewRect.east
              : report.longitude >= viewRect.west ||
                report.longitude <= viewRect.east
          if (
            !lon ||
            report.latitude < viewRect.south ||
            report.latitude > viewRect.north
          )
            continue
        }
        if (!isFacingCamera(viewer, report.longitude, report.latitude))
          continue
        if (
          dashboard.hazardScope === 'focus' &&
          !areaContainsPointCached(
            dashboard.area,
            report.longitude,
            report.latitude,
            polygon,
          )
        )
          continue
        candidates.push(report)
      }
      // The month feed can yield thousands of reports; cap rendered markers,
      // keeping the strongest magnitudes and any selected event.
      const MAX_REPORTS = 1200
      const selected = candidates.find(
        (report) => report.id === dashboard.selectedEventId,
      )
      const rendered =
        candidates.length > MAX_REPORTS
          ? [
              ...(selected ? [selected] : []),
              ...candidates
                .filter((report) => report !== selected)
                .sort((a, b) => (b.magnitude ?? 0) - (a.magnitude ?? 0))
                .slice(0, MAX_REPORTS - (selected ? 1 : 0)),
            ]
          : candidates
      for (const report of rendered) {
        const isSelected = report.id === dashboard.selectedEventId
        const magnitude = report.magnitude ?? 2
        const iconWidth = isSelected
          ? 34
          : Math.min(30, Math.max(18, 12 + magnitude * 2.4))
        // Estimated epicentral area — not an official ShakeMap or warning zone.
        const epicenterRadiusM =
          (15 + magnitude * 30) * 1000 * (isSelected ? 1 : 0.8)
        reports.entities.add({
          id: `earthquake:${report.id}`,
          name: report.place,
          properties: { earthquakeId: report.id },
          position: C.Cartesian3.fromDegrees(report.longitude, report.latitude),
          ellipse: {
            show: isSelected || magnitude >= 5,
            semiMajorAxis: epicenterRadiusM,
            semiMinorAxis: epicenterRadiusM,
            material: C.Color.ORANGE.withAlpha(isSelected ? 0.12 : 0.06),
            outline: true,
            outlineColor: C.Color.ORANGE.withAlpha(0.5),
            height: 0,
            heightReference: reference,
          },
          billboard: {
            image: CALAMITY_ICONS.earthquake,
            width: iconWidth,
            height: Math.round((iconWidth * 37) / 32),
            heightReference: reference,
            // Teardrop tip sits on the epicenter.
            verticalOrigin: C.VerticalOrigin.BOTTOM,
            disableDepthTestDistance: 0,
          },
          label: {
            text: `M ${report.magnitude === null ? '?' : report.magnitude.toFixed(1)}`,
            show: useSettingsStore.getState().showEntityLabels,
            distanceDisplayCondition: new C.DistanceDisplayCondition(
              0,
              isSelected
                ? 25_000_000
                : (report.magnitude ?? 0) >= 5
                  ? 8_000_000
                  : (report.magnitude ?? 0) >= 4.5
                    ? 4_000_000
                    : 1_500_000,
            ),
            font: '12px sans-serif',
            pixelOffset: new C.Cartesian2(14, 2),
            horizontalOrigin: C.HorizontalOrigin.LEFT,
            outlineWidth: 3,
            outlineColor: C.Color.BLACK,
            style: C.LabelStyle.FILL_AND_OUTLINE,
            heightReference: reference,
          },
        })
      }
    }
    viewer.scene.requestRender()
  }
  const stopDashboard = useDashboardStore.subscribe((state, previous) => {
    drawArea()
    if (
      state.area !== previous.area ||
      state.selectedEventId !== previous.selectedEventId ||
      state.showEarthquakes !== previous.showEarthquakes ||
      state.hazardScope !== previous.hazardScope ||
      state.zoomTier !== previous.zoomTier
    )
      drawReports()
  })
  const stopFeed = useEarthquakeStore.subscribe((state, previous) => {
    if (
      state.snapshot !== previous.snapshot ||
      state.enabled !== previous.enabled
    )
      drawReports()
  })
  const stopMap = useMapStore.subscribe((state, previous) => {
    if (state.terrain !== previous.terrain) {
      drawArea(true)
      drawReports()
    }
  })
  const stopSettings = useSettingsStore.subscribe((state, previous) => {
    if (state.showEntityLabels !== previous.showEntityLabels) drawReports()
  })
  const removeMoveEnd = viewer.camera.moveEnd.addEventListener(drawReports)
  drawArea()
  drawReports()
  return () => {
    disposed = true
    removeMoveEnd()
    stopDashboard()
    stopFeed()
    stopMap()
    stopSettings()
    if (!viewer.isDestroyed()) {
      viewer.dataSources.remove(areas, true)
      viewer.dataSources.remove(reports, true)
      viewer.canvas.style.cursor = ''
    }
  }
}
