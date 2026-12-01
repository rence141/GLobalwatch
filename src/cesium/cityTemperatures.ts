import * as C from 'cesium'
import {
  fetchCityTemperatures,
  type CityTemperaturePoint,
} from '../data/cityTemperatures'
import { useSettingsStore } from '../store/settingsStore'
import { loadGeography } from './geography'
import { isFacingCamera } from './visibility'

/**
 * City temperature labels, in the style of a weather map: every Natural Earth
 * city gets its current Open-Meteo model temperature beside the name. Labels
 * are culled by camera range, screen bounds and collision so the globe stays
 * legible; major cities win when space is tight.
 * Model output, not an official observation.
 */

const REFRESH_MS = 30 * 60_000
const REQUEST_TIMEOUT_MS = 25_000
const FONT = '600 12px Inter, sans-serif'
const LABEL_OFFSET = new C.Cartesian2(9, -6)
const LABEL_HEIGHT = 18
const LABEL_PADDING = 5

interface CityLabel {
  entity: C.Entity
  name: string
  longitude: number
  latitude: number
  position: C.Cartesian3
  temperatureC: number | null
}

interface Box {
  x: number
  y: number
  width: number
}

let cached:
  | { temperatures: (number | null)[]; retrievedAt: number }
  | undefined
let pending: Promise<(number | null)[]> | undefined

function loadTemperatures(
  points: readonly CityTemperaturePoint[],
  force: boolean,
): Promise<(number | null)[]> {
  if (
    !force &&
    cached &&
    cached.temperatures.length === points.length &&
    Date.now() - cached.retrievedAt < REFRESH_MS
  )
    return Promise.resolve(cached.temperatures)
  pending ??= fetchCityTemperatures(
    points,
    AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  )
    .then((rows) => {
      const temperatures = rows.map((row) => row.temperatureC)
      cached = { temperatures, retrievedAt: Date.now() }
      return temperatures
    })
    .finally(() => {
      pending = undefined
    })
  return pending
}

let metrics: CanvasRenderingContext2D | null | undefined
function textWidth(text: string): number {
  if (metrics === undefined)
    metrics = document.createElement('canvas').getContext('2d')
  if (!metrics) return text.length * 7
  metrics.font = FONT
  return metrics.measureText(text).width
}

function labelText(label: CityLabel): string {
  return label.temperatureC === null
    ? label.name
    : `${label.name} ${Math.round(label.temperatureC)}°C`
}

export function attachCityTemperatures(viewer: C.Viewer): () => void {
  let disposed = false
  const alive = () => !disposed && !viewer.isDestroyed()
  const source = new C.CustomDataSource('city-temperatures')
  void viewer.dataSources.add(source)
  let labels: CityLabel[] = []
  let loaded = false
  let loading = false
  let failed = false
  let timer: ReturnType<typeof setInterval> | undefined

  function updateVisibilities() {
    if (!alive()) return
    const settings = useSettingsStore.getState()
    const show =
      settings.showCityTemperatures &&
      settings.showEntityLabels &&
      settings.showMapLayers
    source.show = show
    if (!show) {
      viewer.scene.requestRender()
      return
    }
    const scene = viewer.scene
    const threeDimensional = scene.mode === C.SceneMode.SCENE3D
    const canvasWidth = viewer.canvas.clientWidth
    const canvasHeight = viewer.canvas.clientHeight
    const occupied: Box[] = []
    for (const label of labels) {
      let visible = true
      if (threeDimensional)
        visible = isFacingCamera(viewer, label.longitude, label.latitude)
      const screen = visible
        ? C.SceneTransforms.worldToWindowCoordinates(scene, label.position)
        : undefined
      if (!screen) {
        label.entity.show = false
        continue
      }
      const width = textWidth(labelText(label)) + LABEL_PADDING * 2
      const x = screen.x + LABEL_OFFSET.x
      const y = screen.y + LABEL_OFFSET.y - LABEL_HEIGHT
      visible =
        x >= 0 &&
        y >= 0 &&
        x + width <= canvasWidth &&
        y + LABEL_HEIGHT <= canvasHeight &&
        !occupied.some(
          (box) =>
            x < box.x + box.width &&
            x + width > box.x &&
            Math.abs(y - box.y) < LABEL_HEIGHT,
        )
      label.entity.show = visible
      if (visible) occupied.push({ x, y, width })
    }
    viewer.scene.requestRender()
  }

  function applyTemperatures(temperatures: (number | null)[]) {
    labels.forEach((label, index) => {
      const value = temperatures[index] ?? null
      if (label.temperatureC === value) return
      label.temperatureC = value
      if (label.entity.label)
        label.entity.label.text = new C.ConstantProperty(labelText(label))
    })
    updateVisibilities()
  }

  async function refreshTemperatures(force: boolean) {
    if (!alive() || !labels.length) return
    try {
      const temperatures = await loadTemperatures(labels, force)
      if (alive()) applyTemperatures(temperatures)
    } catch {
      // Keep the previous values; labels fall back to city names.
    }
  }

  async function ensureLoaded() {
    if (loaded || loading || failed || !alive()) return
    loading = true
    try {
      const data = await loadGeography('cities')
      if (!alive()) return
      const rows = data.features.flatMap((feature) => {
        const coordinates = feature.geometry?.coordinates
        if (!Array.isArray(coordinates) || coordinates.length < 2) return []
        const longitude = Number(coordinates[0])
        const latitude = Number(coordinates[1])
        if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return []
        return [
          {
            name: String(feature.properties.name ?? 'City'),
            longitude,
            latitude,
            population: Number(feature.properties.population) || 0,
            rank: Number(feature.properties.labelRank),
          },
        ]
      })
      rows.sort(
        (a, b) =>
          (Number.isFinite(a.rank) ? a.rank : 10) -
            (Number.isFinite(b.rank) ? b.rank : 10) ||
          b.population - a.population,
      )
      labels = rows.map((row) => {
        const position = C.Cartesian3.fromDegrees(
          row.longitude,
          row.latitude,
        )
        const label: CityLabel = {
          entity: source.entities.add({
            name: `${row.name} — current model temperature`,
            position,
            properties: { placeName: row.name, placeKind: 'city' },
            label: {
              text: row.name,
              font: FONT,
              fillColor: C.Color.fromCssColorString('#f8fafc'),
              style: C.LabelStyle.FILL_AND_OUTLINE,
              outlineColor: C.Color.fromCssColorString('#0b1220'),
              outlineWidth: 3,
              showBackground: true,
              backgroundColor:
                C.Color.fromCssColorString('#0b1220').withAlpha(0.72),
              backgroundPadding: new C.Cartesian2(
                LABEL_PADDING,
                (LABEL_HEIGHT - 14) / 2,
              ),
              horizontalOrigin: C.HorizontalOrigin.LEFT,
              verticalOrigin: C.VerticalOrigin.BOTTOM,
              pixelOffset: LABEL_OFFSET,
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
              show: false,
            },
          }),
          name: row.name,
          longitude: row.longitude,
          latitude: row.latitude,
          position,
          temperatureC: null,
        }
        return label
      })
      loaded = true
      // Cached values paint immediately; a stale cache refreshes in the background.
      if (cached && cached.temperatures.length === labels.length)
        applyTemperatures(cached.temperatures)
      else updateVisibilities()
      void refreshTemperatures(false)
      timer = setInterval(() => void refreshTemperatures(true), REFRESH_MS)
    } catch {
      failed = true
      // The city overlay reports its own source status; temperature labels
      // stay absent rather than inventing values.
      if (alive()) source.show = false
    } finally {
      loading = false
      sync()
    }
  }

  function sync() {
    if (!alive()) return
    const settings = useSettingsStore.getState()
    if (
      !settings.showCityTemperatures ||
      !settings.showEntityLabels ||
      !settings.showMapLayers
    ) {
      source.show = false
      viewer.scene.requestRender()
      return
    }
    if (!loaded) {
      void ensureLoaded()
      return
    }
    updateVisibilities()
  }

  const stopSettings = useSettingsStore.subscribe((state, previous) => {
    if (
      state.showCityTemperatures !== previous.showCityTemperatures ||
      state.showEntityLabels !== previous.showEntityLabels ||
      state.showMapLayers !== previous.showMapLayers
    )
      sync()
  })
  const stopMove = viewer.camera.moveEnd.addEventListener(updateVisibilities)
  const stopResize = () => updateVisibilities()
  window.addEventListener('resize', stopResize)
  sync()
  return () => {
    disposed = true
    if (timer) clearInterval(timer)
    stopSettings()
    stopMove()
    window.removeEventListener('resize', stopResize)
    if (!viewer.isDestroyed()) viewer.dataSources.remove(source, true)
  }
}
