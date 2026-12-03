import * as C from 'cesium'
import { fadeImageryLayer, guardImageryProvider } from './imagery'
import { useGfmStore } from '../store/gfmStore'
import { useDashboardStore } from '../store/dashboardStore'

/**
 * Copernicus GFM observed flood extent as TiTiler map tiles. Each STAC scene
 * becomes one imagery layer; tiles only exist inside the scene footprint.
 * Modelled extent — never presented as surveyed flooding or a warning.
 */

const ALPHA = 0.85
const REFRESH_MIN_INTERVAL_MS = 60_000

function viewBounds(viewer: C.Viewer) {
  const rect = viewer.camera.computeViewRectangle(C.Ellipsoid.WGS84)
  if (!rect) return null
  return {
    west: C.Math.toDegrees(rect.west),
    south: C.Math.toDegrees(rect.south),
    east: C.Math.toDegrees(rect.east),
    north: C.Math.toDegrees(rect.north),
  }
}

export function attachGfm(viewer: C.Viewer): () => void {
  const layers = new Map<string, C.ImageryLayer>()
  let disposed = false
  let lastFetch = 0

  function syncLayers() {
    if (disposed || viewer.isDestroyed()) return
    const feed = useGfmStore.getState()
    // Layers are kept alive and toggled via `show` — destroying an imagery
    // layer discards its tile pyramid and freezes the map on re-creation.
    for (const [id, layer] of layers) {
      if (!feed.scenes.some((s) => s.id === id)) {
        viewer.imageryLayers.remove(layer, true)
        layers.delete(id)
      }
    }
    const view = viewBounds(viewer)
    const intersects = (scene: (typeof feed.scenes)[number]) =>
      !!view &&
      view.west < scene.bounds.east &&
      view.east > scene.bounds.west &&
      view.south < scene.bounds.north &&
      view.north > scene.bounds.south
    for (const layer of layers.values())
      fadeImageryLayer(viewer, layer, 0, false, 220)
    if (feed.enabled)
      for (const scene of feed.scenes) {
        const existing = layers.get(scene.id)
        if (existing) {
          fadeImageryLayer(viewer, existing, ALPHA, intersects(scene), 260)
          continue
        }
        const provider = guardImageryProvider(
          new C.UrlTemplateImageryProvider({
            url: scene.tileUrl,
            credit:
              'Copernicus EMS Global Flood Monitoring — observed flood extent (model)',
            // Restrict tile requests to the actual COG footprint; TiTiler
            // returns 404 for tiles outside the raster bounds.
            rectangle:
              scene.bounds.east > scene.bounds.west
                ? C.Rectangle.fromDegrees(
                    scene.bounds.west,
                    scene.bounds.south,
                    scene.bounds.east,
                    scene.bounds.north,
                  )
                : undefined,
            minimumLevel: 0,
            maximumLevel: 13,
            // Missing tiles must reveal the basemap, not a black rectangle.
            hasAlphaChannel: true,
          }),
          { transparentOnError: true },
        )
        const layer = new C.ImageryLayer(provider, {
          show: false,
          alpha: 0,
          minificationFilter: C.TextureMinificationFilter.LINEAR,
          magnificationFilter: C.TextureMagnificationFilter.LINEAR,
          maximumAnisotropy: 8,
        })
        viewer.imageryLayers.add(layer)
        // Hide scenes whose footprint does not intersect the current view;
        // TiTiler returns 404 for tiles outside the COG bounds.
        fadeImageryLayer(viewer, layer, ALPHA, intersects(scene), 260)
        layers.set(scene.id, layer)
      }
    viewer.scene.requestRender()
  }

  function refreshForView() {
    const bounds = viewBounds(viewer)
    const dashboard = useDashboardStore.getState()
    if (bounds)
      void useGfmStore
        .getState()
        .refresh(bounds, dashboard.area.name)
  }

  const onMoveEnd = () => {
    syncLayers()
    const now = Date.now()
    if (now - lastFetch > REFRESH_MIN_INTERVAL_MS) {
      lastFetch = now
      refreshForView()
    }
  }
  const removeMoveEnd = viewer.camera.moveEnd.addEventListener(onMoveEnd)

  const stopFeed = useGfmStore.subscribe((state, previous) => {
    if (state.enabled && !previous.enabled) {
      syncLayers()
      refreshForView()
      return
    }
    if (
      state.scenes !== previous.scenes ||
      state.enabled !== previous.enabled
    )
      syncLayers()
  })
  const timer = setInterval(syncLayers, 60_000)
  syncLayers()
  const initial = setTimeout(() => {
    if (useGfmStore.getState().enabled) refreshForView()
  }, 2000)
  return () => {
    disposed = true
    removeMoveEnd()
    stopFeed()
    clearInterval(timer)
    clearTimeout(initial)
    if (!viewer.isDestroyed())
      for (const layer of layers.values())
        viewer.imageryLayers.remove(layer, true)
    layers.clear()
  }
}
