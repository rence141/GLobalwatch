import * as C from 'cesium'

const scratchPosition = new C.Cartesian3()
const scratchNormal = new C.Cartesian3()
const scratchToCamera = new C.Cartesian3()

/**
 * True when the surface point at lon/lat is on the camera-facing hemisphere.
 * Billboards are not reliably occluded by the globe, so markers on the far
 * side of the Earth must be culled explicitly.
 */
export function isFacingCamera(
  viewer: C.Viewer,
  longitude: number,
  latitude: number,
): boolean {
  const position = C.Cartesian3.fromDegrees(
    longitude,
    latitude,
    0,
    C.Ellipsoid.WGS84,
    scratchPosition,
  )
  C.Cartesian3.normalize(position, scratchNormal)
  C.Cartesian3.subtract(viewer.camera.positionWC, position, scratchToCamera)
  return C.Cartesian3.dot(scratchNormal, scratchToCamera) > 0
}
