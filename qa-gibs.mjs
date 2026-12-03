export default async function run(page) {
  return await page.evaluate(async () => {
    const time = '2026-11-30T00:00:00Z'
    const z = 6
    // For each latitude band, fetch the tile at lon=0 and histogram dark pixels.
    const rows = []
    for (let lat = 85; lat >= -85; lat -= 10) {
      // Web-Mercator tile y for latitude
      const latRad = (lat * Math.PI) / 180
      const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * 2 ** z)
      const x = Math.floor(((0 + 180) / 360) * 2 ** z)
      const url = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${time}/GoogleMapsCompatible_Level9/${z}/${y}/${x}.png`
      try {
        const res = await fetch(url)
        if (!res.ok) { rows.push(`${lat}: HTTP ${res.status}`); continue }
        const bmp = await createImageBitmap(await res.blob())
        const cv = document.createElement('canvas')
        cv.width = cv.height = 64
        const ctx = cv.getContext('2d')
        ctx.drawImage(bmp, 0, 0, 64, 64)
        const d = ctx.getImageData(0, 0, 64, 64).data
        let black = 0, nearBlack = 0, darkBlue = 0, total = d.length / 4
        const samples = []
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2]
          const mx = Math.max(r, g, b)
          if (mx === 0) black++
          else if (mx < 30) nearBlack++
          else if (b > r + 15 && mx < 90) {
            darkBlue++
            if (samples.length < 5) samples.push(`${r},${g},${b}`)
          }
        }
        rows.push(`${lat}°N tile(${x},${y}): black ${((black / total) * 100).toFixed(0)}% nearBlack ${((nearBlack / total) * 100).toFixed(0)}% darkBlue ${((darkBlue / total) * 100).toFixed(0)}% ${samples.join(' | ')}`)
      } catch (e) {
        rows.push(`${lat}: ERR`)
      }
    }
    return rows
  })
}
