import * as C from 'cesium'
import { providers } from '../data/providers'

/**
 * Shared imagery pipeline.
 *
 * The permanent basemap is a locally tiled NASA Blue Marble mosaic. It is
 * geographic (EPSG:4326), so it includes the poles instead of stopping at the
 * Web Mercator limit used by street/satellite tile services. Observation
 * layers sit above it and are guarded so a missing tile becomes transparent
 * rather than an opaque rectangle covering the basemap.
 */

export const EARTH_BASEMAP_MAX_LEVEL = 3
export const EARTH_BASEMAP_TILE_SIZE = 512
export const STREET_MAX_LEVEL = 19
export const SATELLITE_MAX_LEVEL = 15

// Cesium builds trilinear mipmaps for power-of-two imagery only when both
// layer filters are LINEAR. A mipmap enum here skips generation at upload.
const surfaceFiltering = {
  minificationFilter: C.TextureMinificationFilter.LINEAR,
  magnificationFilter: C.TextureMagnificationFilter.LINEAR,
  maximumAnisotropy: 16,
}

/** Colour correction used to keep ocean tones close to the Blue Marble base. */
export const SATELLITE_TONE = {
  brightness: 1.03,
  contrast: 1.02,
  saturation: 0.94,
  gamma: 1,
} as const

export const CLOUD_TONE = {
  brightness: 1.03,
  contrast: 1.02,
  saturation: 0.92,
  gamma: 1,
} as const

const SATELLITE_POLAR_FADE_START = 78
const SATELLITE_POLAR_FADE_END = 85

export function smoothstep(value: number): number {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

/**
 * Web Mercator imagery stops at ±85.05°. Fading the last few degrees into the
 * Blue Marble avoids a hard horizontal cut across the Arctic/Antarctic.
 */
export function satellitePolarAlpha(latitude: number): number {
  const abs = Math.abs(latitude)
  if (abs <= SATELLITE_POLAR_FADE_START) return 1
  if (abs >= SATELLITE_POLAR_FADE_END) return 0
  return (
    1 -
    smoothstep(
      (abs - SATELLITE_POLAR_FADE_START) /
        (SATELLITE_POLAR_FADE_END - SATELLITE_POLAR_FADE_START),
    )
  )
}

export function satellitePolarTile(north: number, south: number): boolean {
  return (
    north > SATELLITE_POLAR_FADE_START || south < -SATELLITE_POLAR_FADE_START
  )
}

export interface ImageryGuardOptions {
  /** Return a transparent tile when the request fails or the image is empty. */
  transparentOnError?: boolean
  /** Remove opaque black no-data pixels (common in GIBS JPEG composites). */
  noDataAlpha?: boolean
  /** Per-row alpha multiplier, used for polar terminator fades. */
  latitudeAlpha?: (latitude: number) => number
  /** Skip the latitude pass for tiles outside the fade band. */
  shouldProcessLatitude?: (north: number, south: number) => boolean
  /** Skip the no-data pass for tiles that cannot contain no-data pixels. */
  shouldProcessNoData?: (north: number, south: number) => boolean
  /** RGB values at or below this level are treated as no-data. */
  noDataThreshold?: number
}

interface TileGeographicBounds {
  north: number
  south: number
}

function tileBounds(
  provider: C.ImageryProvider,
  x: number,
  y: number,
  level: number,
): TileGeographicBounds {
  const rectangle = provider.tilingScheme.tileXYToRectangle(x, y, level)
  return {
    north: C.Math.toDegrees(rectangle.north),
    south: C.Math.toDegrees(rectangle.south),
  }
}

function transparentTile(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.min(width || 256, 1024))
  canvas.height = Math.max(1, Math.min(height || 256, 1024))
  return canvas
}

function latitudeAtRow(
  provider: C.ImageryProvider,
  x: number,
  y: number,
  level: number,
  row: number,
  rows: number,
  bounds: TileGeographicBounds,
): number {
  const rectangle = provider.tilingScheme.tileXYToRectangle(x, y, level)
  if (provider.tilingScheme instanceof C.WebMercatorTilingScheme) {
    const north = C.WebMercatorProjection.geodeticLatitudeToMercatorAngle(
      rectangle.north,
    )
    const south = C.WebMercatorProjection.geodeticLatitudeToMercatorAngle(
      rectangle.south,
    )
    const angle = north + ((south - north) * (row + 0.5)) / rows
    return C.Math.toDegrees(
      C.WebMercatorProjection.mercatorAngleToGeodeticLatitude(angle),
    )
  }
  return (
    bounds.north +
    ((bounds.south - bounds.north) * (row + 0.5)) / rows
  )
}

function processTile(
  provider: C.ImageryProvider,
  image: C.ImageryTypes,
  x: number,
  y: number,
  level: number,
  options: ImageryGuardOptions,
): C.ImageryTypes {
  const bounds = tileBounds(provider, x, y, level)
  const applyNoData =
    options.noDataAlpha === true &&
    (!options.shouldProcessNoData ||
      options.shouldProcessNoData(bounds.north, bounds.south))
  const applyLatitude =
    !!options.latitudeAlpha &&
    (!options.shouldProcessLatitude ||
      options.shouldProcessLatitude(bounds.north, bounds.south))
  if (!applyNoData && !applyLatitude) return image

  const width = 'width' in image ? image.width : provider.tileWidth
  const height = 'height' in image ? image.height : provider.tileHeight
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Cannot prepare imagery mask')
  // Cesium requests ImageBitmaps flipped for GPU upload. Canvas and HTML
  // images upload with UNPACK_FLIP_Y_WEBGL instead. Restore north-up rows
  // before applying geographic masks or returning a canvas to Cesium.
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap)
    context.setTransform(1, 0, 0, -1, 0, height)
  context.drawImage(image as CanvasImageSource, 0, 0, width, height)
  const frame = context.getImageData(0, 0, width, height)
  const data = frame.data
  const threshold = options.noDataThreshold ?? 8

  if (applyNoData) {
    for (let i = 0; i < data.length; i += 4) {
      if (
        data[i] <= threshold &&
        data[i + 1] <= threshold &&
        data[i + 2] <= threshold
      )
        data[i + 3] = 0
    }
  }

  if (applyLatitude && options.latitudeAlpha) {
    for (let row = 0; row < height; row++) {
      const latitude = latitudeAtRow(provider, x, y, level, row, height, bounds)
      const alpha = options.latitudeAlpha(latitude)
      if (alpha >= 0.999) continue
      const start = row * width * 4
      const end = start + width * 4
      for (let i = start; i < end; i += 4)
        data[i + 3] = Math.round(data[i + 3] * alpha)
    }
  }

  context.putImageData(frame, 0, 0)
  return canvas
}

/**
 * Wraps a tile provider so missing/unavailable imagery cannot overwrite the
 * permanent basemap. The provider is patched before it is attached to a layer,
 * matching the existing Cesium lifecycle in this application.
 */
export function guardImageryProvider(
  provider: C.ImageryProvider,
  options: ImageryGuardOptions = {},
): C.ImageryProvider {
  const requestImage = provider.requestImage.bind(provider)
  provider.requestImage = (x, y, level, request) => {
    const pending = requestImage(x, y, level, request)
    if (!pending) return undefined
    return pending
      .then((image) => processTile(provider, image, x, y, level, options))
      .catch((error) => {
        if (options.transparentOnError === false) throw error
        return transparentTile(provider.tileWidth, provider.tileHeight)
      })
  }
  return provider
}

export function createEarthImageryProvider(): C.UrlTemplateImageryProvider {
  return new C.UrlTemplateImageryProvider({
    url: `${import.meta.env.BASE_URL}${providers.earth.url}`,
    tilingScheme: new C.GeographicTilingScheme(),
    tileWidth: EARTH_BASEMAP_TILE_SIZE,
    tileHeight: EARTH_BASEMAP_TILE_SIZE,
    minimumLevel: 0,
    maximumLevel: EARTH_BASEMAP_MAX_LEVEL,
    // A rejected detail tile lets Cesium retain its georeferenced ancestor.
    // Returning transparent success here would punch a hole in the globe.
    hasAlphaChannel: false,
    credit: providers.earth.attribution,
  })
}

export function createEarthLayer(): C.ImageryLayer {
  return new C.ImageryLayer(createEarthImageryProvider(), {
    show: true,
    ...surfaceFiltering,
  })
}

export function createStreetImageryProvider(): C.UrlTemplateImageryProvider {
  const provider = new C.UrlTemplateImageryProvider({
    url: providers.street.url,
    credit: providers.street.attribution,
    maximumLevel: STREET_MAX_LEVEL,
    // OSM PNGs are opaque, but guarded failures are transparent.
    hasAlphaChannel: true,
  })
  return guardImageryProvider(provider, { transparentOnError: true }) as C.UrlTemplateImageryProvider
}

export function createStreetLayer(): C.ImageryLayer {
  return new C.ImageryLayer(createStreetImageryProvider(), {
    show: false,
    ...surfaceFiltering,
  })
}

export function createSatelliteImageryProvider(): C.UrlTemplateImageryProvider {
  const provider = new C.UrlTemplateImageryProvider({
    url: providers.satellite.url,
    credit: providers.satellite.attribution,
    maximumLevel: SATELLITE_MAX_LEVEL,
    // Required for the polar latitude fade and transparent failure tiles.
    hasAlphaChannel: true,
  })
  return guardImageryProvider(provider, {
    // A transport failure can use a valid lower-resolution mosaic tile.
    // With no usable ancestor Cesium shows the permanent layer below.
    transparentOnError: false,
    latitudeAlpha: satellitePolarAlpha,
    shouldProcessLatitude: satellitePolarTile,
  }) as C.UrlTemplateImageryProvider
}

export function createSatelliteLayer(): C.ImageryLayer {
  return new C.ImageryLayer(createSatelliteImageryProvider(), {
    show: false,
    ...surfaceFiltering,
    ...SATELLITE_TONE,
  })
}

export function applyImageryTone(
  layer: C.ImageryLayer,
  tone: {
    brightness?: number
    contrast?: number
    saturation?: number
    gamma?: number
  },
): void {
  if (tone.brightness !== undefined) layer.brightness = tone.brightness
  if (tone.contrast !== undefined) layer.contrast = tone.contrast
  if (tone.saturation !== undefined) layer.saturation = tone.saturation
  if (tone.gamma !== undefined) layer.gamma = tone.gamma
}

/**
 * Cesium imagery layers cross-fade by alpha. Animating here gives map changes
 * a soft transition without turning on continuous rendering.
 */
interface FadeState {
  frame: number
  target: number
  visible: boolean
}

const fades = new WeakMap<C.ImageryLayer, FadeState>()

export function fadeImageryLayer(
  viewer: C.Viewer,
  layer: C.ImageryLayer,
  target: number,
  visible = true,
  duration = 320,
): void {
  if (viewer.isDestroyed() || layer.isDestroyed()) return
  const previous = fades.get(layer)
  if (
    previous &&
    previous.target === target &&
    previous.visible === visible
  )
    return
  if (previous) cancelAnimationFrame(previous.frame)
  fades.delete(layer)
  if (layer.show === visible && layer.alpha === (visible ? target : 0)) return
  if (!visible && !layer.show) {
    layer.alpha = 0
    return
  }
  if (visible && !layer.show) {
    layer.alpha = 0
    layer.show = true
  }
  const from = layer.alpha
  const start = performance.now()
  const state: FadeState = { frame: 0, target, visible }
  fades.set(layer, state)

  const finish = () => {
    layer.alpha = visible ? target : 0
    if (!visible) layer.show = false
    fades.delete(layer)
    if (!viewer.isDestroyed()) viewer.scene.requestRender()
  }

  if (duration <= 0) {
    finish()
    return
  }

  const step = (now: number) => {
    if (viewer.isDestroyed() || layer.isDestroyed() || fades.get(layer) !== state) return
    const progress = Math.min(1, (now - start) / duration)
    const eased = 1 - Math.pow(1 - progress, 3)
    layer.alpha = visible
      ? from + (target - from) * eased
      : from * (1 - eased)
    viewer.scene.requestRender()
    if (progress < 1) state.frame = requestAnimationFrame(step)
    else finish()
  }
  state.frame = requestAnimationFrame(step)
}
