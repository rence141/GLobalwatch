import { useSettingsStore, type QualityPreset } from '../store/settingsStore'
export function SettingsPanel() {
  const settings = useSettingsStore()
  return (
    <section className="panel-section" aria-label="Display settings">
      <div className="panel-title">Display</div>
      <div className="settings-row">
        <label htmlFor="quality">Quality</label>
        <select
          id="quality"
          value={settings.quality}
          onChange={(e) => settings.setQuality(e.target.value as QualityPreset)}
        >
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </div>
      <p className="muted">On phones, globe quality adjusts during movement and restores detail when you stop. This setting does not control Windy.</p>
      <div className="settings-row">
        <label htmlFor="place-labels">Place labels</label>
        <button
          id="place-labels"
          className={`toggle${settings.showEntityLabels ? ' on' : ''}`}
          aria-pressed={settings.showEntityLabels}
          onClick={settings.toggleEntityLabels}
        />
      </div>
      <div className="settings-row">
        <label htmlFor="map-overlays">Map overlays</label>
        <button
          id="map-overlays"
          className={`toggle${settings.showMapLayers ? ' on' : ''}`}
          aria-pressed={settings.showMapLayers}
          onClick={settings.toggleMapLayers}
        />
      </div>
    </section>
  )
}
