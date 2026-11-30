import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import validator from 'gltf-validator'
import { KHRMaterialsVolume } from '@gltf-transform/extensions'
import { NodeIO } from '@gltf-transform/core'
import {
  buildInventory,
  assetRoot,
  sha256,
} from '../scripts/inventory-assets.mjs'

test('asset registry matches originals and holds unreviewed models out of the runtime', async () => {
  const recorded = JSON.parse(
    await readFile(path.join(assetRoot, 'registry.json'), 'utf8'),
  )
  assert.deepEqual(recorded, await buildInventory())
  assert.equal(
    new Set(recorded.assets.map((asset) => asset.id)).size,
    recorded.assets.length,
  )
  assert.ok(recorded.assets.some((asset) => asset.license === 'CC-BY-4.0'))
  for (const asset of recorded.assets) {
    assert.equal(asset.runtimeUrl, null)
    if (asset.license !== 'CC-BY-4.0') assert.match(asset.distribution, /^Hold/)
  }
})

test('pilot barge conversion has readable geometry, provenance and preserved source', async () => {
  const metadata = JSON.parse(
    await readFile(path.join(assetRoot, 'derived/barge.metadata.json'), 'utf8'),
  )
  const source = await readFile(path.join(assetRoot, metadata.source))
  const output = await readFile(path.join(assetRoot, metadata.output))
  assert.equal(sha256(source), metadata.sourceSha256)
  assert.equal(sha256(output), metadata.outputSha256)
  assert.ok(metadata.optimizedGlbBytes <= metadata.preparedGlbBytes)
  const validation = await validator.validateBytes(new Uint8Array(output), {
    maxIssues: 50,
  })
  assert.equal(
    validation.issues.numErrors,
    0,
    JSON.stringify(validation.issues.messages),
  )
  const document = await new NodeIO()
    .registerExtensions([KHRMaterialsVolume])
    .readBinary(new Uint8Array(output))
  assert.ok(document.getRoot().listMeshes().length > 0)
  let triangles = 0
  for (const mesh of document.getRoot().listMeshes())
    for (const primitive of mesh.listPrimitives()) {
      const positions = primitive.getAttribute('POSITION')
      assert.ok(positions && positions.getCount() > 0)
      assert.ok([...positions.getArray()].every(Number.isFinite))
      const normals = primitive.getAttribute('NORMAL')
      assert.ok(normals && normals.getCount() === positions.getCount())
      const values = normals.getArray()
      for (let i = 0; i < values.length; i += 3)
        assert.ok(
          Math.abs(Math.hypot(values[i], values[i + 1], values[i + 2]) - 1) <
            1e-5,
        )
      const indices = primitive.getIndices()
      if (indices) {
        assert.ok(
          [...indices.getArray()].every(
            (index) => index >= 0 && index < positions.getCount(),
          ),
        )
        triangles += indices.getCount() / 3
      }
    }
  assert.ok(triangles > 0)
})
