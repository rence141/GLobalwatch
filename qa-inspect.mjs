export default async function run(page) {
  await new Promise((r) => setTimeout(r, 8000))
  return await page.evaluate(() => {
    const v = window.__viewer
    if (!v) return { viewer: false, body: document.body.innerText.slice(0, 200) }
    // simulate a globe click at screen center via the store directly
    return { viewer: true, layers: v.imageryLayers.length }
  })
}
