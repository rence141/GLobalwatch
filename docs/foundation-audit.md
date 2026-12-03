# Foundation audit — revised roadmap migration

The roadmap now defines an independent monitoring/preparedness platform. The old
geopolitical game roadmap and its previous phase completion claims are superseded.
This document records implementation evidence, not a claim that every new phase is complete.

## Architecture decisions

| Component | Action | Reason |
| --- | --- | --- |
| Simulation clock, worker, engine and Zustand simulation state | Removed | No synthetic operational time or fictional entity counts |
| Run/hold/speed and game-save controls | Removed | Incompatible with the monitoring product |
| Original legacy save database | Preserved, no active reader | Avoid deleting existing local user data |
| Cesium viewer, 2D/3D controls, search, coordinates and overlays | Retained | Reusable geographic foundation |
| Local map/display preferences | Retained and validated | Invalid/blocked storage must not crash the app |
| Provider endpoints and source descriptions | Centralized | Replaceable sources with visible provenance and unknown timestamps |
| IndexedDB | Replaced game-save API with reference cache | Cache references with retrieval dates and explicit stale fallback |
| Error handling and responsive layout | Added | Visible failure states and usable mobile map/panel |
| Original aircraft/vessel/source downloads | Read only | Preserve source assets and license evidence |

There are no simulation dependencies in the runtime. Cesium's internal clock is
part of its renderer, not an application simulation. The app's time display uses
the actual device clock; it is not a source observation timestamp.

## Asset preparation

The inventory indexes 458 original AC3D files and 14 original GLBs. It also indexes
the derived pilot barge GLB. Run `npm run assets:inventory` to regenerate fingerprints.
The registry holds source path, SHA-256, size, format, license evidence and runtime URL.
All runtime URLs are null: the collection has not been exposed as fictional traffic.

The amvlab aircraft repository explicitly supplies CC BY 4.0 for its models and
images. The registry records author, repository, license and unchanged-original
status. Future distribution must include the attribution/license link and identify
modifications. Repository license text is preserved at `assets/aircraft/amvlab/LICENSE`.

Other models retain a distribution hold pending per-asset author/license review.
A nearby GPL license is recorded as evidence, not an automatic release approval.
No unknown-rights asset is silently treated as public domain.

Pilot conversion:

- Source: `assets/vessels/Civilian/barge.ac`; its hash matches the FlightGear source mirror.
- Output: `assets/derived/barge.glb`, separate from the source downloads.
- Tools: Assimp WASM importer; pure JavaScript glTF Transform core.
- Optimization: duplicate material/accessor sharing and unused material/accessor pruning.
- The source references no textures; none were silently discarded.
- Standard material volume extension retained. Optional Assimp polygon metadata is
  omitted after triangulation. Geometry and source/output hashes are validated.
- Output is 87,552 bytes versus 147,740 bytes for the prepared GLB with normals and 101,345 bytes for AC3D. The initial 67,952-byte import omitted normals; it is not a valid like-for-like rendering baseline.
- The converted file renders successfully in a Cesium preview with no page errors. Flat normals make the pilot usable, but original crease smoothing is not reproduced; detailed material/smoothing QA and distribution review remain pending.

The optional full glTF Transform functions package could not load its native Sharp
image module under this computer's application-control policy. It was removed.
The checked-in conversion uses pure JavaScript core operations and the WASM importer;
no native image tool or policy exception is required.

## Provider and geographic review

| Source | Current use | Review status |
| --- | --- | --- |
| Natural Earth | Bundled generalized reference features | Public-domain source terms recorded; not official Philippine geography |
| NASA Blue Marble | Bundled permanent basemap (land/ocean/ice 2002 composite) | NASA open data; fixed cloud-free composite, not current observation |
| OpenStreetMap | Reference street tiles | Copyright/credits retained; production tile policy review required |
| EOX / Copernicus Sentinel-2 | Satellite basemap (2024 cloudless mosaic) | Attribution retained; EOX terms and production review pending |
| Esri | Rendered elevation | Credits retained; production access/terms review pending |
| Marine Regions / VLIZ | Online international EEZ reference | Credits retained; source edition/redistribution review pending |
| NAMRIA and other official Philippine sources | Not integrated | Acquisition, redistribution rights and geographic validation pending |

Geographic providers are classified as reference/basemap/elevation. The later Phase 3 USGS adapter is separately classified as observations; see [Phase 3 dashboard](phase-3-dashboard.md). Acquisition
or observation dates absent from the source integration are displayed as not
provided. Retrieval time identifies a local fetch or receipt, never an observation.
Satellite basemap imagery is not a near-real-time satellite observation feed.
Provider failures and cached/stale data are visible in Data sources.

## Remaining roadmap work

Phase 0 still needs completion of per-asset redistribution/attribution review and
detailed material/smoothing QA before derived models can be published. The pilot render smoke check has passed. Further conversions should be
selected against actual visualization requirements rather than converting every asset.

Phase 1 still needs processing workers when intensive processing is introduced,
full provider recovery tests and a deployment-level security/reliability review.
No credentials should be added to frontend configuration.

Phase 2 still needs authoritative Philippine geographic validation, official
naming/label handling, West Philippine Sea extent, separately classified territorial
waters/EEZ/disputed claims, local boundaries, measurement tools and critical
public infrastructure. Current third-party layers are explicitly reference-only.
No authoritative extent or name correction is guessed from the generalized layers.

Further dashboards and feeds must come from the revised roadmap, using source-verified
observations and explicit unknown states. No fabricated incidents or readiness scores
are accepted as placeholders.


## Subsequent dashboard milestone

The [Phase 3 workspace](phase-3-dashboard.md) now provides overview/layer/source tabs, geographic area selection, source health and an optional USGS report adapter. Missing weather, warning, traffic and readiness integrations remain explicitly unknown. This addition does not close the asset release or official Philippine geographic validation requirements above.
