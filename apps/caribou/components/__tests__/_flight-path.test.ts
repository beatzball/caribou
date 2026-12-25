import { describe, expect, it } from 'vitest'
import { FLOCK, MARGIN, STAR, flightPath, type Box, type Flight } from '../_flight-path.js'

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height })

/** The boxes that a flight fills at one moment: the whole flock, or the star and points of its slanted tail. */
function fills(day: boolean, f: Flight, t: number): Box[] {
  const [x, y] = [f.x0 + (f.x1 - f.x0) * t, f.y0 + (f.y1 - f.y0) * t]
  if (day) return [{ left: x - FLOCK.back * f.scale, right: x + FLOCK.front * f.scale, top: y - FLOCK.half * f.scale, bottom: y + FLOCK.half * f.scale }]
  const turn = Math.atan2(f.y1 - f.y0, f.x1 - f.x0)
  return Array.from({ length: 16 }, (_, i) => {
    const back = (STAR.back * f.scale * i) / 15
    const [a, b] = [x - back * Math.cos(turn), y - back * Math.sin(turn)]
    return { left: a - 1, right: a + 1, top: b - 1.5, bottom: b + 1.5 }
  })
}
/** How far apart two boxes are, on the axis where they are farther apart. Under 0: they cross. */
const gap = (a: Box, b: Box) => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom)

describe('flightPath', () => {
  it.each([[false, 'star'], [true, 'birds']])('birds: %s: the %s keep clear of all words, for any width of the fonts', (day) => {
    let beside = 0, above = 0
    const near: string[] = []
    for (const width of [320, 360, 390, 430, 600, 768, 860, 861, 870, 900, 960, 1024, 1100, 1200, 1280, 1440, 1920, 2560, 3840]) {
      const left = Math.max(16, (width - 1120) / 2)
      const room = width - 2 * left
      for (const size of [1, 1.5625]) {
        const brand = box(left, 16, 44 + 78 * size, 36)
        for (let part = 0.3; part <= 1.001; part += 0.05) {
          const lines = width < 861 ? 3 : 2
          const heading = box(left, width < 861 ? 76 : 92, room * part, lines * 48 * size)
          for (const lead of [200, 320, 520, 640]) {
            const rest = [box(left, heading.bottom + 16, Math.min(lead, room), 28 * size), box(left, heading.bottom + 60 * size, Math.min(440, room), 160 * size)]
            const f = flightPath(day, width, brand, heading, rest)
            if (f.scale === 1) beside++
            else above++
            for (let t = 0; t <= 1; t += 0.02) {
              const d = Math.min(...fills(day, f, t).flatMap((a) => [brand, heading, ...rest].map((b) => gap(a, b))))
              // Half a pixel for the thickness of the star.
              if (d < MARGIN - 0.51) near.push(`${width} ${size} ${part.toFixed(2)} ${lead} at ${t.toFixed(2)}: ${d.toFixed(1)}`)
            }
          }
        }
      }
    }
    expect(near.slice(0, 10)).toEqual([])
    // Both ways are in the table.
    expect(Math.min(beside, above)).toBeGreaterThan(100)
  })
})
