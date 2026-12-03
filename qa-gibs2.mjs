export default async function run(page) {
  return await page.evaluate(async () => {
    const time = '2026-11-30T00:00:00Z'
    const z = 6
    const layers = {
      thermal:
        'VIIRS_NOAA20_Brightness_Temp_BandI5_Day/default/' + time + '/GoogleMapsCompatible_Level9',
      imerg:
        'IMERG_Precipitation_Rate/default/' + time + '/GoogleMapsCompatible_Level6',
    }
    const x = 32
    const out = {}
    for (const [name, path] of Object.entries(layers)) {
      const rows = []
      for (const lat of [75, 65, 55, 45]) {
        const latRad = (lat * Math.PI) / 180
        const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * 2 ** z)
        const url = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${path}/${z}/${y}/${x}.png`
        try {
          const res = await fetch(url)
          if (!res.ok) { rows.push(`${lat}: HTTP ${res.status}`); continue }
          const blob = await res.blob()
          const bmp = await createImageBitmap(blob)
          const cv = document.createElement('canvas')
          cv.width = cv.height = 32
          const ctx = cv.getContext('2d')
          ctx.drawImage(bmp, 0, 0, 32, 32)
          const d = ctx.getImageData(0, 0, 32, 32).data
          let black = 0, transparent = 0, total = d.length / 4
          const samples = []
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3]
            const mx = Math.max(r, g, b)
            if (a === 0) transparent++
            else if (mx === 0) black++
            else if (samples.length < 4) samples.push(`${r},${g},${b},a${a}`)
          }
          rows.push(`${lat}: black ${((black / total) * 100).toFixed(0)}% transp ${((transparent / total) * 100).toFixed(0)}% e.g. ${samples.join(' | ')}`)
        } catch (e) {
          rows.push(`${lat}: ERR ${e.message}`)
        }
      }
      out[name] = rows
    }
    return out
  })
}
