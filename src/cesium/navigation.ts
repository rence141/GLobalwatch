/** Renderer-independent commands keep Cesium out of the controls' startup bundle. */
export type MapDestination = (
  | { type: 'point'; longitude: number; latitude: number }
  | { type: 'bounds'; west: number; south: number; east: number; north: number }
) & { duration?: number }

let pending: MapDestination | null = null
let handler: ((destination: MapDestination) => void) | null = null
export function navigateTo(destination: MapDestination) {
  if (handler) handler(destination)
  else pending = destination
}
export function bindNavigation(next: (destination: MapDestination) => void) {
  handler = next
  if (pending) {
    next(pending)
    pending = null
  }
  return () => {
    if (handler === next) handler = null
  }
}
