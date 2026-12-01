import * as C from 'cesium'
import { hazardTypes } from '../data/hazards'
import { areaContainsPointCached } from './areaCache'
import { getCachedCountryPolygon, loadEezPolygons } from '../data/eez'
import { useHazardStore } from '../store/hazardStore'
import { useDashboardStore } from '../store/dashboardStore'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { HAZARD_ICONS } from '../data/mapIcons'
import { isFacingCamera } from './visibility'
import { floodRisk } from '../data/floodRisk'

// Vendored Map Icons Collection markers are 32×37 teardrops.
const ICON_W = 22
const ICON_H = 26
const ICON_W_SELECTED = 30
const ICON_H_SELECTED = 35
export function attachNaturalHazards(viewer: C.Viewer): () => void {
  const source = new C.CustomDataSource('gdacs-hazard-locations')
  void viewer.dataSources.add(source)
  let disposed = false
  let requestedMask: string | null = null
  function draw() {
    if (disposed || viewer.isDestroyed()) return
    source.entities.removeAll()
    const hazards = useHazardStore.getState(),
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
    if (hazards.enabled)
      for (const type of hazardTypes) {
        if (!hazards.visible[type]) continue
        for (const report of hazards.feeds[type].snapshot?.reports ?? []) {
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
          const selected = dashboard.selectedHazardId === report.id
          const risk = type === 'FL' ? floodRisk(report.impactClass) : null
          const reference = useMapStore.getState().terrain
            ? C.HeightReference.CLAMP_TO_GROUND
            : C.HeightReference.NONE
          source.entities.add({
            id: `gdacs:${report.id}`,
            name: report.title,
            properties: { hazardId: report.id },
            position: C.Cartesian3.fromDegrees(
              report.longitude,
              report.latitude,
            ),
            point: risk ? {
              pixelSize: selected ? 24 : 18,
              color: C.Color.fromCssColorString(risk.color),
              outlineColor: C.Color.BLACK, outlineWidth: 3,
              heightReference: reference,
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            } : undefined,
            billboard: risk ? undefined : {
              image: HAZARD_ICONS[type],
              width: selected ? ICON_W_SELECTED : ICON_W,
              height: selected ? ICON_H_SELECTED : ICON_H,
              heightReference: reference,
              verticalOrigin: C.VerticalOrigin.BOTTOM,
              disableDepthTestDistance: 0,
            },
            label: {
              text: risk ? `${risk.label}\n${report.title.slice(0, 70)}` : report.title.slice(0, 70),
              show: selected && useSettingsStore.getState().showEntityLabels,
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
  const stopHazards = useHazardStore.subscribe((state, previous) => {
    if (
      state.enabled !== previous.enabled ||
      state.visible !== previous.visible ||
      hazardTypes.some(
        (type) => state.feeds[type].snapshot !== previous.feeds[type].snapshot,
      )
    )
      draw()
  })
  const stopDashboard = useDashboardStore.subscribe((state, previous) => {
    if (
      state.area !== previous.area ||
      state.hazardScope !== previous.hazardScope ||
      state.selectedHazardId !== previous.selectedHazardId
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
    stopHazards()
    stopDashboard()
    stopMap()
    stopSettings()
    if (!viewer.isDestroyed()) viewer.dataSources.remove(source, true)
  }
}
