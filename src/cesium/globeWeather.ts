import * as C from 'cesium'
import { fetchWeatherGrid, weatherColor, weatherValue, type WeatherGrid } from '../data/globeWeather'
import { useGlobeWeatherStore } from '../store/globeWeatherStore'
import { isFacingCamera } from './visibility'

/** Forecast samples and wind vectors are drawn by Cesium, on the existing globe. */
export function attachGlobeWeather(viewer: C.Viewer): () => void {
  const source = new C.CustomDataSource('globe-weather-forecast')
  void viewer.dataSources.add(source)
  const particles = viewer.scene.primitives.add(new C.PointPrimitiveCollection()) as C.PointPrimitiveCollection
  const flow: { point: C.PointPrimitive; longitude: number; latitude: number; east: number; north: number; seed: number }[] = []
  const cache = new Map<string, WeatherGrid>()
  let imagery: C.ImageryLayer | undefined
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastRequest = 0, generation = 0, disposed = false, drawVersion = 0
  const alive = () => !disposed && !viewer.isDestroyed()
  const clear = () => {
    source.entities.removeAll()
    particles.removeAll(); flow.length = 0
    if (imagery && alive()) viewer.imageryLayers.remove(imagery, true)
    imagery = undefined
  }
  async function draw() {
    const version = ++drawVersion
    clear()
    if (!alive()) return
    const state = useGlobeWeatherStore.getState()
    const { grid, layer, leadHours } = state
    if (!grid || !layer) { viewer.scene.requestRender(); return }
    const { bounds, columns, rows } = grid
    const width = (bounds.east - bounds.west + 360) % 360 || 360
    const height = bounds.north - bounds.south
    const canvas = document.createElement('canvas')
    canvas.width = columns * 64; canvas.height = rows * 64
    const context = canvas.getContext('2d')!
    for (let i = 0; i < grid.cells.length; i++) {
      const cell = grid.cells[i]
      const value = weatherValue(cell, layer, leadHours)
      if (value === null) continue
      if (!((layer === 'rain24' && value < 0.1) || (layer === 'thunderstorms' && value === 0))) {
        context.fillStyle = weatherColor(layer, value)
        context.fillRect((i % columns) * 64, (rows - 1 - Math.floor(i / columns)) * 64, 64, 64)
      }
      const facing = viewer.scene.mode !== C.SceneMode.SCENE3D || isFacingCamera(viewer, cell.longitude, cell.latitude)
      if (layer === 'wind' && value > 0) {
        const direction = cell.values.wind_direction_10m?.[leadHours]
        if (typeof direction === 'number') {
          const radians = C.Math.toRadians(direction + 180) // meteorological FROM -> travel TO
          const length = Math.min(width / columns, height / rows) * (0.15 + Math.min(value, 80) / 160)
          const east = Math.sin(radians) * length / Math.max(0.2, Math.cos(C.Math.toRadians(cell.latitude)))
          const north = Math.cos(radians) * length
          source.entities.add({
            name: `${value.toFixed(1)} km/h · wind from ${direction.toFixed(0)}°`,
            polyline: {
              positions: [-0.5, 0.5].map(offset => C.Cartesian3.fromDegrees(
                cell.longitude + offset * east,
                Math.max(-85, Math.min(85, cell.latitude + offset * north)),
              )),
              width: 3, clampToGround: true,
              material: new C.PolylineArrowMaterialProperty(C.Color.fromCssColorString('#163b58')),
            },
          })
          for (let trail = 0; trail < 3; trail++) {
            const point = particles.add({
              position: C.Cartesian3.fromDegrees(cell.longitude, cell.latitude, 1000),
              pixelSize: 3, color: C.Color.WHITE.withAlpha(1 - trail * 0.2),
              outlineColor: C.Color.fromCssColorString('#163b58'), outlineWidth: 1,
            })
            flow.push({ point, longitude: cell.longitude, latitude: cell.latitude, east, north, seed: i * 0.13 + trail * 0.12 })
          }
        }
      }
      if (facing && viewer.camera.positionCartographic.height < 9e6 && (layer !== 'thunderstorms' || value === 1)) {
        const text = layer === 'thunderstorms' ? 'Thunderstorm forecast' : `${value.toFixed(layer === 'waves' ? 1 : 0)}${layer === 'wind' ? ' km/h' : layer === 'temperature' ? '°C' : layer === 'waves' ? ' m' : ' mm'}`
        source.entities.add({
          name: text, position: C.Cartesian3.fromDegrees(cell.longitude, cell.latitude),
          label: {
            text, font: 'bold 11px sans-serif', fillColor: C.Color.WHITE,
            style: C.LabelStyle.FILL_AND_OUTLINE, outlineColor: C.Color.BLACK, outlineWidth: 3,
            showBackground: true, backgroundColor: C.Color.BLACK.withAlpha(0.6),
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        })
      }
    }
    const provider = await C.SingleTileImageryProvider.fromUrl(canvas.toDataURL('image/png'), {
      rectangle: C.Rectangle.fromDegrees(bounds.west, bounds.south, bounds.east, bounds.north),
      credit: 'Open-Meteo · CC BY 4.0 · sampled numerical forecast grid',
    })
    if (!alive() || version !== drawVersion) return
    // Blend on top of the selected basemap; country/city entities remain legible.
    imagery = viewer.imageryLayers.addImageryProvider(provider)
    imagery.alpha = 0.28
    viewer.scene.requestRender()
  }

  function boundsForView() {
    const rectangle = viewer.camera.computeViewRectangle(C.Ellipsoid.WGS84)
    if (!rectangle) return { west: -180, east: 180, south: -80, north: 80 }
    return {
      west: C.Math.toDegrees(rectangle.west), east: C.Math.toDegrees(rectangle.east),
      south: Math.max(-80, C.Math.toDegrees(rectangle.south)), north: Math.min(80, C.Math.toDegrees(rectangle.north)),
    }
  }
  async function load() {
    if (!alive()) return
    const layer = useGlobeWeatherStore.getState().layer
    if (!layer) return
    const bounds = boundsForView(), marine = layer === 'waves'
    if (bounds.south >= bounds.north) {
      useGlobeWeatherStore.setState({ status: 'error', grid: null, error: 'Forecast sampling is limited to 80°S–80°N.' })
      return
    }
    const key = `${marine}:${Object.values(bounds).map(v => v.toFixed(2)).join(',')}`
    const cached = cache.get(key)
    if (cached && Date.now() - cached.retrievedAt < 30 * 60_000) {
      useGlobeWeatherStore.setState({ status: 'ready', grid: cached, error: '' }); return
    }
    const job = ++generation
    controller?.abort(); controller = new AbortController()
    lastRequest = Date.now()
    try {
      const grid = await fetchWeatherGrid(bounds, marine, AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]))
      if (!alive() || job !== generation) return
      if (cache.size >= 6) cache.delete(cache.keys().next().value!)
      cache.set(key, grid)
      useGlobeWeatherStore.setState({ status: 'ready', grid, error: '' })
    } catch (error) {
      if (!alive() || job !== generation || controller?.signal.aborted) return
      useGlobeWeatherStore.setState({ status: 'error', grid: null, error: error instanceof Error ? error.message : 'Forecast unavailable' })
    }
  }
  function schedule() {
    if (timer) clearTimeout(timer)
    generation++; controller?.abort()
    const layer = useGlobeWeatherStore.getState().layer
    if (!layer) return
    const bounds = boundsForView()
    const key = `${layer === 'waves'}:${Object.values(bounds).map(v => v.toFixed(2)).join(',')}`
    const cached = cache.get(key)
    if (cached && Date.now() - cached.retrievedAt < 30 * 60_000) {
      useGlobeWeatherStore.setState({ status: 'ready', grid: cached, error: '' })
      return
    }
    useGlobeWeatherStore.setState({ status: 'loading', grid: null, error: '' })
    timer = setTimeout(() => { void load() }, Math.max(700, 15_000 - (Date.now() - lastRequest)))
  }
  const stopStore = useGlobeWeatherStore.subscribe((state, previous) => {
    if (state.layer !== previous.layer) schedule()
    if (state.grid !== previous.grid || state.layer !== previous.layer || state.leadHours !== previous.leadHours) void draw()
  })
  const stopMove = viewer.camera.moveEnd.addEventListener(schedule)
  const animation = setInterval(() => {
    const state = useGlobeWeatherStore.getState()
    if (alive() && !document.hidden && state.layer === 'wind' && state.animate && state.grid) {
      for (const particle of flow) {
        const phase = ((performance.now() / 1800 + particle.seed) % 1) - 0.5
        const longitude = particle.longitude + phase * particle.east
        const latitude = Math.max(-85, Math.min(85, particle.latitude + phase * particle.north))
        particle.point.position = C.Cartesian3.fromDegrees(longitude, latitude, 1000)
        particle.point.show = viewer.scene.mode !== C.SceneMode.SCENE3D || isFacingCamera(viewer, longitude, latitude)
      }
      viewer.scene.requestRender()
    }
  }, 125)
  const refresh = setInterval(schedule, 30 * 60_000)
  if (useGlobeWeatherStore.getState().layer) schedule()
  return () => {
    stopStore(); stopMove(); clearInterval(animation); clearInterval(refresh)
    if (timer) clearTimeout(timer)
    generation++; drawVersion++; controller?.abort(); clear()
    disposed = true
    if (!viewer.isDestroyed()) viewer.dataSources.remove(source, true)
    if (!viewer.isDestroyed()) viewer.scene.primitives.remove(particles)
  }
}
