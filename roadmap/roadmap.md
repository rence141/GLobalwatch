# GLOBAL WATCH — ROADMAP.md

## Phase 0 — Project Restructuring and Asset Preparation

- Audit the existing project architecture.
- Remove game-specific mechanics and simulation dependencies.
- Retain reusable geospatial components.
- Retain existing aircraft and vessel models.
- Convert selected AC3D models into optimized GLB assets.
- Establish a centralized asset registry.
- Establish a data provider registry.
- Verify asset and data redistribution licenses.
- Document project requirements and development guardrails.

**Deliverable:** Clean, reusable project foundation.

## Phase 1 — Core Application Foundation

- React, Vite and TypeScript.
- CesiumJS geospatial engine.
- Zustand state management.
- Web Workers for intensive data processing.
- IndexedDB for local caching.
- Modular application architecture.
- Centralized configuration.
- Global error handling.
- Application settings.
- Data connection status monitoring.
- Desktop and mobile responsiveness.

**Deliverable:** Stable application infrastructure.

## Phase 2 — Global Geospatial System

- Interactive 3D Earth.
- 2D map mode.
- Satellite basemap.
- Digital street map.
- Terrain and elevation.
- Geographic search.
- Coordinate inspection.
- Distance and area measurement.
- Geographic layer management.
- Country, province, municipality and barangay boundaries where available.
- Airports, seaports and critical public infrastructure.

### Philippine Geographic Standards

- Follow official Philippine geographic naming.
- Display the West Philippine Sea within its officially designated extent.
- Use authoritative Philippine maritime boundaries.
- Distinguish territorial waters, EEZs and disputed claims.
- Prioritize NAMRIA geographic references.
- Override conflicting third-party geographic labels.

**Deliverable:** Accurate and interactive geographic environment.

## Phase 3 — National Monitoring Dashboard

Develop a professional map-first situational awareness interface.

### Main interface

- Interactive Earth as the primary workspace.
- National and regional overview.
- Layer management panel.
- Active weather systems.
- Disaster monitoring panel.
- Aviation monitoring.
- Maritime monitoring.
- Readiness overview.
- Official advisory feed.
- Data source health indicators.
- UTC and Philippine Standard Time.
- Geographic area selection.

Do not display fabricated statistics or artificial operational events.

**Deliverable:** Functional national monitoring dashboard.

## Phase 4 — Satellite Observation System

Integrate available satellite observation services.

### Candidate providers

- NASA GIBS
- NASA Worldview
- NOAA
- Himawari satellite imagery
- Copernicus Sentinel
- NASA FIRMS

### Features

- Near-real-time satellite imagery.
- Visible imagery.
- Infrared imagery.
- Water vapor imagery.
- Cloud coverage.
- Thermal anomalies.
- Satellite observation timestamps.
- Historical imagery selection.
- Satellite imagery animation.
- Before-and-after comparison.
- Imagery resolution indicators.
- Satellite observation coverage.

Never represent periodically updated satellite imagery as continuous live satellite video.

**Deliverable:** Operational satellite observation and visualization system.

## Phase 5 — Weather Intelligence

### Candidate providers

- PAGASA
- Open-Meteo
- NOAA
- ECMWF datasets
- Japan Meteorological Agency

### Features

- Current weather conditions.
- Temperature.
- Atmospheric pressure.
- Humidity.
- Wind speed and direction.
- Rainfall intensity.
- Accumulated rainfall.
- Cloud coverage.
- Weather radar where available.
- Weather forecasts.
- Tropical cyclone tracking.
- Forecast uncertainty cones.
- Official storm warnings.
- Historical weather playback.

Distinguish observations, forecasts and official warnings.

**Deliverable:** Integrated weather monitoring and forecasting platform.

## Phase 6 — Natural Disaster Monitoring

### Earthquakes

- Earthquake location.
- Magnitude.
- Depth.
- Observation time.
- Historical seismic activity.
- Official earthquake bulletins.

### Volcanic activity

- Active volcano locations.
- Official alert levels.
- Volcanic advisories.
- Permanent danger zones.
- Reported volcanic activity.

### Flooding

- Rainfall accumulation.
- Flood advisories.
- River monitoring where available.
- Flood susceptibility overlays.
- Satellite-derived flood extent where available.

### Additional hazards

- Tsunami advisories.
- Landslide warnings.
- Wildfire detection.
- Storm surges.
- Extreme heat.
- Drought conditions.

Prioritize PAGASA, PHIVOLCS, USGS and other authoritative agencies.

**Deliverable:** Unified multi-hazard monitoring system.

## Phase 7 — Hazard Mapping and Exposure Analysis

### Hazard layers

- Flood susceptibility.
- Landslide susceptibility.
- Storm surge exposure.
- Tsunami inundation.
- Active faults.
- Volcanic hazard zones.
- Coastal hazards.
- Elevation and slope.

### Exposure analysis

- Population exposure.
- Residential communities.
- Schools.
- Hospitals.
- Roads and bridges.
- Evacuation centers.
- Critical public infrastructure.

### Analysis tools

- Select an area of interest.
- Overlay multiple hazards.
- Identify potentially exposed infrastructure.
- Calculate affected geographic areas.
- Generate preliminary exposure reports.

Use authoritative datasets from GeoRiskPH, NAMRIA, MGB, PHIVOLCS and other approved sources.

Hazard susceptibility must not be presented as confirmation of an ongoing disaster.

**Deliverable:** Geographic hazard and exposure assessment system.

### Phase 7.1 — Multi-Resolution Flood Intelligence

Implement a hierarchical flood monitoring system that dynamically loads geographic information according to the camera zoom level.

Support national, regional, provincial, municipal, barangay and street-level monitoring.

Requirements:

- Automatically load increasingly detailed hazard datasets when zooming in.
- Integrate official Philippine administrative boundaries.
- Support high-resolution flood susceptibility maps.
- Integrate satellite-derived flood extent.
- Integrate rainfall observations and forecasts.
- Support real-time river and flood sensors where available.
- Display verified community and LGU flood reports.
- Identify potentially affected roads, buildings and public infrastructure.
- Display evacuation centers and their verified operational status.
- Support flood-depth visualization when reliable data is available.
- Display source, resolution, timestamp and confidence for every observation.
- Use tiled geospatial datasets for efficient rendering.
- Clearly distinguish predicted flooding, historical flooding, flood susceptibility and confirmed ongoing flooding.
- Never generate artificial flood observations to compensate for missing data.

Use Ligao City, Albay, as a potential initial pilot area before expanding nationwide.

## Phase 8 — Disaster Readiness and Preparedness

Develop preparedness tools for communities, municipalities and provinces.

### Preparedness assessment

- Evacuation center availability.
- Emergency contact directories.
- Emergency supply inventories.
- Rescue equipment inventories.
- Medical facility availability.
- Emergency communication readiness.
- Transportation resources.
- Preparedness checklists.
- Community response plans.

### Readiness indicators

- Personnel readiness.
- Equipment readiness.
- Evacuation readiness.
- Medical readiness.
- Communication readiness.
- Logistics readiness.

Readiness scores must use documented criteria and verified inputs. Missing information must be marked as unknown rather than automatically considered safe.

**Deliverable:** Structured disaster preparedness and readiness management system.

## Phase 9 — Civilian Aviation Monitoring

### Candidate providers

- ADSB.lol
- OpenSky Network
- Other authorized ADS-B providers

### Features

- Near-real-time civilian aircraft positions.
- Aircraft registration.
- Callsign.
- Aircraft type.
- Altitude.
- Ground speed.
- Heading.
- Historical flight tracks where permitted.
- Airport locations.
- Aircraft model matching.
- Data freshness indicators.

Reuse the existing aircraft assets for realistic visualization.

Do not fabricate aircraft positions or claim complete airspace coverage.

**Deliverable:** Civilian aviation situational awareness layer.

## Phase 10 — Civilian Maritime Monitoring

### Candidate providers

- AISStream
- Authorized AIS data services
- Official maritime datasets

### Features

- Available vessel positions.
- Vessel names.
- Vessel classifications.
- Vessel heading and speed.
- Last reported position.
- Commercial shipping activity.
- Fishing vessel observations where available.
- Port locations.
- Vessel model matching.
- Maritime weather overlays.
- Data coverage indicators.

Reuse existing maritime models for visualization.

Do not treat missing AIS signals as evidence of suspicious activity.

**Deliverable:** Civilian maritime situational awareness layer.

## Phase 11 — Early Warning and Advisory System

- Official government advisories.
- Weather warnings.
- Tropical cyclone warnings.
- Earthquake notifications.
- Tsunami advisories.
- Volcanic alerts.
- Flood warnings.
- Location-based notifications.
- Configurable areas of interest.
- Advisory severity classifications.
- Advisory expiration and cancellation.
- Duplicate alert prevention.
- Source verification.
- Browser notifications.
- Optional email notifications.

Clearly distinguish official warnings from application-generated informational notifications.

**Deliverable:** Centralized early warning and advisory distribution system.

## Phase 12 — Emergency Incident Management

- Incident creation and reporting.
- Incident geographic location.
- Incident classification.
- Verification status.
- Incident severity.
- Incident timeline.
- Affected areas.
- Resource requirements.
- Assigned response teams.
- Incident documentation.
- Photographic evidence.
- Incident resolution.
- Audit history.

Support the following incident lifecycle:

Reported → Under Verification → Confirmed → Response Ongoing → Resolved → Archived.

Unverified reports must never be automatically published as confirmed emergencies.

**Deliverable:** Structured emergency incident management workspace.

## Phase 13 — Emergency Response and Resource Coordination

- Authorized response organization profiles.
- Volunteer management.
- Rescue team availability.
- Emergency vehicle inventories.
- Equipment and supply tracking.
- Evacuation center management.
- Relief goods inventory.
- Resource requests.
- Resource allocation.
- Response activity documentation.
- Interagency coordination.
- Emergency contact management.

Protect sensitive personal information and restrict operational records to authorized users.

GLOBAL WATCH must not claim official dispatch authority without authorization from the responsible organization.

**Deliverable:** Emergency coordination and resource management system.

## Phase 14 — Historical Analysis and Reporting

- Historical satellite imagery.
- Weather event playback.
- Disaster event timelines.
- Historical hazard observations.
- Before-and-after satellite comparisons.
- Incident statistics.
- Preparedness assessment history.
- Resource utilization reports.
- Geographic exposure reports.
- PDF report generation.
- CSV and GeoJSON exports.
- Data source attribution.

**Deliverable:** Research, documentation and post-disaster analysis tools.

## Phase 15 — Backend and Data Infrastructure

### Technology

- Node.js
- Express
- Supabase
- PostgreSQL
- PostGIS
- WebSocket
- Railway

### Infrastructure

- Centralized data ingestion.
- Scheduled provider updates.
- API request caching.
- Rate-limit management.
- Provider adapters.
- Data normalization.
- Historical data storage.
- User authentication.
- Role-based access control.
- Database security.
- Audit logging.
- Automated backups.
- API health monitoring.
- Provider failure recovery.

Introduce the minimum required backend services earlier whenever an external API requires protected credentials, server-side requests or centralized caching.

**Deliverable:** Secure and reliable production data infrastructure.

## Phase 16 — Performance, Security and Reliability

- Viewport-based entity loading.
- Geographic tile optimization.
- Model level-of-detail management.
- Memory optimization.
- API performance testing.
- Concurrent user testing.
- Security vulnerability testing.
- Data integrity validation.
- Accessibility testing.
- Mobile responsiveness.
- Low-bandwidth mode.
- Cached data access.
- Graceful provider outage handling.
- Backup restoration testing.
- Disaster recovery procedures.

**Deliverable:** Reliable and optimized monitoring platform.

## Phase 17 — Philippine Pilot Deployment

- Conduct controlled prototype testing.
- Validate Philippine geographic datasets.
- Verify official advisory sources.
- Test historical disaster scenarios.
- Evaluate readiness assessment accuracy.
- Collect feedback from potential users.
- Consult disaster preparedness professionals.
- Document system limitations.
- Establish privacy policies and terms of use.
- Prepare user documentation.
- Resolve critical issues before public deployment.

**Deliverable:** Validated Philippine-focused pilot platform.

## Phase 18 — Global Expansion

- Additional country datasets.
- International weather providers.
- International disaster monitoring.
- Regional hazard datasets.
- Multilingual support.
- Country-specific emergency contacts.
- Additional aircraft and vessel assets.
- International geographic standards.
- Regional preparedness frameworks.
- Additional authorized data integrations.

**Deliverable:** Expandable global situational awareness platform.

---

## Mandatory Development Guardrails

1. Never fabricate real-world observations.
2. Never display fictional events as actual emergencies.
3. Never misrepresent historical imagery as live imagery.
4. Never treat missing data as proof of safety.
5. Every operational data layer must identify its source and observation timestamp.
6. Clearly distinguish observed, forecast, estimated, historical and unverified information.
7. Preserve all required source attribution.
8. Follow official Philippine geographic naming standards.
9. Protect sensitive personal and operational information.
10. Do not expose API credentials in the frontend.
11. Do not introduce paid services without approval.
12. Keep data providers interchangeable.
13. Preserve original downloaded assets.
14. Test each module before declaring it complete.
15. Never claim government affiliation without authorization.
16. Do not replace official emergency warnings or professional disaster assessments.
17. Keep the platform modular and expandable.
18. Prioritize reliability and data accuracy over decorative features.

GLOBAL WATCH is an independent situational awareness and preparedness platform designed to support informed decision-making, research and community disaster readiness.