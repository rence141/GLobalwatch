export default async function run(page) {
  await new Promise((r) => setTimeout(r, 7000))
  return await page.evaluate(() => {
    const v = window.__viewer
    if (!v) return { viewer: false }
    const layers = v.imageryLayers._layers.map((l, i) => ({
      i,
      show: l.show,
      alpha: l.alpha,
      rect: l.rectangle ? {
        w: +(l.rectangle.west * 180 / Math.PI).toFixed(1),
        s: +(l.rectangle.south * 180 / Math.PI).toFixed(1),
        e: +(l.rectangle.east * 180 / Math.PI).toFixed(1),
        n: +(l.rectangle.north * 180 / Math.PI).toFixed(1),
      } : null,
      cta: !!l.colorToAlpha,
    }))
    return { viewer: true, count: layers.length, layers }
  })
}
