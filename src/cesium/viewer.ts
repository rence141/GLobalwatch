import * as Cesium from 'cesium'
import 'cesium/Build/Cesium/Widgets/widgets.css'
import type { QualityPreset } from '../store/settingsStore'
import { useProviderStore } from '../store/providerStore'
import { createEarthLayer, createStreetLayer } from './imagery'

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
    // A clean black sky replaces Cesium's dense default star texture. The
    // thin atmospheric limb is enough depth for a scientific map.
    skyBox: false,
    skyAtmosphere: new Cesium.SkyAtmosphere(),
    baseLayer: createEarthLayer(),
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

  // Street is an optional layer above the permanent Blue Marble basemap.
  // Keeping it hidden unless selected prevents missing satellite tiles from
  // revealing a rectangular patch of street map.
  viewer.imageryLayers.add(createStreetLayer())

  viewer.scene.backgroundColor = Cesium.Color.BLACK
  viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#06111f')
  viewer.scene.globe.enableLighting = false
  viewer.scene.globe.atmosphereLightIntensity = 8
  viewer.scene.globe.atmosphereBrightnessShift = -0.05
  viewer.scene.globe.atmosphereSaturationShift = -0.05
  const sky = viewer.scene.skyAtmosphere
  if (sky) {
    sky.show = true
    sky.perFragmentAtmosphere = true
    sky.atmosphereLightIntensity = 8
    sky.brightnessShift = -0.2
    sky.saturationShift = -0.1
  }
  // Many stacked imagery layers (basemap, weather, flood) exceed the default
  // 100-tile cache near the pole, causing constant evict/reload flicker.
  viewer.scene.globe.tileCacheSize = 400
  // Prefetch neighbouring and parent tiles so pans/zooms don't wait on the
  // network for tiles that are about to enter the view.
  viewer.scene.globe.preloadSiblings = true
  viewer.scene.globe.preloadAncestors = true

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

  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(0, 20, 25_000_000),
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
  // Resizing the drawing buffer clears the entire frame. Keep the buffer and
  // shader configuration fixed throughout a gesture; Cesium refines tile LOD
  // against the camera distance and the preset's screen-space error.
  v.targetFrameRate = mobile ? 24 : 60
  const baseScale = mobile
    ? quality === 'low' ? 0.5 : quality === 'medium' ? 0.625 : 0.75
    : QUALITY_RESOLUTION_SCALE[quality]
  if (v.resolutionScale !== baseScale) v.resolutionScale = baseScale
  v.scene.globe.maximumScreenSpaceError =
    mobile ? quality === 'low' ? 6 : quality === 'medium' ? 5 : 4
      : quality === 'low' ? 4 : quality === 'medium' ? 2 : 1
  v.scene.msaaSamples = mobile ? 1 : 4
  v.scene.globe.showGroundAtmosphere = !mobile
  const sky = v.scene.skyAtmosphere
  if (sky) sky.perFragmentAtmosphere = !mobile
  v.scene.postProcessStages.fxaa.enabled = !mobile
  v.scene.globe.tileCacheSize = mobile ? 200 : 400
  v.scene.requestRender()
}

export function destroyViewer(): void {
  if (viewer && !viewer.isDestroyed()) {
    viewer.destroy()
    viewer = null
  }
}
