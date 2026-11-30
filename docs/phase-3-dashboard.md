# Phase 3 — National monitoring dashboard

## Implemented

The geographic workspace now has Overview, Layers and Sources tabs. Search and
UTC/Philippine Standard Time remain available above the tabs. Tab navigation
supports Arrow Left/Right, Home and End. Mobile keeps the map above the scrolling
workspace, and the renderer remains lazy-loaded.

Area-of-interest controls support:

- Global overview or a country EEZ reference extent.
- Custom named longitude/latitude bounds.
- Two-corner selection on the Earth with Escape cancellation.
- Date-line crossing and persisted custom/reference extents.
- A map outline/badge and area-filtered report lists and epicenter markers.

These are filter rectangles, not official national or maritime boundaries. Country
frames use bounding rectangles derived from the Marine Regions / VLIZ EEZ and
country-union reference (v4). Landlocked states have no EEZ and fall back to their
land extent. The initial view is global; official Philippine geography remains a
separate validation requirement and no official maritime extent has been invented.

Source health counts are derived from actual registered connection states. They
do not represent incidents, hazards or readiness. Weather, aviation, maritime,
readiness and official advisory panels explicitly identify missing integrations.
Airport/seaport shortcuts enable static reference locations, not traffic.

## Original dashboard adapter (subsequently extended)

The optional public [USGS GeoJSON summary feed](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php)
provides reported M2.5+ seismic events from the past day:

`https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson`

The initial dashboard adapter used **Connect USGS reports** in Overview. The later [map monitoring update](map-hazard-monitoring.md) enables source layers automatically and moves polling outside sidebar tabs. No API key or paid service is
introduced. The app polls once per minute only while Overview and the browser tab
are visible. Manual refresh and disconnect are available; disconnect aborts an
in-flight request and late results cannot restore a disconnected source. Connection
enablement is session-only and is not restored automatically after reload.

The adapter preserves source occurrence/update times, review status, event type,
magnitude and depth. Unknown magnitude/depth remain unknown. Non-earthquake event
types are preserved rather than reclassified. Invalid/duplicate records are omitted
with a visible count. Source links are restricted to HTTPS USGS event-page URLs.

The feed generation time, event occurrence time and local retrieval time are shown
separately. Snapshot freshness is unknown if generation time is absent or more than
five minutes ahead of the device clock, and outdated after ten minutes. This is an
application display policy, not an agency warning threshold. A failed refresh keeps
the previous in-memory snapshot with explicit unavailable/current-coverage-unknown
labels. No fallback observation records are generated.

Map points show reported epicenters at the geographic surface, not earthquake
hypocenter depth or operational assets. Point color is a source-layer style, not a
hazard severity scale. A report or empty area-filter result does not establish
damage, safe conditions, an emergency declaration or a tsunami warning. USGS global
coverage is incomplete and is not a substitute for PHIVOLCS bulletins.

[USGS-produced information policy](https://www.usgs.gov/faqs/are-usgs-reportspublications-copyrighted)
is recorded in the provider registry and source credit is retained. No third-party
media or protected API credentials are included.

## Official sources and outstanding integrations

The dashboard links directly to [PAGASA](https://www.pagasa.dost.gov.ph/) and
[PHIVOLCS](https://www.phivolcs.dost.gov.ph/). These links do not imply an ingested
or verified official advisory feed, government affiliation or dispatch authority.

Phase 3's dashboard workspace is functional with one optional observation adapter.
Weather/cyclone observations, warning ingestion, ADS-B, AIS, verified readiness
inputs and additional disaster monitoring are not connected. Those remain for the
corresponding later roadmap integrations. The dashboard presents no synthetic
operational statistics or fabricated emergencies in their place.

The earlier Phase 0 licensing/model QA and Phase 2 authoritative Philippine
geography requirements remain open as documented in the foundation audit.

## Verification

- `npm run build` — strict TypeScript and production build.
- `npm run lint` — clean.
- `npm test` — eight tests, including unknown values, invalid feeds, safe links,
  source freshness, geometry provenance and antimeridian/pole cases.
- `npm run test:dashboard` — report filtering/details, retained snapshots on 503,
  outdated source timestamps, antimeridian custom bounds, disconnect cancellation,
  actual map selection, keyboard tabs and mobile layout.
- `npm run test:browser` — reference caching, clocks, mobile layout and source labels.
- `npm run test:startup` — delayed-renderer independence, lazy layers and idle rendering.

Browser scripts expect the preview server on port 5175, configurable as described
in README. Dashboard regression records are explicitly labelled TEST ONLY and
injected solely by the test's network interception; they are not part of runtime
code, production bundles or an application fallback. The actual public USGS feed
was also checked through the browser with source timestamps and no page errors.


## Map-first extension

The [map hazard monitoring update](map-hazard-monitoring.md) supersedes the original opt-in/Overview-only polling behavior described above. Earthquakes and GDACS source locations now update on the map by default, with on-map popups and per-layer scope/visibility controls. The authoritative-warning and measured flood-depth gaps remain open.
