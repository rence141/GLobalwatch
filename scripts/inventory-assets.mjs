import { readdir, readFile, writeFile, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const assetRoot = fileURLToPath(
  new URL('../../assets/', import.meta.url),
)
const posix = (value) => value.split(path.sep).join('/')
export const sha256 = (bytes) =>
  createHash('sha256').update(bytes).digest('hex')

async function walk(directory) {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.isSymbolicLink()) continue
    const filename = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...(await walk(filename)))
    else if (entry.isFile()) files.push(filename)
  }
  return files
}

export async function buildInventory() {
  const files = (await walk(assetRoot)).sort()
  const records = []
  for (const filename of files.filter((name) => /\.(ac|glb)$/i.test(name))) {
    const relativePath = posix(path.relative(assetRoot, filename))
    const bytes = await readFile(filename)
    const amvlab = relativePath.startsWith('aircraft/amvlab/models/')
    const licenseEvidence = []
    const provenance = relativePath.startsWith('derived/')
      ? await readFile(filename.replace(/\.glb$/i, '.metadata.json'), 'utf8')
          .then(JSON.parse)
          .catch(() => null)
      : null
    if (provenance) licenseEvidence.push(...provenance.licenseEvidence)
    let parent = path.dirname(filename)
    while (parent.startsWith(assetRoot) && parent !== assetRoot) {
      for (const license of [
        'LICENSE',
        'LICENSE.md',
        'license.md',
        'COPYING',
        'COPYING.md',
      ]) {
        const candidate = path.join(parent, license)
        if (
          await stat(candidate)
            .then((s) => s.isFile())
            .catch(() => false)
        )
          licenseEvidence.push(posix(path.relative(assetRoot, candidate)))
      }
      parent = path.dirname(parent)
    }
    records.push({
      id: relativePath.replace(/\.[^.]+$/, '').toLowerCase(),
      path: relativePath,
      format: path.extname(filename).slice(1).toLowerCase(),
      bytes: bytes.length,
      sha256: sha256(bytes),
      category: relativePath.startsWith('aircraft/')
        ? 'aircraft'
        : relativePath.startsWith('vessels/')
          ? 'vessel'
          : 'source-or-derived',
      licenseEvidence: [...new Set(licenseEvidence)],
      license: amvlab ? 'CC-BY-4.0' : 'Per-asset review pending',
      attribution: amvlab
        ? 'amvlab — https://github.com/amvlab/aircraft-models (unmodified original)'
        : null,
      distribution: amvlab
        ? 'Attribution and license link required'
        : 'Hold — do not publish before per-asset review',
      runtimeUrl: null,
      provenance: provenance
        ? relativePath.replace(/\.glb$/i, '.metadata.json')
        : null,
    })
  }
  return {
    schemaVersion: 1,
    root: 'assets/',
    originalAssetsPreserved: true,
    assets: records,
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const registry = await buildInventory()
  await writeFile(
    path.join(assetRoot, 'registry.json'),
    JSON.stringify(registry, null, 2) + '\n',
  )
  console.log(
    `Indexed ${registry.assets.length} AC3D/GLB assets; originals were read only.`,
  )
}
