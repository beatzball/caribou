import { LitElement, css, nothing } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { PICTURES } from './_picture-art.js'
import type { PictureName } from './_picture.js'

/**
 * One drawing of the picture kit (README, "Pictures"). It is decoration: it
 * is hidden from screen readers, it does not move, and the text beside it
 * must say the state. Use it through `picture()` in `_picture.ts`, which
 * loads this module when it is first needed.
 */
@customElement('caribou-picture')
export class CaribouPicture extends LitElement {
  // Dark theme is night, light theme is day. `light-dark()` follows the
  // `color-scheme` that the theme sets on <html>. A browser without it shows
  // the night. The ground is the page's own background.
  static override styles = css`
    :host {
      --s0: #0e1230; --s1: #1d2450; --orb: #f1ecd8; --r1: #2b366b; --r2: #1f2857; --r3: #151b3e; --k: #6f86c9;
      --coat: #b5a698; --coat-b: #7f7270; --mane: #f3ebdf; --antler: #e0b88c; --antler-b: #9b7a5e; --eye: #15101a;
      display: block; aspect-ratio: 2 / 1; overflow: hidden;
      border-radius: 50% 50% 0 0 / 82% 82% 0 0;
    }
    @supports (color: light-dark(#000, #fff)) {
      :host {
        --s0: light-dark(#cfe0f0, #0e1230); --s1: light-dark(#f6dccb, #1d2450); --orb: light-dark(#fffaf0, #f1ecd8);
        --r1: light-dark(#a9bfda, #2b366b); --r2: light-dark(#7f9cc3, #1f2857); --r3: light-dark(#56759f, #151b3e);
        --k: light-dark(#f3f8fd, #6f86c9);
        --coat: light-dark(#4f392f, #b5a698); --coat-b: light-dark(#352620, #7f7270); --mane: light-dark(#efe3d3, #f3ebdf);
        --antler: light-dark(#7a5236, #e0b88c); --antler-b: light-dark(#5a3c28, #9b7a5e); --eye: light-dark(#120c0a, #15101a);
        /* Stars and northern light: only at night. */
        --star: light-dark(transparent, #e9ecff);
        --a1: light-dark(transparent, #1fe6b0); --a2: light-dark(transparent, #18c8c8);
        --a3: light-dark(transparent, #3b8cff); --a4: light-dark(transparent, #8a5cff);
      }
    }
    :host([hidden]) { display: none; }
    svg { display: block; }
    :host > svg { width: 100%; height: 100%; }
    .c { overflow: visible; fill: var(--coat); }
    #ant, #sant { fill: none; stroke-linecap: round; stroke-width: 5.5; }
    #sant { stroke-width: 4.5; }
    .antf { stroke: var(--antler); }
    .antb { stroke: var(--antler-b); }
    .far, .flank { fill: var(--coat-b); }
    .mane, .tail { fill: var(--mane); }
    .eye { fill: var(--eye); }
    .lid { fill: none; stroke: var(--eye); stroke-width: 2; }
    .l1, .l4 { transform-origin: 50px 88px; }
    .l2, .l3 { transform-origin: 118px 92px; }
    .l1 { transform: rotate(13deg); }
    .l2 { transform: rotate(-13deg); }
    .l3 { transform: rotate(15deg); }
    .l4 { transform: rotate(-15deg); }
  `

  @property() name: PictureName | '' = ''

  override render() {
    return Object.hasOwn(PICTURES, this.name) ? PICTURES[this.name as PictureName] : nothing
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-picture': CaribouPicture }
}
