# Calamity data feeds — status and unresolved dependencies

## Connected

| Feed | Coverage | Notes |
|---|---|---|
| USGS earthquake feed (M2.5+, past day) | Global | `src/data/earthquakes.ts`, `src/store/earthquakeStore.ts`, 60 s refresh |
| GDACS FL/TC/VO report centroids | Global | `server/gdacs.mjs` fixed gateway with cache/failure backoff, 5 min refresh |
| NASA EONET v3 open events | Global | `src/data/eonet.ts`, `src/store/eonetStore.ts`, 15 min refresh. Wildfires, volcanoes, floods, landslides, severe storms only; other categories omitted |

## Marker icons

Calamity/hazard markers use the Map Icons Collection
(https://mapicons.mapsmarker.com), licensed CC BY-SA 3.0. SVGs are vendored in
`public/icons/` via `src/data/mapIcons.ts` (hotlinking is not permitted).
Landslide uses the closest available icon (avalanche) — the collection has no
dedicated landslide marker.

## Rendering and classification

- `src/data/calamity.ts` — internal 6-tier visual signal system, information-type
  distinctions, zoom tiers (`zoomTierFromAltitude`), documented GDACS/magnitude
  mapping rules. Official warning levels are never auto-converted.
- `src/cesium/naturalEvents.ts` — EONET billboards plus source-supplied Polygon /
  MultiPolygon footprints. View-rectangle culling on camera `moveEnd` and a
  200-per-type recency cap bound entity counts; this is a display limit only.
- `src/cesium/dashboard.ts` — USGS epicenters filtered to M4.5+ at global zoom tier.
- `src/cesium/naturalHazards.ts` — GDACS centroid markers.
- Selection is unified per feed in `dashboardStore` (`selectedEventId`,
  `selectedHazardId`, `selectedNaturalId`) and shown in `MapEventPopup`.

## Unresolved data dependencies (not fabricated)

- **PAGASA** — no public machine-readable warning API confirmed; official
  bulletins remain manual links in `MonitoringPanels`.
- **PHIVOLCS** — no public API confirmed; alert levels and volcanic bulletins
  remain manual links.
- **Cyclone tracks / forecast cones / wind-signal areas** — GDACS TC feed
  supplies report centroids only. PAGASA/JTWC/IBTrACS track endpoints need
  access and licensing review before integration.
- **USGS ShakeMap contours** — per-event ShakeMap GeoJSON endpoints exist but
  are not yet fetched; magnitude-based points only.
- **NASA FIRMS** — thermal anomalies require a free MAP_KEY (registration);
  not yet configured.
- **Flood extent / inundation boundaries** — no validated flood-extent feed
  connected; GDACS FL centroids and EONET flood polygons are event reports,
  not measured inundation.
- **Tsunami / storm-surge warnings, fault lines, liquefaction/landslide
  susceptibility polygons, LGU/NOAH/GeoRiskPH datasets** — no connected
  source; marked "Not connected" in the hazard controls.
- **Himawari-9 / IMERG / VIIRS GIBS layers** — provider entries exist but are
  not wired as selectable overlays (time-parameter handling pending).
- **Geocoding beyond bundled search index** — Photon/Overpass/Geoapify not yet
  integrated; no paid services introduced.

## Live traffic and environmental overlays (added later)

- **Earthquakes** now use the USGS/NEIC FDSN event catalog
  (`earthquake.usgs.gov/fdsnws/event/1/query?format=geojson`) — the official
  successor to the retired IRIS `service.iris.edu/fdsnws/event` service that
  powers the IRIS Earthquake Browser. Range selector: past 24 h / 30 days.
  Magnitude-scaled epicentral-area ellipses are rendered as *estimates*, not
  official ShakeMap or warning zones.
- **Live aircraft** — adsb.lol REST via same-origin proxy
  `/api/flights/lat/{lat}/lon/{lon}/dist/{nm}` (`server/flights.mjs`, wired in
  `vite.config.ts` and `server/index.mjs`) because api.adsb.lol sends no CORS
  headers. Parser: `src/data/flights.ts`; store: `src/store/flightStore.ts`;
  renderer: `src/cesium/flights.ts`. Community receiver coverage — positions
  may be delayed or missing.
- **Live vessels (AIS)** — AISStream WebSocket relayed through
  `/api/aisstream` (`server/aisstream.mjs`). The API key is injected
  server-side from `server/.env` and never reaches the browser. Client:
  `src/store/vesselStore.ts`, `src/cesium/vessels.ts`. Note: at time of
  writing the upstream endpoint accepted the WebSocket handshake but did not
  deliver subscription data — verify the key and service status.
- **Weather imagery** — NASA GIBS WMTS layers (`src/cesium/weather.ts`,
  toggles in `MapHazardControls`): Himawari-9 Band13 clean infrared (clouds),
  GPM IMERG precipitation rate, Himawari-9 Air Mass RGB. Periodic composites,
  `{time}` bucketed per refresh interval. No wind-barb provider connected.
- **Copernicus GFM observed flood extent** — public STAC catalog
  (`stac.eodc.eu`) + TiTiler COG tiles (`src/data/gfm.ts`,
  `src/store/gfmStore.ts`, `src/cesium/gfm.ts`). Up to 8 most recent scenes
  intersecting the view, tiles restricted to actual COG bounds. Sentinel-1
  SAR-derived model output — not surveyed inundation or an official warning.
- All billboard markers (earthquakes, GDACS, EONET, flights, vessels) are
  culled to the camera-facing hemisphere (`src/cesium/visibility.ts`) and
  depth-tested, so far-side markers no longer render through the globe.
