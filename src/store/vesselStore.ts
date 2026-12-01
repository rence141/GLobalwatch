import { create } from 'zustand'
import { applyAisMessage, type Vessel } from '../data/vessels'
import { useProviderStore } from './providerStore'

/**
 * Live AIS vessel positions via the local /api/aisstream WebSocket relay.
 * Positions are receiver reports around the configured bounding boxes;
 * stale contacts (>10 min without a report) are dropped from the snapshot.
 */

const ENABLED_KEY = 'globalwatch.monitoring.vessels'
const STALE_MS = 10 * 60_000
const MAX_VESSELS = 2000
const PUBLISH_MS = 1_000
const RECONNECT_MS = 5_000
// Philippines EEZ-ish coverage: [[lat, lon], [lat, lon]] corners.
const BOUNDING_BOXES = [[[4.0, 113.0], [22.0, 128.0]]]

interface VesselState {
  enabled: boolean
  status: 'idle' | 'connecting' | 'ready' | 'error'
  vessels: Vessel[]
  received: number
  lastMessageAt: number | null
  error: string
  connect: () => void
  disconnect: () => void
}

const vessels = new Map<string, Vessel>()
let socket: WebSocket | null = null
let publishTimer: ReturnType<typeof setInterval> | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let received = 0
let lastMessageAt: number | null = null

function enabledByDefault() {
  try {
    return localStorage.getItem(ENABLED_KEY) === 'true'
  } catch {
    return false
  }
}

function publish(set: (partial: Partial<VesselState>) => void) {
  const now = Date.now()
  const list: Vessel[] = []
  for (const [mmsi, vessel] of vessels) {
    if (now - vessel.lastReportMs > STALE_MS) {
      vessels.delete(mmsi)
      continue
    }
    list.push(vessel)
  }
  if (vessels.size > MAX_VESSELS) {
    list.sort((a, b) => b.lastReportMs - a.lastReportMs)
    const keep = new Set(list.slice(0, MAX_VESSELS).map((v) => v.mmsi))
    for (const mmsi of vessels.keys())
      if (!keep.has(mmsi)) vessels.delete(mmsi)
  }
  set({ vessels: [...vessels.values()], received, lastMessageAt })
}

function socketUrl(): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${location.host}/api/aisstream`
}

export const useVesselStore = create<VesselState>((set, get) => {
  const startPublish = () => {
    publishTimer ??= setInterval(() => publish(set), PUBLISH_MS)
  }
  const stopSocket = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null
      socket.close()
      socket = null
    }
  }
  const scheduleReconnect = () => {
    if (!get().enabled || reconnectTimer) return
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      if (get().enabled) open()
    }, RECONNECT_MS)
  }
  const open = () => {
    if (!get().enabled || socket) return
    set({ status: 'connecting', error: '' })
    useProviderStore.getState().update('ais', {
      state: 'loading',
      retrievedAt: lastMessageAt,
    })
    try {
      socket = new WebSocket(socketUrl())
    } catch {
      set({ status: 'error', error: 'WebSocket unavailable' })
      scheduleReconnect()
      return
    }
    socket.onopen = () => {
      socket?.send(
        JSON.stringify({
          BoundingBoxes: BOUNDING_BOXES,
          FilterMessageTypes: [
            'PositionReport',
            'StandardClassBPositionReport',
            'ExtendedClassBPositionReport',
            'ShipStaticData',
          ],
        }),
      )
    }
    socket.onmessage = (event) => {
      try {
        if (applyAisMessage(JSON.parse(String(event.data)), vessels, Date.now()))
          received++
        lastMessageAt = Date.now()
        if (get().status !== 'ready') {
          set({ status: 'ready' })
          useProviderStore.getState().update('ais', {
            state: 'ready',
            retrievedAt: lastMessageAt,
          })
        }
      } catch {
        /* Malformed frame ignored. */
      }
    }
    socket.onclose = () => {
      socket = null
      if (!get().enabled) return
      set({ status: 'error', error: 'AIS stream disconnected; retrying' })
      useProviderStore.getState().update('ais', {
        state: 'error',
        retrievedAt: lastMessageAt,
        message: 'Stream disconnected; reconnecting',
      })
      scheduleReconnect()
    }
    socket.onerror = () => {
      /* onclose follows and handles state. */
    }
  }
  return {
    enabled: enabledByDefault(),
    status: 'idle',
    vessels: [],
    received: 0,
    lastMessageAt: null,
    error: '',
    connect: () => {
      set({ enabled: true })
      try {
        localStorage.setItem(ENABLED_KEY, 'true')
      } catch {
        /* Session preference is still usable. */
      }
      startPublish()
      publish(set)
      open()
    },
    disconnect: () => {
      set({ enabled: false, status: 'idle', vessels: [], error: '' })
      try {
        localStorage.setItem(ENABLED_KEY, 'false')
      } catch {
        /* Session preference is still usable. */
      }
      stopSocket()
      vessels.clear()
      useProviderStore.getState().remove('ais')
    },
  }
})
