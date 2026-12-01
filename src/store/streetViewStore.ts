import { create } from 'zustand'

export const useStreetViewStore = create<{
  picking: boolean
  point: { latitude: number; longitude: number } | null
}>(() => ({ picking: false, point: null }))
