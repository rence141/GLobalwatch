import * as C from 'cesium'
import { getViewer } from './viewer'
import { useSettingsStore } from '../store/settingsStore'

/**
 * "You are here" marker. The geolocation fix arrives asynchronously via
 * LocationStartup; the viewer may not exist yet (or vice versa), so both
 * sides call render() and whichever arrives second draws the pin.
 */
let coords: { latitude: number; longitude: number } | null = null
let entity: C.Entity | null = null
let dataSource: C.CustomDataSource | null = null

export function setUserLocation(latitude: number, longitude: number) {
  coords = { latitude, longitude }
  render()
}

function render() {
  const viewer = getViewer()
  if (!viewer || viewer.isDestroyed() || !coords) return
  if (!dataSource) {
    dataSource = new C.CustomDataSource('user-location')
    dataSource.show = useSettingsStore.getState().showMyLocation
    viewer.dataSources.add(dataSource)
  }
  if (!entity) {
    entity = dataSource.entities.add({
      name: 'Your location',
      position: C.Cartesian3.fromDegrees(
        coords.longitude,
        coords.latitude,
      ),
      point: {
        pixelSize: 14,
        color: C.Color.fromCssColorString('#3b82f6'),
        outlineColor: C.Color.WHITE,
        outlineWidth: 3,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        text: 'You are here',
        font: 'bold 12px Inter, sans-serif',
        fillColor: C.Color.WHITE,
        style: C.LabelStyle.FILL_AND_OUTLINE,
        outlineColor: C.Color.fromCssColorString('#122033'),
        outlineWidth: 4,
        pixelOffset: new C.Cartesian2(0, -22),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        showBackground: true,
        backgroundColor: C.Color.fromCssColorString('#122033').withAlpha(0.75),
        backgroundPadding: new C.Cartesian2(5, 3),
      },
    })
    viewer.scene.requestRender()
    return
  }
  entity.position = new C.ConstantPositionProperty(
    C.Cartesian3.fromDegrees(coords.longitude, coords.latitude),
  )
  viewer.scene.requestRender()
}

export function attachUserLocation(): () => void {
  render()
  const unSettings = useSettingsStore.subscribe((state, previous) => {
    if (
      state.showMyLocation !== previous.showMyLocation &&
      dataSource
    ) {
      dataSource.show = state.showMyLocation
      getViewer()?.scene.requestRender()
    }
  })
  return () => {
    unSettings()
    const viewer = getViewer()
    if (dataSource && viewer && !viewer.isDestroyed())
      viewer.dataSources.remove(dataSource, true)
    dataSource = null
    entity = null
  }
}
