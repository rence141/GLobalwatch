/** Reference sources are not operational feeds or official Philippine datasets. */
export interface DataProvider {
  name: string
  organization: string
  kind: 'reference' | 'basemap' | 'elevation' | 'observation' | 'estimate'
  url: string
  attribution: string
  sourceUrl: string
  license: string
  observationTime: null
  limitation: string
}

const naturalEarth = {
  organization: 'Natural Earth',
  kind: 'reference' as const,
  attribution: 'Made with Natural Earth',
  sourceUrl: 'https://www.naturalearthdata.com/',
  license: 'Public domain',
  observationTime: null,
  limitation:
    'Generalized reference only; not validated against official Philippine geography. Source observation date not supplied.',
}

export const providers = {
  globalInfrared: {
    name: 'Geostationary Ring infrared mosaic',
    organization: 'EUMETSAT and contributing satellite agencies',
    kind: 'observation',
    url: 'https://view.eumetsat.int/geoserver/wms',
    attribution: 'EUMETSAT EUMETView / geostationary satellite contributors',
    sourceUrl: 'https://view.eumetsat.int/productviewer/productDetails/mumi:worldcloudmap_ir108',
    license: 'EUMETSAT product terms apply; attribution retained',
    observationTime: null,
    limitation: 'Three-hourly combined satellite infrared imagery, not live video. Polar coverage and source availability remain limited.',
  },
  globalAirmass: {
    name: 'Geostationary Ring air mass mosaic',
    organization: 'EUMETSAT and contributing satellite agencies',
    kind: 'observation',
    url: 'https://view.eumetsat.int/geoserver/wms',
    attribution: 'EUMETSAT EUMETView / geostationary satellite contributors',
    sourceUrl: 'https://view.eumetsat.int/productviewer/productDetails/mumi:wideareacoverage_rgb_airmass',
    license: 'EUMETSAT product terms apply; attribution retained',
    observationTime: null,
    limitation: 'Three-hourly combined satellite RGB imagery, not measured wind or continuous live coverage. Polar coverage is limited.',
  },
  gdacsFL: {
    name: 'GDACS flood report locations',
    organization: 'GDACS',
    kind: 'estimate',
    url: 'api/hazards/gdacs/FL',
    attribution: 'Global Disaster Awareness and Coordination System (GDACS)',
    sourceUrl: 'https://www.gdacs.org/',
    license: 'GDACS attribution required; March 2025 terms apply',
    observationTime: null,
    limitation:
      'Model/report centroids, not measured flood extent or water depth. Incomplete coverage; not an official Philippine warning. Source modification and reporting-period dates are preserved.',
  },
  gdacsTC: {
    name: 'GDACS cyclone report locations',
    organization: 'GDACS',
    kind: 'estimate',
    url: 'api/hazards/gdacs/TC',
    attribution: 'Global Disaster Awareness and Coordination System (GDACS)',
    sourceUrl: 'https://www.gdacs.org/',
    license: 'GDACS attribution required; March 2025 terms apply',
    observationTime: null,
    limitation:
      'Source model/report locations, not a forecast track or local warning. Incomplete coverage; source dates may lag.',
  },
  gdacsVO: {
    name: 'GDACS volcanic report locations',
    organization: 'GDACS',
    kind: 'estimate',
    url: 'api/hazards/gdacs/VO',
    attribution: 'Global Disaster Awareness and Coordination System (GDACS)',
    sourceUrl: 'https://www.gdacs.org/',
    license: 'GDACS attribution required; March 2025 terms apply',
    observationTime: null,
    limitation:
      'Source model/report locations, not PHIVOLCS alert levels or confirmed current eruption extent. No records does not mean no volcanic activity.',
  },

  earthquakes: {
    name: 'USGS/NEIC FDSN earthquake catalog',
    organization: 'U.S. Geological Survey / NEIC',
    kind: 'observation',
    url: 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson',
    attribution: 'U.S. Geological Survey (USGS) / NEIC',
    sourceUrl: 'https://earthquake.usgs.gov/fdsnws/event/1/',
    license:
      'USGS-produced data: U.S. public domain; source attribution retained',
    observationTime: null,
    limitation:
      'NEIC FDSN event catalog, M2.5+ for the selected period (successor to the retired IRIS event service). Reviewed and automatic solutions; coverage is incomplete. Not a Philippine emergency warning or PHIVOLCS bulletin.',
  },
  eonet: {
    name: 'NASA EONET active events',
    organization: 'NASA Earth Observatory',
    kind: 'observation',
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open',
    attribution: 'NASA Earth Observatory Natural Event Tracker (EONET)',
    sourceUrl: 'https://eonet.gsfc.nasa.gov/docs/v3',
    license: 'NASA open data; source attribution retained',
    observationTime: null,
    limitation:
      'Curated natural event reports (wildfires, severe storms, volcanoes, floods, landslides). Not an official warning feed or real-time sensor network.',
  },
  flights: {
    name: 'Live aircraft positions (ADS-B)',
    organization: 'adsb.lol',
    kind: 'observation',
    url: 'https://api.adsb.lol/v2/',
    attribution: 'adsb.lol — community ADS-B receiver network',
    sourceUrl: 'https://adsb.lol/',
    license: 'Community-collected data; attribution retained',
    observationTime: null,
    limitation:
      'Best-effort receiver coverage. Positions may be delayed, incomplete or missing in areas without receivers. Not an official aviation authority feed.',
  },
  gfm: {
    name: 'Copernicus GFM observed flood extent',
    organization: 'Copernicus EMS / EODC',
    kind: 'estimate',
    url: 'https://stac.eodc.eu/api/v1/',
    attribution: 'Copernicus Emergency Management Service — Global Flood Monitoring',
    sourceUrl: 'https://global-flood.emergency.copernicus.eu/',
    license:
      'Copernicus data policy; attribution retained',
    observationTime: null,
    limitation:
      'Satellite-derived (Sentinel-1 SAR) modelled flood extent for mapped scenes only. Not surveyed inundation, water depth, or an official warning. Coverage is event-driven and incomplete.',
  },
  ais: {
    name: 'Live vessel positions (AIS)',
    organization: 'AISStream',
    kind: 'observation',
    url: 'wss://stream.aisstream.io/v0/stream',
    attribution: 'AISStream — AIS vessel positions',
    sourceUrl: 'https://aisstream.io/',
    license: 'AIS data via AISStream; attribution retained',
    observationTime: null,
    limitation:
      'Shore-receiver reported positions within subscribed areas. Coverage depends on receiving stations; not a flag-state or coast-guard feed.',
  },
  himawari: {
    name: 'Himawari-9 Clean Infrared',
    organization: 'JMA / NASA GIBS',
    kind: 'basemap',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/{time}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
    attribution: 'JMA Himawari-9 via NASA GIBS',
    sourceUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
    license: 'NASA GIBS / JMA open imagery; attribution retained',
    observationTime: null,
    limitation:
      'Periodic 10-minute infrared cloud-top imagery, not continuous live video. Covers Asia-Pacific / Philippine region.',
  },
  goesEast: {
    name: 'GOES-East Clean Infrared',
    organization: 'NOAA / NASA GIBS',
    kind: 'basemap',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_Band13_Clean_Infrared/default/{time}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
    attribution: 'NOAA GOES-East via NASA GIBS',
    sourceUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
    license: 'NASA GIBS / NOAA open imagery; attribution retained',
    observationTime: null,
    limitation:
      '10-minute infrared cloud-top imagery over the Americas and Atlantic. Regional coverage only.',
  },
  goesWest: {
    name: 'GOES-West Clean Infrared',
    organization: 'NOAA / NASA GIBS',
    kind: 'basemap',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-West_ABI_Band13_Clean_Infrared/default/{time}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
    attribution: 'NOAA GOES-West via NASA GIBS',
    sourceUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
    license: 'NASA GIBS / NOAA open imagery; attribution retained',
    observationTime: null,
    limitation:
      '10-minute infrared cloud-top imagery over the Pacific and western Americas. Regional coverage only.',
  },
  goesEastAir: {
    name: 'GOES-East Air Mass RGB',
    organization: 'NOAA / NASA GIBS',
    kind: 'observation',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_Air_Mass/default/{time}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
    attribution: 'NOAA GOES-East via NASA GIBS',
    sourceUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
    license: 'NASA GIBS / NOAA open imagery; attribution retained',
    observationTime: null,
    limitation:
      'RGB composite highlighting dust, smoke and dry-air masses over the Americas. Regional coverage only.',
  },
  goesWestAir: {
    name: 'GOES-West Air Mass RGB',
    organization: 'NOAA / NASA GIBS',
    kind: 'observation',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-West_ABI_Air_Mass/default/{time}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
    attribution: 'NOAA GOES-West via NASA GIBS',
    sourceUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
    license: 'NASA GIBS / NOAA open imagery; attribution retained',
    observationTime: null,
    limitation:
      'RGB composite highlighting dust, smoke and dry-air masses over the Pacific. Regional coverage only.',
  },
  airmass: {
    name: 'Himawari-9 Air Mass RGB',
    organization: 'JMA / NASA GIBS',
    kind: 'observation',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Air_Mass/default/{time}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
    attribution: 'JMA Himawari-9 via NASA GIBS',
    sourceUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
    license: 'NASA GIBS / JMA open imagery; attribution retained',
    observationTime: null,
    limitation:
      'RGB composite highlighting dust, smoke and dry-air masses. Not a wind or air-flow measurement.',
  },
  imerg: {
    name: 'NASA GPM IMERG precipitation',
    organization: 'NASA GIBS / GPM',
    kind: 'observation',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/{time}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
    attribution: 'NASA GPM IMERG via NASA GIBS',
    sourceUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
    license: 'NASA open imagery; attribution retained',
    observationTime: null,
    limitation:
      'Satellite-estimated global precipitation rate; not ground rain-gauge measurements or PAGASA rainfall warnings.',
  },
  thermal: {
    name: 'Thermal brightness temperature · VIIRS',
    organization: 'NOAA / NASA GIBS',
    kind: 'observation',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_Brightness_Temp_BandI5_Day/default/{time}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png',
    attribution: 'NOAA-20 VIIRS via NASA GIBS',
    sourceUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
    license: 'NASA open imagery; attribution retained',
    observationTime: null,
    limitation:
      'Daily daytime 11.45 µm brightness-temperature composite. Cloud tops and hot surfaces appear warm; not a land-surface temperature product or fire detection.',
  },
  viirsN20: {
    name: 'VIIRS True Color clouds · NOAA-20',
    organization: 'NOAA / NASA GIBS',
    kind: 'observation',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/{time}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg',
    attribution: 'NOAA-20 VIIRS via NASA GIBS',
    sourceUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
    license: 'NASA open imagery; attribution retained',
    observationTime: null,
    limitation:
      'Daily daytime true-color composite with global coverage. Cloud-free surface is also visible; not live video.',
  },
  viirs: {
    name: 'VIIRS True Color satellite',
    organization: 'NASA GIBS / NOAA',
    kind: 'basemap',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_CorrectedReflectance_TrueColor/default/default/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg',
    attribution: 'NASA GIBS / Suomi NPP VIIRS',
    sourceUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
    license: 'NASA open imagery; attribution retained',
    observationTime: null,
    limitation:
      'Daily composite satellite reflectance imagery; not live video or cloud-free surface monitoring.',
  },
  earth: {
    name: 'Bundled Earth basemap',
    organization: 'Natural Earth',
    kind: 'basemap',
    url: 'cesium/Assets/Textures/NaturalEarthII/{z}/{x}/{reverseY}.jpg',
    attribution: 'Natural Earth II (bundled reference basemap)',
    sourceUrl: 'https://www.naturalearthdata.com/',
    license: 'Public domain; bundled with Cesium',
    observationTime: null,
    limitation:
      'Low-resolution reference background while online tiles load. Not current observations; acquisition date not supplied.',
  },
  street: {
    name: 'Street basemap',
    organization: 'OpenStreetMap',
    kind: 'basemap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '\u00a9 OpenStreetMap contributors',
    sourceUrl: 'https://www.openstreetmap.org/copyright',
    license: 'ODbL data; OSM tile usage policy applies',
    observationTime: null,
    limitation:
      'Reference basemap. Labels are third-party and have not been validated against Philippine naming standards.',
  },
  satellite: {
    name: 'Satellite basemap',
    organization: 'Esri',
    kind: 'basemap',
    url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer',
    attribution: 'Esri and imagery contributors (see map credits)',
    sourceUrl:
      'https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9',
    license: 'Provider terms apply; production access review pending',
    observationTime: null,
    limitation:
      'Composite basemap, not live satellite observations. Acquisition times vary and are not provided here.',
  },
  terrain: {
    name: 'Terrain / elevation',
    organization: 'Esri',
    kind: 'elevation',
    url: 'https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer',
    attribution: 'Esri WorldElevation3D',
    sourceUrl:
      'https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer',
    license: 'Provider terms apply; production access review pending',
    observationTime: null,
    limitation:
      'Approximate rendered surface heights; not a surveyed elevation service. Source observation date not supplied.',
  },
  eez: {
    name: 'International EEZ reference',
    organization: 'Marine Regions / VLIZ',
    kind: 'reference',
    url: 'https://geo.vliz.be/geoserver/MarineRegions/wms',
    attribution: 'Marine Regions / VLIZ',
    sourceUrl: 'https://www.marineregions.org/eez.php',
    license:
      'Source attribution retained; release-specific redistribution review pending',
    observationTime: null,
    limitation:
      'International reference only. Does not establish official Philippine territorial waters, EEZ or disputed claims. Source edition date not supplied by this integration.',
  },
  countries: {
    ...naturalEarth,
    name: 'Countries',
    url: 'data/render/countries.geojson',
  },
  airports: {
    ...naturalEarth,
    name: 'Airports',
    url: 'data/render/airports.geojson',
  },
  ports: {
    ...naturalEarth,
    name: 'Seaports',
    url: 'data/render/ports.geojson',
  },
  cities: {
    ...naturalEarth,
    name: 'Major cities',
    url: 'data/render/cities.geojson',
  },
} satisfies Record<string, DataProvider>

export type ProviderId = keyof typeof providers
export type GeographyId = Extract<
  ProviderId,
  'countries' | 'airports' | 'ports' | 'cities'
>
