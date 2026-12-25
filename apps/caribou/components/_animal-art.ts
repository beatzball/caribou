import { css, svg } from 'lit'

// The animals and the colors that every drawing shares (README, "Pictures").

/**
 * Dark theme is night, light theme is day. `light-dark()` follows the
 * `color-scheme` that the theme sets on <html>. A browser without it shows
 * the night. The ground is the page's own background.
 */
export const animalStyles = css`
    :host {
      --s0: #0e1230; --s1: #1d2450; --orb: #f1ecd8; --r1: #2b366b; --r2: #1f2857; --r3: #151b3e; --k: #6f86c9;
      --coat: #b5a698; --coat-b: #7f7270; --mane: #f3ebdf; --antler: #e0b88c; --antler-b: #9b7a5e; --eye: #15101a;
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

/** The parts of an animal, which the bodies below put together. */
export const PARTS = svg`<g id="ant"><path d="M148 37C139 23 121 11 117-11 113-32 124-46 143-51"/>
  <path d="M116-14C109-20 104-28 104-37M118-33C115-41 116-49 121-56M130-46C130-54 133-60 139-64M143-51C149-53 153-57 155-62"/>
  <path d="M137 23C142 11 150 5 160 5M151 6C154 1 158-2 163-3"/>
  <path d="M149 36C154 27 162 22 172 23M165 23C168 18 172 16 176 16"/></g>
  <g id="sant"><path d="M148 37C142 27 134 18 133 6 132-3 137-9 143-11M133 4C129 0 127-5 127-10M149 36C153 30 158 27 164 28"/></g>
  <path id="lf" d="M108 88 128 88C126 106 123 116 122 128L121 150 127 160 113 160 115 149 114 129C111 116 108 106 108 88Z"/>
  <path id="lh" d="M35 78 68 88C63 106 55 113 53 123L54 149 60 160 46 160 47 149 43 125C46 112 34 98 35 78Z"/>
  <path id="bod" d="M28 80C25 66 36 57 53 58 73 61 90 60 105 55 118 51 127 42 137 37 143 33 150 32 156 36 164 41 172 48 178 54 182 58 181 65 175 66 168 67 160 64 154 63 151 74 147 84 139 93 134 100 127 102 119 102 103 109 79 107 63 100 52 104 39 102 34 94 30 90 29 86 28 80Z"/>
  <path id="mane" d="M154 63C151 74 147 86 140 95 137 101 131 107 127 108 126 104 122 104 118 105 119 101 116 99 112 99 118 92 117 82 121 73 126 62 134 52 144 47 148 52 151 57 154 63Z"/>
  <path id="ear" d="M142 38C135 32 127 31 121 34 126 41 134 44 143 43Z"/>`

export const BULL = svg`<symbol id="walk" viewBox="0 -70 200 232" overflow="visible"><g class="far"><g class="l3"><use href="#lf" x="6"/></g>
  <g class="l4"><use href="#lh" x="8"/></g></g>
  <use href="#ant" class="antb" x="9" y="2"/>
  <g class="l1"><use href="#lh"/></g>
  <g class="l2"><use href="#lf"/></g>
  <path class="tail" d="M31 66C24 61 18 65 18 73 23 78 28 78 32 76Z"/>
  <use href="#bod"/>
  <use href="#mane" class="mane"/>
  <path class="flank" d="M40 88C58 95 84 97 108 90 100 101 78 104 63 99 53 102 44 98 40 88Z"/>
  <use href="#ear"/>
  <use href="#ant" class="antf"/><circle class="eye" cx="157" cy="46" r="2"/></symbol>`

export const COW = svg`<symbol id="cow" viewBox="0 -70 200 232" overflow="visible"><g class="far"><g class="l3"><use href="#lf" x="6"/></g>
  <g class="l4"><use href="#lh" x="8"/></g></g>
  <use href="#sant" class="antb" x="8" y="2"/>
  <g class="l1"><use href="#lh"/></g>
  <g class="l2"><use href="#lf"/></g>
  <path class="tail" d="M31 66C24 61 18 65 18 73 23 78 28 78 32 76Z"/>
  <use href="#bod"/>
  <use href="#mane" class="mane"/>
  <use href="#ear"/>
  <use href="#sant" class="antf"/><circle class="eye" cx="157" cy="46" r="2"/></symbol>`

export const GRAZING = svg`<symbol id="graze" viewBox="0 -70 230 232" overflow="visible"><g class="far"><use href="#lf" x="-6"/>
  <use href="#lh" x="10"/></g>
  <g transform="rotate(74 118 78) translate(2 4)"><use href="#sant" class="antb" x="7" y="2"/></g>
  <use href="#lh"/>
  <use href="#lf" x="4"/>
  <path class="tail" d="M31 66C24 61 18 65 18 73 23 78 28 78 32 76Z"/>
  <path d="M28 80C25 66 36 57 53 58 73 61 90 58 108 58 126 60 140 72 150 90 158 102 164 116 170 128 174 138 172 148 165 148 157 148 150 138 146 128 138 118 130 108 120 102 103 109 79 107 63 100 52 104 39 102 34 94 30 90 29 86 28 80Z"/>
  <path class="mane" d="M128 74C140 84 150 100 154 116 152 124 148 128 146 128 140 122 132 112 122 106 118 108 114 104 110 104 120 96 124 86 128 74Z"/>
  <g transform="rotate(74 118 78) translate(2 4)"><use href="#ear"/>
  <use href="#sant" class="antf"/><circle class="eye" cx="157" cy="46" r="2"/></g></symbol>`

export const RESTING = svg`<symbol id="lie" viewBox="0 -70 200 232" overflow="visible"><g transform="translate(0 53)"><use href="#ant" class="antb" x="9" y="2"/>
  <path class="far" d="M110 92C130 92 150 96 160 104 162 109 156 110 150 109L112 108Z"/>
  <path d="M24 92C20 70 34 57 53 58 73 61 90 60 105 55 118 51 127 42 137 37 143 33 150 32 156 36 164 41 172 48 178 54 182 58 181 65 175 66 168 67 160 64 154 63 151 74 147 84 139 93L146 100C152 104 150 108 144 108L44 108C32 108 26 102 24 92Z"/>
  <path class="flank" d="M36 74C52 72 68 84 72 100L86 104C90 108 84 109 80 109L46 109C58 100 52 84 36 74Z"/>
  <use href="#mane" class="mane"/>
  <use href="#ear"/>
  <use href="#ant" class="antf"/>
  <path class="lid" d="M153 46C155 48 158 48 160 46"/></g></symbol>`

export const CALF = svg`<symbol id="calf" viewBox="0 -70 200 232" overflow="visible"><g class="far"><g class="l3"><use href="#lf" x="4"/></g>
  <g class="l4"><use href="#lh" x="10"/></g></g>
  <g class="l1"><use href="#lh" x="4"/></g>
  <g class="l2"><use href="#lf" x="-2"/></g>
  <path id="kbod" d="M32 82C30 66 40 60 56 62 76 66 92 64 104 60 116 56 124 46 134 41 142 36 152 38 158 43 164 48 170 53 173 58 175 63 171 67 166 67 158 67 152 64 148 64 142 74 138 82 132 90 126 98 118 98 110 98 96 102 78 100 64 96 52 98 42 98 37 92 34 89 33 86 32 82Z"/>
  <use href="#ear" y="4"/><circle class="eye" cx="153" cy="50" r="2.4"/>
  <path class="tail" d="M35 70C28 64 22 68 22 76 27 80 32 80 36 78Z"/></symbol>`
