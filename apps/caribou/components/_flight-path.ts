// The way of the star and the birds of <caribou-ridge>, from the words that it measures.

/** In px, from the top left corner of the scene. */
export interface Box { left: number; top: number; right: number; bottom: number }

export interface Flight {
  /** Where the star, or the first bird, starts and ends. */
  x0: number; y0: number; x1: number; y1: number
  /** Its size, against the drawing. */
  scale: number
}

/** What each one needs around its first point: `back` behind it, `half` to each side, at full size. */
export const FLOCK = { back: 96, front: 12, half: 40 }
export const STAR = { back: 150, half: 2 }
/** As much sky, at least, stays between them and the words. */
export const MARGIN = 16

/** Less sky than this beside the words shows too little of a flight: then it goes above the heading. */
const ENOUGH = 260

/**
 * `brand` and `heading` are the first two lines of the page, and `rest` the
 * words and the form under them. The fonts differ from one system to the
 * next, so every number comes from the boxes.
 */
export function flightPath(day: boolean, width: number, brand: Box, heading: Box, rest: Box[]): Flight {
  const end = width + 100
  const under = Math.max(...rest.map((b) => b.right))
  if (width - Math.max(heading.right, under) < ENOUGH) {
    // In the line of the brand, behind it.
    const from = (back: number, scale: number) => Math.max(width * 0.55, brand.right + MARGIN + back * scale)
    if (!day) return { x0: from(STAR.back, 0.45), y0: 14, x1: end, y1: heading.top - MARGIN - STAR.half, scale: 0.45 }
    // Smaller, when the line is low.
    const low = heading.top - MARGIN
    const scale = Math.min(0.6, low / (2 * FLOCK.half))
    const half = FLOCK.half * scale
    return { x0: from(FLOCK.back, scale), y0: low - half, x1: end, y1: Math.min(24, low - half), scale }
  }
  if (!day) {
    // The tail is behind the star and higher, so it passes over the heading.
    const x0 = Math.max(heading.right, under) + MARGIN
    const y0 = heading.top - MARGIN - STAR.half
    return { x0, y0, x1: end, y1: y0 + Math.min(200, 0.24 * (end - x0)), scale: 1 }
  }
  // The birds start beside the form and rise. Until the last bird is past the
  // heading (at `past`), the highest one stays below it (at `y` there).
  const past = heading.right + MARGIN + FLOCK.back
  const y = heading.bottom + MARGIN + FLOCK.half
  const slope = Math.min(0.34, (y - 48) / (end - past))
  const x0 = Math.max(under + MARGIN + FLOCK.back, past - 170)
  return { x0, y0: y + slope * (past - x0), x1: end, y1: y - slope * (end - past), scale: 1 }
}
