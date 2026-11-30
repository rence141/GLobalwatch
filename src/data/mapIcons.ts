import type { CalamityType } from './calamity'
import type { HazardType } from './hazards'

/**
 * Map marker icons from the Map Icons Collection
 * (https://mapicons.mapsmarker.com), licensed CC BY-SA 3.0.
 * SVGs are vendored in public/icons — hotlinking is not permitted.
 * Landslide uses the closest available icon (avalanche); no dedicated
 * landslide marker exists in the collection.
 */

const base = `${import.meta.env.BASE_URL}icons/`

export const CALAMITY_ICONS: Record<CalamityType, string> = {
  earthquake: `${base}earthquake.svg`,
  cyclone: `${base}cyclone.svg`,
  flood: `${base}flood.svg`,
  volcano: `${base}volcano.svg`,
  landslide: `${base}landslide.svg`,
  tsunami: `${base}tsunami.svg`,
  storm_surge: `${base}storm-surge.svg`,
  severe_storm: `${base}severe-storm.svg`,
  wildfire: `${base}wildfire.svg`,
}

export const HAZARD_ICONS: Record<HazardType, string> = {
  FL: `${base}flood.svg`,
  TC: `${base}cyclone.svg`,
  VO: `${base}volcano.svg`,
}

export const MAP_ICONS_ATTRIBUTION =
  'Marker icons: Map Icons Collection (CC BY-SA 3.0) — mapicons.mapsmarker.com'
