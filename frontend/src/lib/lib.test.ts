import { describe, expect, it } from 'vitest'
import { CITY_COORDS, angularDistance, latLonToXYZ, placeCmos, project2D } from './geo'
import { fmt, utc } from './format'

describe('geo', () => {
  it('has coordinates for every synthetic CMO city', () => {
    const cities = ['Hyderabad', 'Ahmedabad', 'Baddi', 'Goa', 'Visakhapatnam', 'Pune', 'Bengaluru', 'Zhejiang', 'Barcelona', 'Milan', 'Toronto', 'Piscataway', 'Columbus', 'Durham']
    for (const c of cities) expect(CITY_COORDS[c]).toBeDefined()
  })
  it('places points on the unit sphere', () => {
    const [x, y, z] = latLonToXYZ(17.4, 78.5)
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6)
    expect(latLonToXYZ(90, 0)[1]).toBeCloseTo(1, 6)
  })
  it('separates CMOs that share a city', () => {
    const p = placeCmos([{ id: 1, city: 'Pune' }, { id: 2, city: 'Pune' }])
    expect(p[0].lat).not.toBe(p[1].lat)
    expect(Math.abs(p[1].lat - CITY_COORDS.Pune[0])).toBeLessThan(1.5)
  })
  it('projects and measures distance', () => {
    expect(project2D(0, 0, 360, 180)).toEqual([180, 90])
    expect(angularDistance([0, 0], [0, 180])).toBeCloseTo(Math.PI, 5)
  })
})

describe('format', () => {
  it('formats money compactly and fully', () => {
    expect(fmt.usd(2092921)).toBe('$2.09M')
    expect(fmt.usd(45300)).toBe('$45.3K')
    expect(fmt.usd(-1500)).toBe('-$1.5K')
    expect(fmt.usdFull(1234567.4)).toBe('$1,234,567')
    expect(fmt.usd(null)).toBe('–')
  })
  it('formats weeks and percentages', () => {
    expect(fmt.week(0)).toBe('Wk 1')
    expect(fmt.week(null)).toBe('None')
    expect(fmt.pct(0.256, 1)).toBe('25.6%')
  })
  it('treats zone-less timestamps as UTC', () => {
    expect(utc('2026-01-01T00:00:00')).toBe('2026-01-01T00:00:00Z')
    expect(utc('2026-01-01T00:00:00Z')).toBe('2026-01-01T00:00:00Z')
  })
})
