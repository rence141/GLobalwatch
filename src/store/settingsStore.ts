import { create } from 'zustand'
export type QualityPreset = 'low' | 'medium' | 'high'
interface Preferences {
  quality: QualityPreset
  showEntityLabels: boolean
  showMapLayers: boolean
}
interface SettingsState extends Preferences {
  setQuality: (quality: QualityPreset) => void
  toggleEntityLabels: () => void
  toggleMapLayers: () => void
}
const STORAGE_KEY = 'globalwatch.settings'
function loadSettings(): Preferences {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return {
      quality: ['low', 'medium', 'high'].includes(raw?.quality)
        ? (raw.quality as QualityPreset)
        : 'medium',
      showEntityLabels:
        typeof raw?.showEntityLabels === 'boolean'
          ? raw.showEntityLabels
          : true,
      showMapLayers:
        typeof raw?.showMapLayers === 'boolean' ? raw.showMapLayers : true,
    }
  } catch {
    return { quality: 'medium', showEntityLabels: true, showMapLayers: true }
  }
}
export const useSettingsStore = create<SettingsState>((set, get) => {
  const update = (partial: Partial<Preferences>) => {
    set(partial)
    const { quality, showEntityLabels, showMapLayers } = get()
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ quality, showEntityLabels, showMapLayers }),
      )
    } catch {
      /* Preferences remain usable in memory. */
    }
  }
  return {
    ...loadSettings(),
    setQuality: (quality) => update({ quality }),
    toggleEntityLabels: () =>
      update({ showEntityLabels: !get().showEntityLabels }),
    toggleMapLayers: () => update({ showMapLayers: !get().showMapLayers }),
  }
})
