import * as C from 'cesium'
import { SIGNAL_CLASSIFICATIONS } from '../data/calamity'
import { geometryStats, type LngLat } from '../data/area'
import { areaContainsPointCached } from './areaCache'
import { getCachedCountryPolygon, loadEezPolygons } from '../data/eez'
import { useEonetStore } from '../store/eonetStore'
import { CALAMITY_ICONS } from '../data/mapIcons'
import { useDashboardStore } from '../store/dashboardStore'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { isFacingCamera } from './visibility'

/**
 * Renders NASA EONET natural events. All events are 'observed' environmental
 * reports → internal signal level 'information' (blue). Markers use the
 * vendored Map Icons Collection set (CC BY-SA 3.0).
 */

const SIGNAL = SIGNAL_CLASSIFICATIONS.information

// Vendored Map Icons Collection markers are 32×37 teardrops.
const ICON_W = 24
const ICON_H = 28
const ICON_W_SELECTED = 32
const ICON_H_SELECTED = 37

/**
 * EONET can return thousands of open events. Render only events inside the
 * current view rectangle, capped per type to the most recent observations.
 * This is a display limit, not a coverage claim — the feed retains all events.
 */
const MAX_EVENTS_PER_TYPE = 200

function inView(
  rect: C.Rectangle | undefined,
  longitude: number,
  latitude: number,
): boolean {
  if (!rect) return true
  const lon =
    rect.west <= rect.east
      ? longitude >= rect.west && longitude <= rect.east
      : longitude >= rect.west || longitude <= rect.east
  return lon && latitude >= rect.south && latitude <= rect.north
}

function ringToCartesians(ring: readonly LngLat[]): C.Cartesian3[] {
  const flat: number[] = []
  for (const [longitude, latitude] of ring) flat.push(longitude, latitude)
  return C.Cartesian3.fromDegreesArray(flat)
}

export function attachNaturalEvents(viewer: C.Viewer): () => void {
  const source = new C.CustomDataSource('eonet-natural-events')
  void viewer.dataSources.add(source)
  let disposed = false
  let requestedMask: string | null = null

  function draw() {
    if (disposed || viewer.isDestroyed()) return
    source.entities.removeAll()
    const feed = useEonetStore.getState(),
      dashboard = useDashboardStore.getState()
    const polygon =
      dashboard.area.origin === 'reference'
        ? getCachedCountryPolygon(dashboard.area.name)
        : null
    if (
      dashboard.hazardScope === 'focus' &&
      dashboard.area.origin === 'reference' &&
      !polygon &&
      requestedMask !== dashboard.area.name
    ) {
      requestedMask = dashboard.area.name
      const requestedArea = dashboard.area
      void loadEezPolygons()
        .then(() => {
          if (!disposed && useDashboardStore.getState().area === requestedArea)
            draw()
        })
        .catch(() => undefined)
    }
    if (feed.enabled && feed.snapshot) {
      const reference = useMapStore.getState().terrain
        ? C.HeightReference.CLAMP_TO_GROUND
        : C.HeightReference.NONE
      const showLabels = useSettingsStore.getState().showEntityLabels
      const viewRect = viewer.camera.computeViewRectangle(C.Ellipsoid.WGS84)
      const candidates = [...feed.snapshot.events]
        .filter(
          (event) =>
            feed.visible[event.calamityType] &&
            inView(viewRect, event.longitude, event.latitude) &&
            isFacingCamera(viewer, event.longitude, event.latitude) &&
            (dashboard.hazardScope !== 'focus' ||
              areaContainsPointCached(
                dashboard.area,
                event.longitude,
                event.latitude,
                polygon,
              )),
        )
        .sort((a, b) => (b.observedAt ?? 0) - (a.observedAt ?? 0))
      const rendered = new Map<string, number>()
      for (const event of candidates) {
        const count = rendered.get(event.calamityType) ?? 0
        if (count >= MAX_EVENTS_PER_TYPE) continue
        rendered.set(event.calamityType, count + 1)
        const selected = dashboard.selectedNaturalId === event.id
        const fill = C.Color.fromCssColorString(SIGNAL.color)
        // Skip footprints too complex for Cesium tessellation (drought,
        // sea-ice and similar events span huge areas) — the marker still
        // renders and the popup states the coverage honestly.
        const stats = event.geometry ? geometryStats(event.geometry) : null
        if (stats && (stats.vertices > 800 || stats.span > 140)) {
          source.entities.add({
            id: `eonet:${event.id}`,
            name: event.title,
            properties: { naturalEventId: event.id },
            position: C.Cartesian3.fromDegrees(
              event.longitude,
              event.latitude,
            ),
            billboard: {
              image: CALAMITY_ICONS[event.calamityType],
              width: selected ? ICON_W_SELECTED : ICON_W,
              height: selected ? ICON_H_SELECTED : ICON_H,
              heightReference: reference,
              verticalOrigin: C.VerticalOrigin.BOTTOM,
              disableDepthTestDistance: 0,
            },
          })
          continue
        }
        if (event.geometry) {
          const polygons =
            event.geometry.type === 'Polygon'
              ? [event.geometry.coordinates]
              : event.geometry.coordinates
          for (const rings of polygons) {
            if (rings.length === 0 || rings[0].length < 3) continue
            const [outer, ...holes] = rings
            const outerPositions = ringToCartesians(outer)
            const holeHierarchies = holes
              .filter((hole) => hole.length >= 3)
              .map((hole) => new C.PolygonHierarchy(ringToCartesians(hole)))
            source.entities.add({
              id: `eonet-geom:${event.id}`,
              name: event.title,
              properties: { naturalEventId: event.id },
              polygon: {
                hierarchy: new C.PolygonHierarchy(
                  outerPositions,
                  holeHierarchies,
                ),
                height: 0,
                heightReference: reference,
                material: fill.withAlpha(selected ? 0.3 : 0.16),
                outline: false,
              },
              polyline: {
                positions: outerPositions,
                width: selected ? 2.5 : 1.5,
                material: new C.PolylineDashMaterialProperty({
                  color: fill,
                }),
                clampToGround: useMapStore.getState().terrain,
              },
            })
          }
        }
        source.entities.add({
          id: `eonet:${event.id}`,
          name: event.title,
          properties: { naturalEventId: event.id },
          position: C.Cartesian3.fromDegrees(
            event.longitude,
            event.latitude,
          ),
          billboard: {
            image: CALAMITY_ICONS[event.calamityType],
            width: selected ? ICON_W_SELECTED : ICON_W,
            height: selected ? ICON_H_SELECTED : ICON_H,
            heightReference: reference,
            verticalOrigin: C.VerticalOrigin.BOTTOM,
            disableDepthTestDistance: 0,
          },
          label: {
            text: event.title.slice(0, 70),
            show: selected && showLabels,
            font: '12px sans-serif',
            fillColor: C.Color.WHITE,
            outlineColor: C.Color.BLACK,
            outlineWidth: 3,
            style: C.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new C.Cartesian2(20, 2),
            horizontalOrigin: C.HorizontalOrigin.LEFT,
            heightReference: reference,
          },
        })
      }
    }
    viewer.scene.requestRender()
  }

  const stopFeed = useEonetStore.subscribe((state, previous) => {
    if (
      state.snapshot !== previous.snapshot ||
      state.enabled !== previous.enabled ||
      state.visible !== previous.visible
    )
      draw()
  })
  const stopDashboard = useDashboardStore.subscribe((state, previous) => {
    if (
      state.area !== previous.area ||
      state.hazardScope !== previous.hazardScope ||
      state.selectedNaturalId !== previous.selectedNaturalId
    )
      draw()
  })
  const stopMap = useMapStore.subscribe((state, previous) => {
    if (state.terrain !== previous.terrain) draw()
  })
  const stopSettings = useSettingsStore.subscribe((state, previous) => {
    if (state.showEntityLabels !== previous.showEntityLabels) draw()
  })
  const removeMoveEnd = viewer.camera.moveEnd.addEventListener(draw)
  draw()
  return () => {
    disposed = true
    removeMoveEnd()
    stopFeed()
    stopDashboard()
    stopMap()
    stopSettings()
    if (!viewer.isDestroyed()) viewer.dataSources.remove(source, true)
  }
}
