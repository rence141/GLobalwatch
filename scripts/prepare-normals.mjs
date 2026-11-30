/** Generate flat face normals for the untextured pilot without moving geometry. */
export function prepareNormals(document) {
  for (const mesh of document.getRoot().listMeshes())
    for (const primitive of mesh.listPrimitives()) {
      if (primitive.getAttribute('NORMAL')) continue
      if (
        primitive.getMode() !== 4 ||
        primitive.listSemantics().some((semantic) => semantic !== 'POSITION')
      ) {
        throw new Error(
          'Pilot normal generation only supports untextured triangle geometry',
        )
      }
      const source = primitive.getAttribute('POSITION')
      const positions = source.getArray()
      const originalIndices =
        primitive.getIndices()?.getArray() ??
        Array.from({ length: source.getCount() }, (_, i) => i)
      const vertices = [],
        normals = [],
        indices = [],
        unique = new Map()
      for (let i = 0; i < originalIndices.length; i += 3) {
        const triangle = [
          originalIndices[i],
          originalIndices[i + 1],
          originalIndices[i + 2],
        ]
        const [a, b, c] = triangle.map((index) =>
          Array.from(positions.slice(index * 3, index * 3 + 3)),
        )
        const u = b.map((value, axis) => value - a[axis])
        const v = c.map((value, axis) => value - a[axis])
        const cross = [
          u[1] * v[2] - u[2] * v[1],
          u[2] * v[0] - u[0] * v[2],
          u[0] * v[1] - u[1] * v[0],
        ]
        const length = Math.hypot(...cross)
        const normal =
          length > 0 ? cross.map((value) => value / length) : [0, 1, 0]
        for (const original of triangle) {
          const key = `${original}:${normal.map((value) => value.toFixed(6)).join(',')}`
          let index = unique.get(key)
          if (index === undefined) {
            index = vertices.length / 3
            unique.set(key, index)
            vertices.push(...positions.slice(original * 3, original * 3 + 3))
            normals.push(...normal)
          }
          indices.push(index)
        }
      }
      const buffer = source.getBuffer()
      primitive.setAttribute(
        'POSITION',
        document
          .createAccessor()
          .setType('VEC3')
          .setArray(new Float32Array(vertices))
          .setBuffer(buffer),
      )
      primitive.setAttribute(
        'NORMAL',
        document
          .createAccessor()
          .setType('VEC3')
          .setArray(new Float32Array(normals))
          .setBuffer(buffer),
      )
      const IndexArray = vertices.length / 3 > 65535 ? Uint32Array : Uint16Array
      primitive.setIndices(
        document
          .createAccessor()
          .setType('SCALAR')
          .setArray(new IndexArray(indices))
          .setBuffer(buffer),
      )
    }
}
