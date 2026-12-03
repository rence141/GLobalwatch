# GLOBAL WATCH

Independent situational awareness and disaster preparedness platform. The active
specification is [roadmap/roadmap.md](roadmap/roadmap.md).

## Run and verify

```sh
npm install
npm run dev
npm run build
npm run lint
npm test
npm run assets:inventory
npm run assets:convert
```

For the browser smoke check, run `npm run build`, start `npm run preview -- --host 127.0.0.1 --port 5175`, then run `npm run test:browser` in another terminal. Windows uses installed Chrome by default; override `GLOBALWATCH_BROWSER_PATH` and `GLOBALWATCH_TEST_URL` when needed. Other platforms need a Playwright Chromium installation or an explicit browser path.

Use `npm.cmd` on PowerShell systems that block npm.ps1. Asset commands run from
this application directory and expect the sibling `../assets/` collection.

## Current foundation

- React, Vite, strict TypeScript, Zustand and CesiumJS.
- Reusable 3D/2D map with street and satellite basemaps, terrain, place search,
  coordinates, reference borders, territory fills, EEZ, airports, ports and cities.
- Real device-based UTC and Philippine Standard Time clocks.
- Central provider registry with attribution, source category, known limitations,
  connection state and retrieval times. Unknown observation dates remain unknown.
- Revisioned, cache-first reference loading with explicit stale-cache fallback and nonblocking cache writes.
- Error boundary, runtime error notice, validated preferences, responsive layout.
- Asset inventory, reproducible pilot conversion and geometry/provenance tests.

The game clock, speed/pause controls, simulation worker and game-save interface
have been removed. Existing legacy IndexedDB saves are left untouched; reference
caching uses the separate `globalwatch-reference-cache` database.

This is a **reference-geography prototype** with a Phase 3 monitoring workspace. USGS earthquake reports, GDACS flood/cyclone/volcanic report locations and NASA EONET natural events (wildfires, volcanoes, floods, landslides, severe storms) update automatically on the map. Official Philippine warnings and measured flood-depth feeds remain unconnected. See [docs/calamity-feeds.md](docs/calamity-feeds.md) for feed status and unresolved data dependencies.
The existing geographic features do not constitute completion of Phase 2 under
the revised roadmap. Official Philippine names, the West Philippine Sea extent,
authoritative maritime distinctions, local administrative boundaries,
measurement tools and public infrastructure coverage still require implementation
and validation. No warning, incident, readiness score or aircraft/vessel position is fabricated.

The [Phase 3 dashboard](docs/phase-3-dashboard.md) adds persisted areas of interest, map selection, source health and source-timestamped USGS reports. Use **Hazards on map** for source layers and on-map report details. `npm run test:dashboard` checks the dashboard against the preview server.

See [docs/foundation-audit.md](docs/foundation-audit.md) for the migration audit,
remaining work and data/asset release gates. See
[docs/development-requirements.md](docs/development-requirements.md) for development rules.

## Source and asset architecture

- `src/store/dashboardStore.ts`: workspace tabs, area of interest and selection state.
- `src/store/earthquakeStore.ts`: automatically enabled USGS adapter with polling/cancellation and retained source snapshots.
- `src/store/hazardStore.ts`: GDACS report-layer state and partial-source failure handling.
- `server/gdacs.mjs`: fixed, cached same-origin source gateway.
- `server/index.mjs`: production app/API server (`npm start` after building).
- `src/cesium/dashboard.ts`: reference extent and reported-epicenter visualization.
- `src/config/app.ts`: common application/cache/request settings.
- `src/data/providers.ts`: provider endpoints, attribution and reference limitations.
- `src/store/providerStore.ts`: connection/retrieval status, never observation status.
- `src/persistence/cache.ts`: committed IndexedDB reference reads/writes.
- `src/cesium/`: deferred viewer lifecycle, on-demand rendering, geographic loader and lazy layers.
- `scripts/build-search-index.mjs`: compact search and render data generated from preserved source downloads.
- `../assets/registry.json`: generated model inventory with SHA-256 fingerprints,
  license evidence and distribution holds. Original downloads remain unchanged.
- `../assets/derived/`: pilot GLB and conversion provenance; not served to users.

Web Workers will be introduced for actual intensive data processing; no synthetic
simulation worker runs in this foundation. No backend or paid provider is added.

## Reference geography and attribution

Bundled [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/)
public-domain datasets, via the
[source GeoJSON repository](https://github.com/nvkelso/natural-earth-vector/tree/master/geojson):

| Local file | Source | Features |
| --- | --- | ---: |
| countries.geojson | ne_110m_admin_0_countries | 177 |
| cities.geojson | ne_110m_populated_places | 243 |
| airports.geojson | ne_10m_airports | 893 |
| ports.geojson | ne_10m_ports | 1081 |

These are generalized selections, not exhaustive infrastructure inventories or
validated official Philippine boundaries. The source observation date is not
supplied by this integration. Basemap imagery is a composite, not live satellite video.

`public/data/eez-bounds.json` holds compact country framing extents derived from
the Marine Regions / VLIZ *Union of the ESRI Country shapefile and the Exclusive
Economic Zones* (version 4). Regenerate it with `npm run data:eez` (set
`EEZ_SOURCE` to a local copy of the GeoJSON to avoid a download). Search-index
generation uses these extents for country destinations; landlocked countries
keep their land extent.

Permanent basemap: bundled [NASA Blue Marble: Land Surface, Ocean Color and Sea Ice](https://visibleearth.nasa.gov/images/57730/the-blue-marble-land-surface-ocean-color-and-sea-ice)
(2002 fixed composite, Reto Stöckli / NASA Earth Observatory), tiled locally in
`public/textures/earth` with a geographic scheme so both poles are covered.
Street tiles: [OpenStreetMap contributors](https://www.openstreetmap.org/copyright),
subject to the [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/).
Satellite basemap: [Sentinel-2 cloudless 2024 by EOX](https://s2maps.eu/), preserving
map-provider credits. Elevation: Esri WorldElevation3D Terrain3D.
International EEZ reference: [Marine Regions / VLIZ](https://www.marineregions.org/webservices.php).
Online service availability is independent of the application. Production access
and release-specific licensing reviews are tracked in the audit; no provider here
is presented as authoritative Philippine geography.

Startup optimizations and local measurements are documented in [docs/startup-performance.md](docs/startup-performance.md). Run `npm run test:startup` against the preview server to check delayed-renderer behavior.

Search names or IATA codes, or enter `latitude, longitude`. Place labels appear
at closer zoom levels. Map overlays can be hidden independently of the basemap.
Reload retries failed provider initializations. Cached references can support
search/overlays after a source failure; the application is not an offline PWA.


See [map hazard monitoring](docs/map-hazard-monitoring.md) for automatic refresh, marker details, source limitations and the Node gateway needed by GDACS. `npm run test:map` verifies the map-first workflow.

Choose **Windy** in the top-bar map selector to use Windy's official weather map
as the main workspace. Winds, temperature, waves, rain/thunder, rain accumulation
and thunderstorms are available above the map. The selected area sets its initial
center; forecast times, units and accumulation periods come from Windy's timeline
and legend. The cyclone link opens Windy's full tracker in a new tab. Return to
**3D Globe** for Global Watch earthquake/disaster markers and terrain. The two map
views do not share custom overlays. No Windy API key is required for this official
[embed](https://embed.windy.com/); Windy loads only when its view is selected.
Run `npm run test:windy` against the dev server to verify map switching and controls.
