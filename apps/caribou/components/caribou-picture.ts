import { LitElement, css, nothing } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { animalStyles } from './_animal-art.js'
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
  static override styles = [animalStyles, css`
    :host {
      display: block; aspect-ratio: 2 / 1; overflow: hidden;
      border-radius: 50% 50% 0 0 / 82% 82% 0 0;
    }
    :host([hidden]) { display: none; }
    svg { display: block; }
    :host > svg { width: 100%; height: 100%; }
  `]

  @property() name: PictureName | '' = ''

  override render() {
    return Object.hasOwn(PICTURES, this.name) ? PICTURES[this.name as PictureName] : nothing
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-picture': CaribouPicture }
}
