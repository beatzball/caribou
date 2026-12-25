import { css, html } from 'lit'
import { loadQuietly } from './_stale-build.js'

/** The drawings there are (README, "Pictures"). */
export type PictureName = 'home' | 'quiet' | 'search' | 'lost' | 'end'

/**
 * The box of a picture. The page that shows one composes this, so the place
 * is there before the drawing's code: nothing moves when the drawing comes.
 */
export const pictureBox = css`
  caribou-picture { display: block; aspect-ratio: 2 / 1; inline-size: min(100%, 370px); margin-block-end: var(--space-4); }
`

let loading: Promise<void> | null = null

/**
 * A picture for a state with nothing else to show. The text beside it must
 * say the state. A page that the server renders with a picture also imports
 * `caribou-picture.js` itself: the server does not wait for the load here.
 */
export function picture(name: PictureName) {
  if (typeof window !== 'undefined') void (loading ??= loadQuietly(() => import('./caribou-picture.js')))
  return html`<caribou-picture name=${name} aria-hidden="true"></caribou-picture>`
}
