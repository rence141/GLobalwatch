import * as C from 'cesium'
import { loadGeography, type GeoFeature } from './geography'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { useDashboardStore } from '../store/dashboardStore'
import type { ZoomTier } from '../data/calamity'

/**
 * Philippine province boundaries with Open-Meteo temperature labels.
 * Outlines and labels only appear at provincial zoom or closer over the
 * Philippines — the dataset is Philippine-only, so it stays hidden elsewhere.
 * Temperatures are model output, not official PAGASA observations.
 */

const TEMP_REFRESH_MS = 30 * 60_000
// Philippine extent plus margin (includes Kalayaan-area provinces).
const PH = { west: 116, south: 3, east: 129, north: 22 }
const SHOW_TIERS = new Set<ZoomTier>([
  'provincial',
  'city',
  'barangay',
  'street',
])

type LonLat = [number, number]
interface Province {
  name: string
  longitude: number
  latitude: number
  bounds: { west: number; south: number; east: number; north: number }
  label: C.Entity | null
}

function ringsOf(feature: GeoFeature): LonLat[][] {
  const coords = feature.geometry.coordinates as unknown
  const polygons: LonLat[][][] =
    feature.geometry.type === 'Polygon'
      ? [coords as LonLat[][]]
      : (coords as LonLat[][][])
  return polygons.flat()
}

function anchorOf(rings: LonLat[][]): { longitude: number; latitude: number } {
  // Average of the largest polygon's exterior ring, snapped to the nearest
  // vertex so the label anchor always sits on the boundary (on land).
  const exterior = rings.reduce<LonLat[]>(
    (best, ring) => (ring.length > best.length ? ring : best),
    [],
  )
  if (!exterior.length) return { longitude: 120, latitude: 13 }
  let lon = 0
  let lat = 0
  for (const [x, y] of exterior) {
    lon += x
    lat += y
  }
  lon /= exterior.length
  lat /= exterior.length
  let best = exterior[0]
  let bestDist = Infinity
  for (const vertex of exterior) {
    const d = (vertex[0] - lon) ** 2 + (vertex[1] - lat) ** 2
    if (d < bestDist) {
      bestDist = d
      best = vertex
    }
  }
  return { longitude: best[0], latitude: best[1] }
}

function boundsOf(rings: LonLat[][]) {
  let west = Infinity
  let south = Infinity
  let east = -Infinity
  let north = -Infinity
  for (const ring of rings)
    for (const [x, y] of ring) {
      if (x < west) west = x
      if (x > east) east = x
      if (y < south) south = y
      if (y > north) north = y
    }
  return { west, south, east, north }
}

async function fetchProvinceTemps(
  provinces: Province[],
): Promise<(number | null)[]> {
  const params = new URLSearchParams({
    latitude: provinces.map((p) => p.latitude.toFixed(3)).join(','),
    longitude: provinces.map((p) => p.longitude.toFixed(3)).join(','),
    current: 'temperature_2m',
    timezone: 'Asia/Manila',
  })
  const response = await fetch(
    `https://api.open-meteo.com/v1/forecast?${params}`,
    { signal: AbortSignal.timeout(20_000) },
  )
  if (!response.ok) throw new Error(`Temperature request failed (${response.status})`)
  const data: unknown = await response.json()
  const list = Array.isArray(data) ? data : [data]
  return list.map((entry) => {
    const current = (entry as { current?: { temperature_2m?: unknown } })
      ?.current
    const temp = current?.temperature_2m
    return typeof temp === 'number' && Number.isFinite(temp)
      ? Math.round(temp) : null
  })
}

export function attachProvinces(viewer: C.Viewer): () => void {
  let disposed = false
  const alive = () => !disposed && !viewer.isDestroyed()
  let outlineSource: C.DataSource | null = null
  let labelSource: C.CustomDataSource | null = null
  let provinces: Province[] = []
  let loaded = false
  let loading = false
  let temps: (number | null)[] = []
  let tempTimer: ReturnType<typeof setInterval> | null = null

  function labelText(index: number): string {
    const p = provinces[index]
    const temp = temps[index]
    return temp === null || temp === undefined
      ? p.name
      : `${p.name}\n${temp}°C`
  }

  function refreshLabels() {
    if (!alive() || !labelSource) return
    provinces.forEach((p, index) => {
      if (p.label?.label)
        p.label.label.text = new C.ConstantProperty(labelText(index))
    })
    viewer.scene.requestRender()
  }

  async function refreshTemps() {
    if (!alive() || !provinces.length) return
    try {
      temps = await fetchProvinceTemps(provinces)
      if (alive()) refreshLabels()
    } catch {
      // Temperature labels degrade to province names only.
    }
  }

  function syncVisibility() {
    if (!alive()) return
    const map = useMapStore.getState()
    const dashboard = useDashboardStore.getState()
    const settings = useSettingsStore.getState()
    const enabled =
      map.overlays.provinces &&
      settings.showMapLayers &&
      SHOW_TIERS.has(dashboard.zoomTier)
    let view: { west: number; south: number; east: number; north: number } | null =
      null
    if (enabled) {
      try {
        const rect = viewer.camera.computeViewRectangle(C.Ellipsoid.WGS84)
        if (rect)
          view = {
            west: C.Math.toDegrees(rect.west),
            south: C.Math.toDegrees(rect.south),
            east: C.Math.toDegrees(rect.east),
            north: C.Math.toDegrees(rect.north),
          }
      } catch {
        // 2D mode and edge-on views can fail to produce a view rectangle.
      }
    }
    // Fallback when no view rectangle exists (edge-on/2D views): use the
    // camera ground position so provinces still appear over the Philippines.
    const overPh = view
      ? view.west < PH.east &&
        view.east > PH.west &&
        view.south < PH.north &&
        view.north > PH.south
      : (() => {
          const carto = viewer.camera.positionCartographic
          if (!carto) return false
          const lon = C.Math.toDegrees(carto.longitude)
          const lat = C.Math.toDegrees(carto.latitude)
          return lon > PH.west && lon < PH.east && lat > PH.south && lat < PH.north
        })()
    const showOutlines = enabled && overPh
    if (outlineSource) outlineSource.show = showOutlines
    if (!labelSource) return
    labelSource.show = showOutlines
    if (!showOutlines) return
    const clamp = map.terrain
    provinces.forEach((p, index) => {
      if (!p.label?.label) return
      const inView =
        settings.showEntityLabels &&
        (view
          ? p.bounds.west < view.east &&
            p.bounds.east > view.west &&
            p.bounds.south < view.north &&
            p.bounds.north > view.south
          : C.Cartesian3.distance(
              viewer.camera.positionWC,
              C.Cartesian3.fromDegrees(p.longitude, p.latitude),
            ) < 2.5e6)
      p.label.label.show = new C.ConstantProperty(inView)
      p.label.label.heightReference = new C.ConstantProperty(
        clamp ? C.HeightReference.CLAMP_TO_GROUND : C.HeightReference.NONE,
      )
      if (p.label.point)
        p.label.point.heightReference = new C.ConstantProperty(
          clamp ? C.HeightReference.CLAMP_TO_GROUND : C.HeightReference.NONE,
        )
      if (inView) p.label.label.text = new C.ConstantProperty(labelText(index))
    })
    viewer.scene.requestRender()
  }

  async function ensureLoaded() {
    if (loaded || loading || !alive()) return
    loading = true
    useMapStore.getState().setStatus('provinces', 'loading')
    try {
      const data = await loadGeography('provinces')
      if (!alive()) return
      const lines = data.features.map((feature) => ({
        type: 'Feature' as const,
        properties: {
          name: String(feature.properties.ADM2_EN ?? 'Province'),
        },
        geometry: {
          type: 'MultiLineString' as const,
          coordinates: ringsOf(feature),
        },
      }))
      outlineSource = await C.GeoJsonDataSource.load(
        { type: 'FeatureCollection', features: lines },
        {
          stroke: C.Color.fromCssColorString('#7dd3fc').withAlpha(0.85),
          strokeWidth: 1.5,
          clampToGround: true,
        },
      )
      outlineSource.name = 'provinces-outline'
      outlineSource.show = false
      await viewer.dataSources.add(outlineSource)
      labelSource = new C.CustomDataSource('provinces-labels')
      labelSource.show = false
      const clamp = useMapStore.getState().terrain
      provinces = data.features.map((feature) => {
        const rings = ringsOf(feature)
        const anchor = anchorOf(rings)
        const entity = labelSource!.entities.add({
          name: String(feature.properties.ADM2_EN ?? 'Province'),
          position: C.Cartesian3.fromDegrees(
            anchor.longitude,
            anchor.latitude,
          ),
          point: {
            pixelSize: 5,
            color: C.Color.fromCssColorString('#7dd3fc'),
            outlineColor: C.Color.fromCssColorString('#0b1220'),
            outlineWidth: 2,
            heightReference: clamp
              ? C.HeightReference.CLAMP_TO_GROUND
              : C.HeightReference.NONE,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          label: {
            text: String(feature.properties.ADM2_EN ?? 'Province'),
            font: '600 12px Inter, sans-serif',
            fillColor: C.Color.fromCssColorString('#e2e8f0'),
            style: C.LabelStyle.FILL_AND_OUTLINE,
            outlineColor: C.Color.fromCssColorString('#0b1220'),
            outlineWidth: 4,
            pixelOffset: new C.Cartesian2(0, -14),
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
            showBackground: true,
            backgroundColor: C.Color.fromCssColorString('#0b1220').withAlpha(0.7),
            backgroundPadding: new C.Cartesian2(5, 3),
            heightReference: clamp
              ? C.HeightReference.CLAMP_TO_GROUND
              : C.HeightReference.NONE,
          },
        })
        return {
          name: String(feature.properties.ADM2_EN ?? 'Province'),
          longitude: anchor.longitude,
          latitude: anchor.latitude,
          bounds: boundsOf(rings),
          label: entity,
        }
      })
      await viewer.dataSources.add(labelSource)
      loaded = true
      useMapStore.getState().setStatus('provinces', 'ready')
      void refreshTemps()
      tempTimer = setInterval(() => void refreshTemps(), TEMP_REFRESH_MS)
      syncVisibility()
    } catch {
      if (alive()) useMapStore.getState().setStatus('provinces', 'error')
    } finally {
      loading = false
    }
  }

  const unMap = useMapStore.subscribe((state, previous) => {
    if (state.overlays.provinces !== previous.overlays.provinces) {
      if (state.overlays.provinces) void ensureLoaded()
      syncVisibility()
    } else if (
      state.terrain !== previous.terrain ||
      state.overlays !== previous.overlays
    )
      syncVisibility()
  })
  const unDashboard = useDashboardStore.subscribe((state, previous) => {
    if (state.zoomTier !== previous.zoomTier) syncVisibility()
  })
  const unSettings = useSettingsStore.subscribe((state, previous) => {
    if (
      state.showMapLayers !== previous.showMapLayers ||
      state.showEntityLabels !== previous.showEntityLabels
    )
      syncVisibility()
  })
  const unMove = viewer.camera.moveEnd.addEventListener(syncVisibility)
  if (useMapStore.getState().overlays.provinces) void ensureLoaded()
  return () => {
    disposed = true
    unMap()
    unDashboard()
    unSettings()
    unMove()
    if (tempTimer) clearInterval(tempTimer)
    if (alive()) {
      if (outlineSource) viewer.dataSources.remove(outlineSource, true)
      if (labelSource) viewer.dataSources.remove(labelSource, true)
    }
  }
}
