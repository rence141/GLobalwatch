/**
 * AISStream message parsing. The WebSocket is relayed through the local
 * server, which injects the API key; the browser only sees vessel messages.
 */

export interface Vessel {
  mmsi: string
  name: string | null
  callsign: string | null
  shipType: number | null
  latitude: number
  longitude: number
  sogKt: number | null
  cogDeg: number | null
  headingDeg: number | null
  navStatus: number | null
  rateOfTurn: number | null
  lastReportMs: number
}

export const NAV_STATUS_LABELS: Record<number, string> = {
  0: 'Under way using engine',
  1: 'At anchor',
  2: 'Not under command',
  3: 'Restricted manoeuvrability',
  4: 'Constrained by her draught',
  5: 'Moored',
  6: 'Aground',
  7: 'Engaged in fishing',
  8: 'Under way sailing',
  9: 'Reserved for future use',
  15: 'Not defined (default)',
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null
const mmsiKey = (value: unknown): string | null =>
  typeof value === 'number' && Number.isInteger(value)
    ? String(value)
    : typeof value === 'string' && /^\d{7,9}$/.test(value)
      ? value
      : null

function vesselFor(
  vessels: Map<string, Vessel>,
  mmsi: string,
  now: number,
): Vessel {
  let vessel = vessels.get(mmsi)
  if (!vessel) {
    vessel = {
      mmsi,
      name: null,
      callsign: null,
      shipType: null,
      latitude: 0,
      longitude: 0,
      sogKt: null,
      cogDeg: null,
      headingDeg: null,
      navStatus: null,
      rateOfTurn: null,
      lastReportMs: now,
    }
    vessels.set(mmsi, vessel)
  }
  return vessel
}

/**
 * Applies one AISStream envelope to the vessel map. Returns true when the
 * message carried usable data. Unknown shapes are ignored.
 */
export function applyAisMessage(
  raw: unknown,
  vessels: Map<string, Vessel>,
  now: number,
): boolean {
  const envelope = record(raw)
  const message = record(envelope.Message)
  const meta = record(envelope.MetaData)
  const type = envelope.MessageType

  const applyStatic = (staticData: Record<string, unknown>, mmsi: string) => {
    const vessel = vesselFor(vessels, mmsi, now)
    vessel.name = text(staticData.Name) ?? vessel.name
    vessel.callsign = text(staticData.CallSign) ?? vessel.callsign
    vessel.shipType = finite(staticData.Type) ? staticData.Type : vessel.shipType
  }

  if (type === 'ShipStaticData') {
    const data = record(message.ShipStaticData)
    const mmsi = mmsiKey(meta.MMSI) ?? mmsiKey(data.UserID)
    if (!mmsi) return false
    applyStatic(data, mmsi)
    return true
  }

  const position =
    type === 'PositionReport'
      ? record(message.PositionReport)
      : type === 'StandardClassBPositionReport'
        ? record(message.StandardClassBPositionReport)
        : type === 'ExtendedClassBPositionReport'
          ? record(message.ExtendedClassBPositionReport)
          : null
  if (!position) return false
  const lat = position.Latitude,
    lon = position.Longitude
  if (
    !finite(lat) ||
    !finite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  )
    return false
  const mmsi = mmsiKey(meta.MMSI) ?? mmsiKey(position.UserID)
  if (!mmsi) return false
  const vessel = vesselFor(vessels, mmsi, now)
  vessel.latitude = lat
  vessel.longitude = lon
  vessel.sogKt = finite(position.Sog) ? position.Sog : vessel.sogKt
  vessel.cogDeg =
    finite(position.Cog) && position.Cog >= 0 && position.Cog < 360
      ? position.Cog
      : vessel.cogDeg
  vessel.headingDeg =
    finite(position.TrueHeading) &&
    position.TrueHeading >= 0 &&
    position.TrueHeading < 360
      ? position.TrueHeading
      : vessel.headingDeg
  vessel.navStatus = finite(position.NavigationalStatus)
    ? position.NavigationalStatus
    : vessel.navStatus
  vessel.rateOfTurn = finite(position.RateOfTurn)
    ? position.RateOfTurn
    : vessel.rateOfTurn
  vessel.lastReportMs = now
  return true
}
