# Startup performance

The startup path was changed after reports of slow loading.

## Changes

- Cesium is now a tree-shaken, lazy renderer chunk. Its former blocking 6.1 MB
  script is no longer in the HTML startup path; controls/search work while the
  renderer downloads. A navigation request made before initialization is queued.
- Search uses a generated 287 KB name/IATA/destination index rather than loading
  all four geographic datasets and awaiting their cache writes.
- Default country/city overlays total about 280 KB. Build-time render derivatives
  strip unused metadata while preserving source names and exact coordinates.
  Original GeoJSON downloads remain unchanged. Airports/ports load on selection.
- A bundled NASA Blue Marble basemap (locally tiled, geographic scheme, both
  poles covered) appears independently of online tile providers. Missing or
  failed street/satellite/observation tiles resolve to transparent, so the
  permanent basemap remains visible underneath. It is a cloud-free 2002
  composite, not current imagery.
- The renderer draws on demand instead of continuously while stationary. Quality,
  layers, navigation and asynchronous tile arrivals explicitly/automatically request frames.
- Flat-globe points/borders avoid ground-clamping work. Clamping is enabled when
  terrain is actually active. Point entities are created directly rather than
  generating and immediately discarding default GeoJSON marker billboards.
- Viewer creation is scheduled and canceled correctly during StrictMode's initial
  development cleanup, avoiding two WebGL initializations.
- Fresh, revision-matched reference caches are used immediately for up to seven
  days. Expired/missing caches fetch current bundled reference files, with a
  four-second deadline and explicit stale-cache fallback. Cache writes do not
  block the data consumer. Bump `referenceCacheRevision` when bundled data changes.

## Local evidence

One cold production-preview Chrome run using software WebGL, same machine:

| Measurement | Before | After |
| --- | ---: | ---: |
| Search results usable | 3,937 ms | 230 ms |
| Controls present in DOM | 1,633 ms | 200 ms |
| First contentful paint | 1,196 ms | 608 ms |

The running development server reached search results in 306 ms in a separate run.
These are local observations, not deployment-wide guarantees. Online imagery still
has its own network latency; its loading no longer blocks the controls/search.

The startup regression holds the renderer request open and verifies IATA search
works without requesting full overlays. It then releases the renderer, blocks
online tile providers, verifies the local background and queued navigation, and
checks that WebGL drawing settles to zero during a one-second idle window.

## Reproduce

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 5175
# In another terminal:
npm run test:startup
npm run test:browser
npm test
npm run lint
```

The browser scripts use installed Chrome on Windows; browser path and preview URL
can be overridden as described in the README. `npm run data:search` regenerates
both search and render derivatives; build/dev startup also runs the generator.
