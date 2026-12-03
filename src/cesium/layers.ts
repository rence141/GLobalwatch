import * as C from 'cesium'
import { useMapStore, type Overlay } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { appConfig } from '../config/app'
import { providers } from '../data/providers'
import { useProviderStore } from '../store/providerStore'
import type { LayerStatus } from '../store/mapStore'
import { featureName, loadGeography } from './geography'
import { isFacingCamera } from './visibility'
import {
  createSatelliteLayer,
  guardImageryProvider,
  smoothstep,
} from './imagery'
import {
  geometryStats,
  type GeoPolygonGeometry,
} from '../data/area'

/** All asynchronous work belongs to one viewer generation and is ignored after disposal. */
export function attachLayers(viewer: C.Viewer): () => void {
  let disposed = false
  const sources = new Map<Overlay, C.DataSource>()
  const pending = new Set<string>()
  const failed = new Set<string>()
  const placeLabels: { entity: C.Entity; source: C.DataSource; longitude: number; latitude: number; priority: number; range: number }[] = []
  function updatePlaceLabels() {
    if (!alive()) return
    const occupied: { x: number; y: number; width: number }[] = []
    const labelsEnabled = useSettingsStore.getState().showEntityLabels
    for (const place of [...placeLabels].sort((a, b) => a.priority - b.priority)) {
      const position = place.entity.position?.getValue(viewer.clock.currentTime)
      const screen = position && C.SceneTransforms.worldToWindowCoordinates(viewer.scene, position)
      const width = (place.entity.name?.length ?? 10) * 7 + 12
      const show = !!(labelsEnabled && place.source.show && position && screen &&
        C.Cartesian3.distance(viewer.camera.positionWC, position) <= place.range &&
        (viewer.scene.mode !== C.SceneMode.SCENE3D || isFacingCamera(viewer, place.longitude, place.latitude)) &&
        screen.x >= 0 && screen.y >= 0 && screen.x <= viewer.canvas.clientWidth && screen.y <= viewer.canvas.clientHeight &&
        !occupied.some((box) => Math.abs(screen.y - box.y) < 24 && Math.abs(screen.x - box.x) < (width + box.width) / 2))
      if (place.entity.label) place.entity.label.show = new C.ConstantProperty(show)
      if (show && screen) occupied.push({ x: screen.x, y: screen.y, width })
    }
    viewer.scene.requestRender()
  }
  let satellite: C.ImageryLayer | undefined
  let eez: C.ImageryLayer | undefined
  let terrain: C.ArcGISTiledElevationTerrainProvider | undefined
  const flat = viewer.terrainProvider
  const street = viewer.imageryLayers.get(1)
  let satelliteWeight = useMapStore.getState().imagery === 'street' ? 0 : 1
  let lastUpdate = performance.now()

  // Fade the selected cartography into Blue Marble over regional distances.
  // The same opacity applies to every tile, including at ±180° longitude.
  function updateDetail() {
    const now = performance.now()
    const step = Math.min(1, (now - lastUpdate) / 320)
    lastUpdate = now
    const target = useMapStore.getState().imagery === 'street' ? 0 : 1
    satelliteWeight += C.Math.clamp(target - satelliteWeight, -step, step)
    const height = viewer.camera.positionCartographic.height
    const detail = viewer.scene.mode === C.SceneMode.SCENE3D
      ? 1 - smoothstep((height - 1_000_000) / 5_000_000) : 1
    function setOpacity(layer: C.ImageryLayer, alpha: number) {
      if (layer.alpha === alpha && layer.show === (alpha > 0)) return
      layer.alpha = alpha
      layer.show = alpha > 0
      viewer.scene.requestRender()
    }
    setOpacity(street, detail * (1 - satelliteWeight))
    if (satellite) setOpacity(satellite, detail * satelliteWeight)
  }
  const stopDetail = viewer.scene.preUpdate.addEventListener(updateDetail)
  function status(
    id: Overlay | 'terrain' | 'satellite' | 'street' | 'earth',
    value: LayerStatus,
  ) {
    if (id !== 'street' && id !== 'earth')
      useMapStore.getState().setStatus(id, value)
    if (
      id === 'earth' ||
      id === 'street' ||
      id === 'satellite' ||
      id === 'terrain' ||
      id === 'eez'
    ) {
      const store = useProviderStore.getState()
      if (value === 'idle' || store.connections[id]?.state === value) return
      store.update(id, {
        state: value,
        retrievedAt:
          value === 'ready'
            ? Date.now()
            : (store.connections[id]?.retrievedAt ?? null),
      })
    }
  }
  const alive = () => !disposed && !viewer.isDestroyed()
  const timers = new Set<ReturnType<typeof setTimeout>>()
  function deadline(id: 'satellite' | 'terrain' | 'eez' | 'street' | 'earth') {
    const timer = setTimeout(() => {
      timers.delete(timer)
      if (alive() && !failed.has(id)) {
        failed.add(id)
        status(id, 'error')
        sync()
      }
    }, appConfig.requestTimeoutMs)
    timers.add(timer)
    return () => {
      clearTimeout(timer)
      timers.delete(timer)
    }
  }
  function initialise<T>(promise: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout>
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('Provider initialization timed out')),
        appConfig.requestTimeoutMs,
      )
      timers.add(timer)
    })
    return Promise.race([promise, timeout]).finally(() => {
      clearTimeout(timer)
      timers.delete(timer)
    })
  }
  function watchImages(
    provider: C.ImageryProvider,
    id: 'satellite' | 'eez' | 'street' | 'earth',
  ) {
    let cancel: (() => void) | undefined
    const requestImage = provider.requestImage.bind(provider)
    provider.requestImage = (...args) => {
      const image = requestImage(...args)
      if (!image) return undefined
      cancel ??= deadline(id)
      return Promise.resolve(image).then((result) => {
        cancel?.()
        if (alive()) {
          failed.delete(id)
          status(id, 'ready')
        }
        return result
      })
    }
    provider.errorEvent.addEventListener(() => {
      cancel?.()
      if (alive() && !failed.has(id)) {
        failed.add(id)
        status(id, 'error')
        sync()
      }
    })
  }
  const clamping = new WeakMap<C.DataSource, boolean>()
  const labels = new WeakMap<C.DataSource, boolean>()
  function applyClamping(source: C.DataSource, enabled: boolean) {
    if (clamping.get(source) === enabled) return
    clamping.set(source, enabled)
    const reference = new C.ConstantProperty(
      enabled ? C.HeightReference.CLAMP_TO_GROUND : C.HeightReference.NONE,
    )
    for (const entity of source.entities.values) {
      if (entity.point) entity.point.heightReference = reference
      if (entity.label) entity.label.heightReference = reference
      if (entity.polyline)
        entity.polyline.clampToGround = new C.ConstantProperty(true)
      if (entity.polygon) {
        entity.polygon.height = new C.ConstantProperty(0)
        entity.polygon.heightReference = reference
      }
    }
  }
  function sync() {
    if (!alive()) return
    const map = useMapStore.getState()
    const settings = useSettingsStore.getState()
    const visible = settings.showMapLayers
    // The bundled Blue Marble basemap is permanent. It covers the poles and
    // supplies a complete fallback under every online/observation layer.
    const earth = viewer.imageryLayers.get(0)
    if (earth) {
      earth.show = true
      earth.alpha = 1
    }
    if (
      map.imagery !== 'street' &&
      !satellite &&
      !pending.has('satellite') &&
      !failed.has('satellite')
    ) {
      pending.add('satellite')
      status('satellite', 'loading')
      initialise(
        Promise.resolve().then(createSatelliteLayer),
      )
        .then((layer) => {
          if (!alive()) { layer.destroy(); return }
          satellite = layer
          viewer.imageryLayers.add(satellite, 2)
          watchImages(satellite.imageryProvider, 'satellite')
        })
        .catch(() => {
          failed.add('satellite')
          if (alive()) status('satellite', 'error')
        })
        .finally(() => {
          pending.delete('satellite')
          sync()
        })
    }
    // Some elevation services cover only Mercator latitudes. Their terrain
    // mesh cannot close the poles, even when base imagery covers the Earth.
    const coverage = terrain?.tilingScheme.rectangle
    const view = viewer.camera.computeViewRectangle(C.Ellipsoid.WGS84)
    const coversView = coverage && view &&
      coverage.south <= view.south && coverage.north >= view.north &&
      coverage.west <= view.west && coverage.east >= view.east &&
      (view.west <= view.east || (coverage.west === -Math.PI && coverage.east === Math.PI))
    const nextTerrain =
      map.terrain && terrain && coversView && !failed.has('terrain') ? terrain : flat
    if (viewer.terrainProvider !== nextTerrain)
      viewer.terrainProvider = nextTerrain
    if (
      map.terrain &&
      !terrain &&
      !pending.has('terrain') &&
      !failed.has('terrain')
    ) {
      pending.add('terrain')
      status('terrain', 'loading')
      initialise(
        C.ArcGISTiledElevationTerrainProvider.fromUrl(providers.terrain.url),
      )
        .then((provider) => {
          if (!alive()) return
          terrain = provider
          let cancel: (() => void) | undefined
          const request = provider.requestTileGeometry.bind(provider)
          provider.requestTileGeometry = (...args) => {
            const result = request(...args)
            if (!result) return undefined
            cancel ??= deadline('terrain')
            return result.then((tile) => {
              cancel?.()
              if (alive() && !failed.has('terrain')) status('terrain', 'ready')
              return tile
            })
          }
          provider.errorEvent.addEventListener(() => {
            cancel?.()
            if (alive()) {
              failed.add('terrain')
              status('terrain', 'error')
              sync()
            }
          })
        })
        .catch(() => {
          failed.add('terrain')
          if (alive()) status('terrain', 'error')
        })
        .finally(() => {
          pending.delete('terrain')
          sync()
        })
    }
    for (const id of Object.keys(map.overlays) as Overlay[]) {
      const show = visible && map.overlays[id]
      if (id === 'eez') {
        if (show && !eez) {
          const provider = new C.WebMapServiceImageryProvider({
            url: providers.eez.url,
            layers: 'eez',
            parameters: { transparent: true, format: 'image/png' },
            credit: 'Marine Regions / VLIZ — maritime boundaries and EEZ',
            maximumLevel: 8,
          })
          guardImageryProvider(provider, { transparentOnError: true })
          status('eez', 'loading')
          watchImages(provider, 'eez')
          eez = new C.ImageryLayer(provider, {
            alpha: 0.65,
            minificationFilter: C.TextureMinificationFilter.LINEAR,
            magnificationFilter: C.TextureMagnificationFilter.LINEAR,
            maximumAnisotropy: 8,
          })
          viewer.imageryLayers.add(eez)
        }
        if (eez) eez.show = show
        continue
      }
      // Provinces render through attachProvinces (outlines + temperature
      // labels gated by zoom tier), not the generic point-feature path.
      if (id === 'provinces') continue
      const source = sources.get(id)
      if (source) {
        source.show = show
        applyClamping(
          source,
          !!terrain && viewer.terrainProvider === terrain,
        )
        if (labels.get(source) !== settings.showEntityLabels) {
          labels.set(source, settings.showEntityLabels)
          for (const entity of source.entities.values)
            if (entity.label)
              entity.label.show = new C.ConstantProperty(
                settings.showEntityLabels,
              )
        }
      } else if (show && !pending.has(id) && !failed.has(id)) {
        pending.add(id)
        status(id, 'loading')
        const countries = id === 'borders' || id === 'territories'
        loadGeography(countries ? 'countries' : id)
          .then(async (data) => {
            // Polygon outlines rendered as lines avoid unsupported wide WebGL polygon outlines.
            const toLines = (f: (typeof data.features)[number]) => ({
              ...f,
              geometry: {
                type: 'MultiLineString' as const,
                coordinates:
                  f.geometry.type === 'Polygon'
                    ? f.geometry.coordinates
                    : (f.geometry.coordinates as unknown[][]).flat(),
              },
            })
            const rendered =
              id === 'borders'
                ? {
                    type: 'FeatureCollection',
                    features: data.features.map(toLines),
                  }
                : countries
                  ? {
                      // Territories keep their fill, but dateline-spanning or
                      // very dense countries (Russia, Antarctica, Fiji…) are
                      // drawn as outlines — tessellating them crashes the
                      // Cesium geometry worker ("Too many properties").
                      type: 'FeatureCollection',
                      features: data.features.map((f) => {
                        const geometry = f.geometry as
                          | GeoPolygonGeometry
                          | null
                          | undefined
                        const stats = geometry
                          ? geometryStats(geometry)
                          : { vertices: 0, span: 0 }
                        return stats.span > 150 || stats.vertices > 1500
                          ? toLines(f)
                          : f
                      }),
                    }
                  : data
            const ds = countries
              ? await C.GeoJsonDataSource.load(rendered, {
                  stroke: C.Color.fromCssColorString('#243c55'),
                  strokeWidth: 2,
                  fill: C.Color.fromCssColorString('#3b82f6').withAlpha(0.12),
                  clampToGround: true,
                })
              : new C.CustomDataSource(id)
            if (!alive()) return
            ds.name = id
            if (id === 'borders') {
              for (const feature of data.features) {
                const longitude = Number(feature.properties.labelLongitude)
                const latitude = Number(feature.properties.labelLatitude)
                if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue
                const priority = Number(feature.properties.labelRank) || 5
                const range = priority <= 2 ? 4e7 : priority <= 4 ? 1.8e7 : 6e6
                const entity = ds.entities.add({
                  name: featureName(feature),
                  position: C.Cartesian3.fromDegrees(longitude, latitude),
                  label: {
                    text: featureName(feature), font: 'bold 14px sans-serif',
                    fillColor: C.Color.WHITE, style: C.LabelStyle.FILL_AND_OUTLINE,
                    outlineColor: C.Color.fromCssColorString('#122033'), outlineWidth: 4,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                    showBackground: true, backgroundColor: C.Color.fromCssColorString('#122033').withAlpha(0.7),
                    backgroundPadding: new C.Cartesian2(5, 3),
                    distanceDisplayCondition: new C.DistanceDisplayCondition(0, range),
                  },
                })
                placeLabels.push({ entity, source: ds, longitude, latitude, priority, range })
              }
            }
            if (!countries) {
              const color = C.Color.fromCssColorString(
                id === 'airports'
                  ? '#fbbf24'
                  : id === 'ports'
                    ? '#22d3ee'
                    : '#e2e8f0',
              )
              const isCity = id === 'cities'
              for (const feature of data.features) {
                const [longitude, latitude] = feature.geometry.coordinates as [
                  number,
                  number,
                ]
                const entity = ds.entities.add({
                  name: featureName(feature),
                  properties: {
                    placeName: featureName(feature),
                    placeKind: isCity ? 'city' : id === 'airports' ? 'airport' : 'port',
                  },
                  position: C.Cartesian3.fromDegrees(longitude, latitude),
                  point: {
                    pixelSize: isCity ? 5 : 7,
                    color,
                    outlineColor: C.Color.BLACK,
                    outlineWidth: 1,
                    scaleByDistance: new C.NearFarScalar(1e5, 1.3, 1e7, 0.6),
                  },
                  // Cities show their name in a hover tooltip instead of a
                  // permanent label — hundreds of always-on labels collide.
                  label: isCity
                    ? undefined
                    : {
                        text: featureName(feature),
                        font: 'bold 13px sans-serif',
                        fillColor: color,
                        style: C.LabelStyle.FILL_AND_OUTLINE,
                        outlineColor: C.Color.BLACK,
                        outlineWidth: 3,
                        disableDepthTestDistance: Number.POSITIVE_INFINITY,
                        showBackground: true,
                        backgroundColor: C.Color.fromCssColorString('#122033').withAlpha(0.75),
                        backgroundPadding: new C.Cartesian2(4, 2),
                        pixelOffset: new C.Cartesian2(10, -8),
                        horizontalOrigin: C.HorizontalOrigin.LEFT,
                        distanceDisplayCondition: new C.DistanceDisplayCondition(
                          0,
                          1.5e6,
                        ),
                      },
                })
                if (!isCity)
                  placeLabels.push({ entity, source: ds, longitude, latitude, priority: 10, range: 1.5e6 })
              }
            }
            sources.set(id, ds)
            await viewer.dataSources.add(ds)
            if (alive()) status(id, 'ready')
          })
          .catch(() => {
            failed.add(id)
            if (alive()) status(id, 'error')
          })
          .finally(() => {
            pending.delete(id)
            sync()
          })
      }
    }
    updatePlaceLabels()
    viewer.scene.requestRender()
  }
  const unMap = useMapStore.subscribe((state, previous) => {
    if (
      state.imagery !== previous.imagery ||
      state.terrain !== previous.terrain ||
      state.overlays !== previous.overlays
    )
      sync()
  })
  const unSettings = useSettingsStore.subscribe((state, previous) => {
    if (state.showEntityLabels !== previous.showEntityLabels ||
        state.showMapLayers !== previous.showMapLayers) sync()
  })
  const unMove = viewer.camera.moveEnd.addEventListener(sync)
  status('earth', 'loading')
  watchImages(viewer.imageryLayers.get(0).imageryProvider, 'earth')
  status('street', 'loading')
  watchImages(viewer.imageryLayers.get(1).imageryProvider, 'street')
  const firstSync = setTimeout(() => {
    timers.delete(firstSync)
    sync()
  }, 150)
  timers.add(firstSync)
  return () => {
    disposed = true
    unMap()
    stopDetail()
    unSettings()
    unMove()
    for (const timer of timers) clearTimeout(timer)
  }
}
