import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import assimpjs from 'assimpjs'
import { KHRMaterialsVolume } from '@gltf-transform/extensions'
import { NodeIO, getBounds } from '@gltf-transform/core'
import { assetRoot, sha256 } from './inventory-assets.mjs'
import { prepareNormals } from './prepare-normals.mjs'

// Deliberately scoped pilot conversion. Outputs never overwrite downloaded sources
// and are not placed in public/ before attribution/release review and visual QA.
const relativeSource = 'vessels/Civilian/barge.ac'
const relativeMirror = 'sources/flightgear/Models/Maritime/Civilian/barge.ac'
const source = await readFile(path.join(assetRoot, relativeSource))
const mirror = await readFile(path.join(assetRoot, relativeMirror))
if (sha256(source) !== sha256(mirror))
  throw new Error('Barge does not match the documented FlightGear source')
if (/^texture\s/m.test(source.toString('utf8')))
  throw new Error(
    'This pilot requires an untextured source; do not discard textures silently',
  )

const importer = await assimpjs()
const files = new importer.FileList()
files.AddFile('barge.ac', new Uint8Array(source))
const result = importer.ConvertFileList(files, 'glb2')
if (!result.IsSuccess() || result.FileCount() !== 1)
  throw new Error(`AC3D import failed: ${result.GetErrorCode()}`)
const imported = new Uint8Array(result.GetFile(0).GetContent())
const io = new NodeIO().registerExtensions([KHRMaterialsVolume])
const document = await io.readBinary(imported)
prepareNormals(document)
const preparedBytes = (await io.writeBinary(document)).length
const root = document.getRoot()
const skipNames = new Set(['name'])
const uniqueMaterials = []
const uniqueAccessors = []
const dedupAccessor = (accessor) => {
  if (!accessor) return null
  const existing = uniqueAccessors.find((candidate) =>
    accessor.equals(candidate, skipNames),
  )
  if (existing) return existing
  uniqueAccessors.push(accessor)
  return accessor
}
for (const mesh of root.listMeshes())
  for (const primitive of mesh.listPrimitives()) {
    const material = primitive.getMaterial()
    if (material) {
      const existing = uniqueMaterials.find((candidate) =>
        material.equals(candidate, skipNames),
      )
      if (existing) primitive.setMaterial(existing)
      else uniqueMaterials.push(material)
    }
    for (const semantic of primitive.listSemantics())
      primitive.setAttribute(
        semantic,
        dedupAccessor(primitive.getAttribute(semantic)),
      )
    if (primitive.getIndices())
      primitive.setIndices(dedupAccessor(primitive.getIndices()))
  }
for (const property of [...root.listAccessors(), ...root.listMaterials()]) {
  if (property.listParents().every((parent) => parent === root))
    property.dispose()
}
const output = await io.writeBinary(document)
if (!document.getRoot().listMeshes().length)
  throw new Error('Converted barge has no meshes')
const bounds = getBounds(document.getRoot().listScenes()[0])
if (![...bounds.min, ...bounds.max].every(Number.isFinite))
  throw new Error('Converted model has invalid bounds')
const directory = path.join(assetRoot, 'derived')
await mkdir(directory, { recursive: true })
await writeFile(path.join(directory, 'barge.glb'), output)
await writeFile(
  path.join(directory, 'barge.metadata.json'),
  JSON.stringify(
    {
      source: relativeSource,
      sourceMirror: relativeMirror,
      sourceSha256: sha256(source),
      output: 'derived/barge.glb',
      outputSha256: sha256(output),
      sourceBytes: source.length,
      importedGlbBytes: imported.length,
      preparedGlbBytes: preparedBytes,
      optimizedGlbBytes: output.length,
      meshes: document.getRoot().listMeshes().length,
      bounds,
      changes:
        'AC3D to glTF 2.0; missing normals generated as flat face normals without moving geometry (source crease smoothing not reproduced). Duplicate materials/accessors merged and orphaned accessors/materials pruned. Standard material volume extension retained; optional Assimp FB_ngon_encoding polygon metadata omitted after triangulation. No source textures were referenced.',
      licenseEvidence: ['sources/flightgear/LICENSE.md'],
      distribution:
        'Hold — per-asset attribution and redistribution review pending. Visual QA pending. Not a live vessel observation.',
    },
    null,
    2,
  ) + '\n',
)
if (
  sha256(await readFile(path.join(assetRoot, relativeSource))) !==
  sha256(source)
)
  throw new Error('Original source changed')
result.delete?.()
files.delete?.()
console.log(
  `Barge: ${source.length} byte AC3D → ${preparedBytes} byte GLB with normals → ${output.length} byte optimized GLB. Original preserved.`,
)
