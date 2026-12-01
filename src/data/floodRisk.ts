/** Display palette for source-reported event alerts, not local flood depth. */
export function floodRisk(impactClass: string | null) {
  switch (impactClass?.trim().toLowerCase()) {
    case 'red': return { color: '#ef4444', label: 'GDACS red alert' }
    case 'orange': return { color: '#f97316', label: 'GDACS orange alert' }
    case 'green': return { color: '#facc15', label: 'Reported flood · GDACS green' }
    default: return { color: '#94a3b8', label: 'Flood alert level unknown' }
  }
}
