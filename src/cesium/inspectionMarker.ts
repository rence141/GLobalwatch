import * as C from 'cesium'
import { getViewer } from './viewer'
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
    const point = useInspectionStore.getState().point
    if (!viewer || viewer.isDestroyed()) return
    if (!point) {
      if (source) clearMarker()
      return
    }
    if (!source) {
      source = new C.CustomDataSource('inspection-marker')
      viewer.dataSources.add(source)
    }
    const position = C.Cartesian3.fromDegrees(
      point.longitude,
      point.latitude,
    )
    if (!entity) {
      entity = source.entities.add({
        position: new C.ConstantPositionProperty(position),
        point: {
          pixelSize: 9,
          color: C.Color.fromCssColorString('#f59e0b'),
          outlineColor: C.Color.WHITE,
          outlineWidth: 2,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          heightReference: C.HeightReference.CLAMP_TO_GROUND,
        },
        label: {
          text: 'Inspected',
          font: '11px Inter, sans-serif',
          fillColor: C.Color.WHITE,
          outlineColor: C.Color.BLACK,
          outlineWidth: 3,
          style: C.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new C.Cartesian2(0, -18),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          heightReference: C.HeightReference.CLAMP_TO_GROUND,
        },
      })
    } else {
      entity.position = new C.ConstantPositionProperty(position)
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
