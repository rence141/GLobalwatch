import * as Cesium from 'cesium'
import 'cesium/Build/Cesium/Widgets/widgets.css'
import { providers } from '../data/providers'
import type { QualityPreset } from '../store/settingsStore'
import { useProviderStore } from '../store/providerStore'

let viewer: Cesium.Viewer | null = null

export function isMobileMap(): boolean {
  return window.matchMedia('(max-width: 900px), (pointer: coarse)').matches
}

const QUALITY_RESOLUTION_SCALE: Record<QualityPreset, number> = {
  low: 0.75,
  medium: 1.0,
  high: 1.5,
}

/**
 * Creates the global Cesium viewer.
 * Geographic layers are attached separately with a viewer-scoped lifecycle.
 */
export function createViewer(container: HTMLElement): Cesium.Viewer {
  if (viewer && !viewer.isDestroyed()) {
    return viewer
  }

  viewer = new Cesium.Viewer(container, {
    animation: false,
    timeline: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    baseLayer: new Cesium.ImageryLayer(
      new Cesium.UrlTemplateImageryProvider({
        url: `${import.meta.env.BASE_URL}${providers.earth.url}`,
        tilingScheme: new Cesium.GeographicTilingScheme(),
        maximumLevel: 2,
        credit: providers.earth.attribution,
      }),
    ),
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
    shouldAnimate: false,
    useBrowserRecommendedResolution: true,
    msaaSamples: isMobileMap() ? 1 : 4,
    contextOptions: { webgl: { antialias: !isMobileMap() } },
  })

  const controls = viewer.scene.screenSpaceCameraController
  // Cesium binds PINCH to both zoom and tilt by default. Reserve it for
  // zoom so finger drift cannot tilt/twist the globe (or rotate the 2D map).
  controls.zoomEventTypes = [
    Cesium.CameraEventType.PINCH,
    Cesium.CameraEventType.WHEEL,
    Cesium.CameraEventType.RIGHT_DRAG,
  ]
  controls.rotateEventTypes = Cesium.CameraEventType.LEFT_DRAG
  controls.translateEventTypes = Cesium.CameraEventType.LEFT_DRAG
  controls.tiltEventTypes = [
    Cesium.CameraEventType.MIDDLE_DRAG,
    { eventType: Cesium.CameraEventType.LEFT_DRAG, modifier: Cesium.KeyboardEventModifier.CTRL },
    { eventType: Cesium.CameraEventType.RIGHT_DRAG, modifier: Cesium.KeyboardEventModifier.CTRL },
  ]
  // A previous swipe must not keep spinning underneath a new pinch.
  controls.inertiaSpin = 0

  // Keep a local Earth underneath remote tiles so a slow provider is not a blank map.
  viewer.imageryLayers.addImageryProvider(
    new Cesium.UrlTemplateImageryProvider({
      url: providers.street.url,
      credit: providers.street.attribution,
      maximumLevel: 19,
    }),
  )

  viewer.scene.globe.enableLighting = false
  // Many stacked imagery layers (basemap, weather, flood) exceed the default
  // 100-tile cache near the pole, causing constant evict/reload flicker.
  viewer.scene.globe.tileCacheSize = 400

  // Track tile loading progress for the loading screen.
  const tileLoadHandler = (queueLength: number) => {
    if (queueLength === 0 && viewer) {
      useProviderStore.getState().update('earth', {
        state: 'ready',
        retrievedAt: Date.now(),
      })
      viewer.scene.globe.tileLoadProgressEvent.removeEventListener(tileLoadHandler)
    }
  }
  viewer.scene.globe.tileLoadProgressEvent.addEventListener(tileLoadHandler)

  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(0, 20, 25_000_000),
    duration: 0,
  })

  return viewer
}

export function getViewer(): Cesium.Viewer | null {
  return viewer && !viewer.isDestroyed() ? viewer : null
}

export function applyQuality(quality: QualityPreset): void {
  const v = getViewer()
  if (!v) return
  const mobile = isMobileMap()
  // Keep the drawing buffer and tile detail stable throughout gestures.
  // Resizing on moveStart/moveEnd causes visible flashes on mobile GPUs.
  v.targetFrameRate = mobile ? 30 : 60
  v.resolutionScale = mobile
    ? quality === 'low' ? 0.625 : quality === 'medium' ? 0.75 : 0.875
    : QUALITY_RESOLUTION_SCALE[quality]
  v.scene.globe.maximumScreenSpaceError =
    mobile ? quality === 'low' ? 4 : 3
      : quality === 'low' ? 4 : quality === 'medium' ? 2 : 1
  v.scene.msaaSamples = mobile ? 1 : 4
  v.scene.globe.showGroundAtmosphere = !mobile
  v.scene.postProcessStages.fxaa.enabled = !mobile
  v.scene.requestRender()
}

export function destroyViewer(): void {
  if (viewer && !viewer.isDestroyed()) {
    viewer.destroy()
    viewer = null
  }
}
