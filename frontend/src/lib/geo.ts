// City-level coordinates for the synthetic CMO network. CMO names and attributes are synthetic; the cities are real
// places, so markers sit at the city centre (approximate, not a facility address). Several CMOs in one city are
// offset slightly so they can be told apart. Routes to the US distribution point are illustrative flows, not shipments.
export const CITY_COORDS: Record<string, [number, number]> = {
  Hyderabad: [17.385, 78.4867],
  Ahmedabad: [23.0225, 72.5714],
  Baddi: [30.9578, 76.7914],
  Goa: [15.2993, 74.124],
  Visakhapatnam: [17.6868, 83.2185],
  Pune: [18.5204, 73.8567],
  Bengaluru: [12.9716, 77.5946],
  Zhejiang: [30.2741, 120.1551], // Hangzhou, provincial capital
  Barcelona: [41.3874, 2.1686],
  Milan: [45.4642, 9.19],
  Toronto: [43.6532, -79.3832],
  Piscataway: [40.5549, -74.4643],
  Columbus: [39.9612, -82.9988],
  Durham: [35.994, -78.8986],
}

/** Illustrative destination for all flows: a generic US East Coast distribution point. */
export const US_HUB = { name: 'US distribution (illustrative)', lat: 40.2, lon: -74.7 }

export function placeCmos<T extends { id: number; city: string }>(cmos: T[]): Array<T & { lat: number; lon: number; approx: boolean }> {
  const seen: Record<string, number> = {}
  return [...cmos]
    .sort((a, b) => a.id - b.id)
    .map((c) => {
      const base = CITY_COORDS[c.city]
      const n = (seen[c.city] = (seen[c.city] ?? -1) + 1)
      if (!base) return { ...c, lat: 0, lon: 0, approx: true }
      const ang = n * 2.399 // golden-angle spiral keeps co-located sites apart
      const r = n === 0 ? 0 : 0.55 + 0.25 * n
      return { ...c, lat: base[0] + r * Math.sin(ang), lon: base[1] + r * Math.cos(ang), approx: true }
    })
}

export function latLonToXYZ(lat: number, lon: number, radius = 1): [number, number, number] {
  const phi = ((90 - lat) * Math.PI) / 180
  const theta = ((lon + 180) * Math.PI) / 180
  return [-radius * Math.sin(phi) * Math.cos(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta)]
}

/** Equirectangular projection to a width x height box. */
export const project2D = (lat: number, lon: number, w: number, h: number): [number, number] => [((lon + 180) / 360) * w, ((90 - lat) / 180) * h]

/** Great-circle angular distance in radians. */
export function angularDistance(a: [number, number], b: [number, number]): number {
  const toR = Math.PI / 180
  const [la1, lo1, la2, lo2] = [a[0] * toR, a[1] * toR, b[0] * toR, b[1] * toR]
  const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)))
}
