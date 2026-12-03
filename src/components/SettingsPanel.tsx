import { Monitor, Tag, Layers, MapPin, Settings } from 'lucide-react'
import { useSettingsStore, type QualityPreset } from '../store/settingsStore'
import { Icon } from './Icon'

export function SettingsPanel() {
  const settings = useSettingsStore()

  const qualityOptions: { value: QualityPreset; label: string; icon: typeof Monitor }[] = [
    { value: 'low', label: 'Low', icon: Monitor },
    { value: 'medium', label: 'Balanced', icon: Monitor },
    { value: 'high', label: 'High', icon: Monitor },
  ]

  return (
    <section className="panel-section icon-panel" aria-label="Display settings">
      <div className="section-heading icon-header">
        <div className="header-icon">
          <Icon icon={Settings} size={20} />
        </div>
        <h2>Settings</h2>
      </div>

      <div className="settings-group">
        <div className="settings-label">
          <Icon icon={Monitor} size={14} />
          Quality
        </div>
        <div className="quality-selector">
          {qualityOptions.map(({ value, label, icon: IconComponent }) => (
            <button
              key={value}
              className={`quality-btn${settings.quality === value ? ' active' : ''}`}
              onClick={() => settings.setQuality(value)}
              title={label}
            >
              <Icon icon={IconComponent} size={16} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="toggle-group">
        <div className="toggle-row">
          <span className="toggle-label">
            <Icon icon={Tag} size={14} />
            Place labels
          </span>
          <button
            className={`toggle${settings.showEntityLabels ? ' on' : ''}`}
            onClick={settings.toggleEntityLabels}
            aria-pressed={settings.showEntityLabels}
            aria-label="Place labels"
          />
        </div>

        <div className="toggle-row">
          <span className="toggle-label">
            <Icon icon={Layers} size={14} />
            Map overlays
          </span>
          <button
            className={`toggle${settings.showMapLayers ? ' on' : ''}`}
            onClick={settings.toggleMapLayers}
            aria-pressed={settings.showMapLayers}
            aria-label="Map overlays"
          />
        </div>

        <div className="toggle-row">
          <span className="toggle-label">
            <Icon icon={MapPin} size={14} />
            My location
          </span>
          <button
            className={`toggle${settings.showMyLocation ? ' on' : ''}`}
            onClick={settings.toggleMyLocation}
            aria-pressed={settings.showMyLocation}
            aria-label="My location pin"
          />
        </div>
      </div>
    </section>
  )
}
