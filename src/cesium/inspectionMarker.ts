import * as C from 'cesium'
import { getViewer } from './viewer'
import { INSPECTION_MODES } from '../inspection/modes'
import { useInspectionStore } from '../store/inspectionStore'

/**
 * Small marker at the inspected coordinate. Follows the inspection store;
 * removed when the selection is cleared or the viewer is destroyed.
 * The data source is recreated per selection because removing a data
 * source with destroy=true invalidates it.
 */
export function attachInspectionMarker(): () => void {
  let source: C.CustomDataSource | null = null
  let entity: C.Entity | null = null

  function clearMarker() {
    const viewer = getViewer()
    if (source && viewer && !viewer.isDestroyed())
      viewer.dataSources.remove(source, true)
    source = null
    entity = null
  }

  function render() {
    const viewer = getViewer()
    if (!viewer || viewer.isDestroyed()) return
    const state = useInspectionStore.getState()
    if (!state.open || !state.point) {
      if (source) clearMarker()
      return
    }
    const point = state.point
    const mode = state.mode ?? 'street'
    const color = C.Color.fromCssColorString(INSPECTION_MODES[mode].accent)
    const position = C.Cartesian3.fromDegrees(
      point.longitude,
      point.latitude,
      point.height ?? 0,
    )
    if (!source) {
      source = new C.CustomDataSource('inspection-marker')
      viewer.dataSources.add(source)
    }
    const labelText = (point.label ?? INSPECTION_MODES[mode].short).slice(0, 40)
    if (!entity) {
      entity = source.entities.add({
        position: new C.ConstantPositionProperty(position),
        point: {
          pixelSize: 10,
          color,
          outlineColor: C.Color.WHITE,
          outlineWidth: 2,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          heightReference:
            point.height === null
              ? C.HeightReference.CLAMP_TO_GROUND
              : C.HeightReference.NONE,
        },
        label: {
          text: labelText,
          font: '600 11px Inter, sans-serif',
          fillColor: C.Color.WHITE,
          outlineColor: C.Color.BLACK,
          outlineWidth: 3,
          style: C.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new C.Cartesian2(0, -20),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          heightReference:
            point.height === null
              ? C.HeightReference.CLAMP_TO_GROUND
              : C.HeightReference.NONE,
        },
      })
    } else {
      entity.position = new C.ConstantPositionProperty(position)
      if (entity.point) {
        entity.point.color = new C.ConstantProperty(color)
        entity.point.heightReference = new C.ConstantProperty(
          point.height === null
            ? C.HeightReference.CLAMP_TO_GROUND
            : C.HeightReference.NONE,
        )
      }
      if (entity.label) {
        entity.label.text = new C.ConstantProperty(labelText)
        entity.label.heightReference = new C.ConstantProperty(
          point.height === null
            ? C.HeightReference.CLAMP_TO_GROUND
            : C.HeightReference.NONE,
        )
      }
    }
    viewer.scene.requestRender()
  }

  render()
  const unsubscribe = useInspectionStore.subscribe(render)
  return () => {
    unsubscribe()
    clearMarker()
  }
}
