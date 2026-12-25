import { html, svg } from 'lit'

// The drawings of <caribou-picture> (README, "Pictures"). Each is a static
// template, so it renders on the server too. The ids belong to the shadow
// root the drawing is in, so two pictures on one page do not clash.

/** The parts of an animal, which the bodies below put together. */
const PARTS = svg`<g id="ant"><path d="M148 37C139 23 121 11 117-11 113-32 124-46 143-51"/>
  <path d="M116-14C109-20 104-28 104-37M118-33C115-41 116-49 121-56M130-46C130-54 133-60 139-64M143-51C149-53 153-57 155-62"/>
  <path d="M137 23C142 11 150 5 160 5M151 6C154 1 158-2 163-3"/>
  <path d="M149 36C154 27 162 22 172 23M165 23C168 18 172 16 176 16"/></g>
  <g id="sant"><path d="M148 37C142 27 134 18 133 6 132-3 137-9 143-11M133 4C129 0 127-5 127-10M149 36C153 30 158 27 164 28"/></g>
  <path id="lf" d="M108 88 128 88C126 106 123 116 122 128L121 150 127 160 113 160 115 149 114 129C111 116 108 106 108 88Z"/>
  <path id="lh" d="M35 78 68 88C63 106 55 113 53 123L54 149 60 160 46 160 47 149 43 125C46 112 34 98 35 78Z"/>
  <path id="bod" d="M28 80C25 66 36 57 53 58 73 61 90 60 105 55 118 51 127 42 137 37 143 33 150 32 156 36 164 41 172 48 178 54 182 58 181 65 175 66 168 67 160 64 154 63 151 74 147 84 139 93 134 100 127 102 119 102 103 109 79 107 63 100 52 104 39 102 34 94 30 90 29 86 28 80Z"/>
  <path id="mane" d="M154 63C151 74 147 86 140 95 137 101 131 107 127 108 126 104 122 104 118 105 119 101 116 99 112 99 118 92 117 82 121 73 126 62 134 52 144 47 148 52 151 57 154 63Z"/>
  <path id="ear" d="M142 38C135 32 127 31 121 34 126 41 134 44 143 43Z"/>`

const BULL = svg`<symbol id="walk" viewBox="0 -70 200 232" overflow="visible"><g class="far"><g class="l3"><use href="#lf" x="6"/></g>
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

const COW = svg`<symbol id="cow" viewBox="0 -70 200 232" overflow="visible"><g class="far"><g class="l3"><use href="#lf" x="6"/></g>
  <g class="l4"><use href="#lh" x="8"/></g></g>
  <use href="#sant" class="antb" x="8" y="2"/>
  <g class="l1"><use href="#lh"/></g>
  <g class="l2"><use href="#lf"/></g>
  <path class="tail" d="M31 66C24 61 18 65 18 73 23 78 28 78 32 76Z"/>
  <use href="#bod"/>
  <use href="#mane" class="mane"/>
  <use href="#ear"/>
  <use href="#sant" class="antf"/><circle class="eye" cx="157" cy="46" r="2"/></symbol>`

const GRAZING = svg`<symbol id="graze" viewBox="0 -70 230 232" overflow="visible"><g class="far"><use href="#lf" x="-6"/>
  <use href="#lh" x="10"/></g>
  <g transform="rotate(74 118 78) translate(2 4)"><use href="#sant" class="antb" x="7" y="2"/></g>
  <use href="#lh"/>
  <use href="#lf" x="4"/>
  <path class="tail" d="M31 66C24 61 18 65 18 73 23 78 28 78 32 76Z"/>
  <path d="M28 80C25 66 36 57 53 58 73 61 90 58 108 58 126 60 140 72 150 90 158 102 164 116 170 128 174 138 172 148 165 148 157 148 150 138 146 128 138 118 130 108 120 102 103 109 79 107 63 100 52 104 39 102 34 94 30 90 29 86 28 80Z"/>
  <path class="mane" d="M128 74C140 84 150 100 154 116 152 124 148 128 146 128 140 122 132 112 122 106 118 108 114 104 110 104 120 96 124 86 128 74Z"/>
  <g transform="rotate(74 118 78) translate(2 4)"><use href="#ear"/>
  <use href="#sant" class="antf"/><circle class="eye" cx="157" cy="46" r="2"/></g></symbol>`

const RESTING = svg`<symbol id="lie" viewBox="0 -70 200 232" overflow="visible"><g transform="translate(0 53)"><use href="#ant" class="antb" x="9" y="2"/>
  <path class="far" d="M110 92C130 92 150 96 160 104 162 109 156 110 150 109L112 108Z"/>
  <path d="M24 92C20 70 34 57 53 58 73 61 90 60 105 55 118 51 127 42 137 37 143 33 150 32 156 36 164 41 172 48 178 54 182 58 181 65 175 66 168 67 160 64 154 63 151 74 147 84 139 93L146 100C152 104 150 108 144 108L44 108C32 108 26 102 24 92Z"/>
  <path class="flank" d="M36 74C52 72 68 84 72 100L86 104C90 108 84 109 80 109L46 109C58 100 52 84 36 74Z"/>
  <use href="#mane" class="mane"/>
  <use href="#ear"/>
  <use href="#ant" class="antf"/>
  <path class="lid" d="M153 46C155 48 158 48 160 46"/></g></symbol>`

const CALF = svg`<symbol id="calf" viewBox="0 -70 200 232" overflow="visible"><g class="far"><g class="l3"><use href="#lf" x="4"/></g>
  <g class="l4"><use href="#lh" x="10"/></g></g>
  <g class="l1"><use href="#lh" x="4"/></g>
  <g class="l2"><use href="#lf" x="-2"/></g>
  <path d="M32 82C30 66 40 60 56 62 76 66 92 64 104 60 116 56 124 46 134 41 142 36 152 38 158 43 164 48 170 53 173 58 175 63 171 67 166 67 158 67 152 64 148 64 142 74 138 82 132 90 126 98 118 98 110 98 96 102 78 100 64 96 52 98 42 98 37 92 34 89 33 86 32 82Z"/>
  <use href="#ear" y="4"/><circle class="eye" cx="153" cy="50" r="2.4"/>
  <path class="tail" d="M35 70C28 64 22 68 22 76 27 80 32 80 36 78Z"/></symbol>`

export const PICTURES = {
  home: html`<svg viewBox="0 0 600 300"><defs>${PARTS}${GRAZING}</defs>
  <path fill="var(--s0)" d="M0 0h600v300H0z"/>
  <path fill="var(--s1)" d="M0 170h600v400H0zM0 154h600v7H0zM0 136h600v4H0z"/><circle cx="150" cy="150" r="26" fill="var(--orb)"/>
  <path fill="var(--r1)" d="M0,188L82,174 151,198 181,156 269,185 320,180 386,187 454,173 530,181 600,194V300H0Z"/>
  <path fill="var(--k)" opacity="0.55" d="M80 177l15 23l-9 -13zM87 182l12 17l-7 -9zM94 187l16 26l-10 -14zM101 193l16 25l-10 -14zM179 159l17 27l-11 -15zM186 164l9 12l-5 -6zM318 183l16 25l-10 -14zM325 187l8 10l-4 -5zM332 190l10 14l-5 -7zM339 194l13 20l-8 -11zM452 176l9 12l-5 -6zM459 180l14 22l-9 -12zM466 183l16 27l-11 -14zM473 187l10 13l-5 -7zM528 184l15 24l-10 -13zM535 188l7 9l-3 -5zM542 192l8 9l-4 -5zM549 197l13 20l-8 -11zM556 201l13 21l-8 -11z"/>
  <path fill="var(--r3)" d="M0,231L78,240 126,231 223,239 279,227 366,217 442,235 528,241 600,235V300H0Z"/>
  <path fill="var(--k)" opacity="0.75" d="M124 234l8 10l-4 -6zM131 237l9 13l-5 -7zM277 230l7 8l-3 -5zM284 233l8 9l-4 -5zM291 236l7 7l-3 -4zM298 239l6 6l-2 -3zM305 242l6 6l-2 -3zM364 220l8 10l-4 -6zM371 224l5 5l-2 -3zM378 229l6 7l-3 -4zM385 234l6 7l-3 -4zM392 238l7 9l-4 -5zM440 238l8 11l-4 -6zM447 241l8 11l-4 -6z"/>
  <path fill="var(--bg-0)" d="M-9 262 130 254 300 260 470 250 609 258V310H-9Z"/>
  <path fill="none" stroke="var(--k)" stroke-width="1.8" stroke-linecap="round" d="M252 278l-5 -9M254 278l-2 -8M256 278l2 -10M258 278l3 -11M260 278l9 -9M516 280l-4 -8M518 280l-3 -11M520 280l2 -10M522 280l5 -15M524 280l7 -10M230 272l-4 -15M232 272l-2 -12M234 272l3 -14M236 272l6 -11M238 272l6 -15M249 272l-4 -15M251 272l-1 -10M253 272l2 -13M255 272l6 -15M257 272l7 -9M576 279l-4 -12M578 279l-2 -10M580 279l0 -14M582 279l6 -9M584 279l7 -8M349 265l-6 -11M351 265l-3 -13M353 265l3 -9M355 265l5 -13M357 265l8 -8M199 263l-3 -10M201 263l-2 -9M203 263l2 -15M205 263l3 -7M207 263l7 -11M214 274l-5 -10M216 274l0 -13M218 274l0 -12M220 274l3 -9M222 274l8 -9M468 271l-5 -10M470 271l-2 -9M472 271l3 -12M474 271l3 -12M476 271l8 -11M491 270l-4 -9M493 270l0 -13M495 270l2 -16M497 270l4 -11M499 270l8 -8M63 265l-4 -12M65 265l-2 -15M67 265l1 -13M69 265l4 -9M71 265l9 -8M155 265l-6 -7M157 265l-2 -8M159 265l1 -10M161 265l5 -11M163 265l7 -13M422 268l-5 -9M424 268l-2 -14M426 268l2 -14M428 268l6 -15M430 268l9 -14M54 266l-6 -8M56 266l-2 -7M58 266l2 -13M60 266l3 -16M62 266l7 -11M453 264l-5 -10M455 264l-3 -15M457 264l1 -13M459 264l4 -15M461 264l9 -15M499 275l-4 -7M501 275l-1 -15M503 275l0 -10M505 275l4 -13M507 275l8 -14"/>
  <svg class="c" x="330" y="123" width="139" height="140"><use href="#graze"/></svg></svg>`,
  quiet: html`<svg viewBox="0 0 600 300"><defs>${PARTS}${RESTING}${CALF}<linearGradient id="fg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="150"><stop stop-color="#000"/><stop offset=".72" stop-color="#ddd"/><stop offset="1" stop-color="#777"/></linearGradient><mask id="fade" maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="700"><path fill="url(#fg)" d="M0 0h1600v700H0z"/></mask></defs>
  <path fill="var(--s0)" d="M0 0h600v300H0z"/>
  <path fill="var(--star, #e9ecff)" d="M213 150h1.5v1.5h-1.5zM6 33h1.5v1.5h-1.5zM398 69h1.5v1.5h-1.5zM248 46h1.5v1.5h-1.5zM2 44h1.5v1.5h-1.5zM250 89h1.5v1.5h-1.5zM567 15h1.5v1.5h-1.5zM50 108h1.5v1.5h-1.5zM173 90h1.5v1.5h-1.5zM146 87h1.5v1.5h-1.5zM153 103h3v3h-3zM573 130h1.5v1.5h-1.5zM386 102h1.5v1.5h-1.5zM257 111h1.5v1.5h-1.5zM392 115h1.5v1.5h-1.5zM256 29h1.5v1.5h-1.5zM594 46h1.5v1.5h-1.5zM310 22h1.5v1.5h-1.5zM269 93h1.5v1.5h-1.5zM87 5h3v3h-3zM254 73h1.5v1.5h-1.5zM591 78h1.5v1.5h-1.5zM17 70h1.5v1.5h-1.5zM148 23h1.5v1.5h-1.5zM375 80h1.5v1.5h-1.5zM363 94h1.5v1.5h-1.5zM418 13h1.5v1.5h-1.5zM368 72h1.5v1.5h-1.5zM580 30h1.5v1.5h-1.5zM509 119h1.5v1.5h-1.5zM459 93h1.5v1.5h-1.5zM73 146h1.5v1.5h-1.5zM538 26h1.5v1.5h-1.5zM73 66h1.5v1.5h-1.5zM340 121h1.5v1.5h-1.5zM183 59h1.5v1.5h-1.5z"/>
  <g fill="none" stroke-width="2.6" mask="url(#fade)"><path stroke="var(--a1, #1fe6b0)" d="M360 120v-44M376 116v-68M392 114v-75M400 113v-75M408 109v-85M416 111v-80M424 108v-81M432 109v-78M440 111v-78M448 113v-86M456 115v-86M464 117v-97M472 115v-98M480 122v-111M488 124v-106M496 124v-100M504 130v-98M512 133v-80M520 136v-74M528 140v-57M536 141v-54M544 144v-45M552 148v-41M560 150v-36M568 151v-32M576 150v-21M584 149v-14"/>
  <path stroke="var(--a2, #18c8c8)" d="M304 127v-46M320 130v-37M336 126v-32M344 121v-28M368 120v-54M384 118v-71"/>
  <path stroke="var(--a3, #3b8cff)" d="M16 154v-19M32 155v-35M48 155v-53M256 130v-14M288 131v-43M296 131v-44M312 127v-36M328 127v-34M352 120v-37"/>
  <path stroke="var(--a4, #8a5cff)" d="M8 148v-8M24 154v-27M40 159v-42M56 161v-54M64 161v-57M72 160v-67M80 158v-81M88 154v-88M96 152v-88M104 154v-95M112 152v-96M120 147v-100M128 144v-85M136 143v-78M144 142v-64M152 139v-57M160 138v-49M168 134v-53M176 132v-48M184 132v-54M192 126v-52M200 127v-61M208 124v-53M216 128v-47M224 127v-39M232 125v-36M240 124v-25M248 129v-17M264 127v-20M272 128v-20M280 130v-31"/></g>
  <path fill="var(--s1)" d="M0 196h600v400H0zM0 180h600v7H0zM0 162h600v4H0z"/>
  <path fill="var(--r2)" d="M0,215L60,231 149,207 187,202 274,215 319,201 391,217 444,195 522,214 600,210V300H0Z"/>
  <path fill="var(--k)" opacity="0.75" d="M147 210l13 20l-8 -11zM154 213l7 8l-3 -4zM161 216l10 13l-5 -7zM168 219l7 8l-3 -4zM185 205l8 10l-4 -6zM192 209l8 11l-4 -6zM199 213l11 15l-6 -8zM206 217l11 16l-6 -8zM317 204l10 15l-6 -8zM324 208l7 7l-3 -4zM331 213l8 10l-4 -5zM442 198l12 19l-8 -10zM449 202l13 20l-8 -11zM456 207l13 19l-8 -10zM463 212l12 18l-7 -10z"/>
  <path fill="var(--bg-0)" d="M-9 262 130 254 300 260 470 250 609 258V310H-9Z"/>
  <svg class="c" x="210" y="95" width="147" height="170"><use href="#lie"/></svg><svg class="c" x="150" y="189" width="67" height="78"><use href="#calf"/></svg></svg>`,
  search: html`<svg viewBox="0 0 600 300"><defs>${PARTS}${BULL}${COW}</defs>
  <path fill="var(--s0)" d="M0 0h600v300H0z"/>
  <path fill="var(--r1)" d="M0,118L86,95 141,113 189,139 248,131 314,143 387,121 457,67 545,121 600,98V300H0Z"/>
  <path fill="var(--k)" opacity="0.55" d="M84 98l12 19l-8 -10zM91 103l10 14l-6 -8zM139 116l14 22l-9 -12zM146 122l16 26l-10 -14zM153 129l11 15l-6 -8zM160 135l16 27l-11 -14zM167 142l16 26l-10 -14zM246 134l18 30l-12 -16zM253 138l18 30l-12 -16zM385 126l16 26l-10 -14zM392 127l14 21l-9 -12zM399 130l18 31l-12 -17zM406 133l19 32l-13 -17zM455 70l13 21l-8 -11zM462 76l8 11l-4 -6zM469 83l10 14l-6 -8zM476 91l8 11l-4 -6zM483 98l10 13l-5 -7z"/>
  <svg class="c" x="250" y="88" width="164" height="190"><use href="#walk"/></svg><svg class="c" x="120" y="133" width="129" height="150"><use href="#cow"/></svg><path fill="var(--s1)" d="M0 168C60 150 110 176 180 164S300 150 370 166 500 152 600 170V300H0Z"/>
  <path fill="var(--bg-0)" d="M0 204C80 188 150 214 240 200S420 190 480 206 560 198 600 204V300H0Z"/>
  <path fill="none" stroke="var(--s1)" stroke-width="5" stroke-linecap="round" d="M60 232h150M250 224h90M380 240h140M120 258h230M410 266h70"/></svg>`,
  lost: html`<svg viewBox="0 0 600 300"><defs>${PARTS}${CALF}<symbol id="hoof" viewBox="0 0 24 28" overflow="visible"><path d="M10.6 2C4 3 .6 9 1.6 15c.7 4 3.4 6.6 5.6 6 2.6-.8 1.6-4.6 2.2-8.2C9.9 9 12 6 10.6 2ZM13.4 2C20 3 23.4 9 22.4 15c-.7 4-3.4 6.6-5.6 6-2.6-.8-1.6-4.6-2.2-8.2C14.1 9 12 6 13.4 2Z"/><ellipse cx="6.5" cy="25.5" rx="2" ry="1.5"/><ellipse cx="17.5" cy="25.5" rx="2" ry="1.5"/></symbol></defs>
  <path fill="var(--s0)" d="M0 0h600v300H0z"/>
  <path fill="var(--s1)" d="M0 120h600v400H0zM0 104h600v7H0zM0 86h600v4H0z"/>
  <path fill="var(--r1)" d="M0,126L87,126 132,136 193,120 270,131 319,128 399,126 453,108 557,136 600,113V300H0Z"/>
  <path fill="var(--k)" opacity="0.55" d="M85 129l11 15l-6 -8zM92 133l12 17l-7 -9zM99 138l12 17l-7 -9zM106 142l7 8l-3 -4zM191 123l12 17l-7 -9zM198 127l13 19l-8 -10zM205 131l13 19l-8 -11zM212 135l14 22l-9 -12zM317 131l9 11l-4 -6zM324 134l10 14l-6 -8zM397 130l9 13l-5 -7zM404 132l13 21l-8 -11zM451 111l14 22l-9 -12zM458 115l13 20l-8 -11zM465 120l8 9l-4 -5zM472 125l10 15l-6 -8zM479 130l8 11l-4 -6z"/>
  <path fill="var(--bg-0)" d="M-9 176 140 168 330 174 609 166V310H-9Z"/>
  <g fill="var(--fg-muted)" color="var(--fg-muted)"><g transform="translate(40 282) rotate(64) translate(-32.5 -13)"><svg width="26" height="30"><use href="#hoof"/></svg></g>
  <g transform="translate(98 262) rotate(70) translate(9.1 -13)"><svg width="26" height="30"><use href="#hoof"/></svg></g>
  <g transform="translate(156 250) rotate(76) translate(-32.5 -13)"><svg width="26" height="30"><use href="#hoof"/></svg></g>
  <g transform="translate(214 244) rotate(84) translate(9.1 -13)"><svg width="26" height="30"><use href="#hoof"/></svg></g>
  <g transform="translate(272 242) rotate(92) translate(-32.5 -13)"><svg width="26" height="30"><use href="#hoof"/></svg></g>
  <g transform="translate(330 246) rotate(98) translate(9.1 -13)"><svg width="26" height="30"><use href="#hoof"/></svg></g></g>
  <g transform="scale(-1 1)"><svg class="c" x="-589.7" y="141" width="90" height="104"><use href="#calf"/></svg></g></svg>`,
  end: html`<svg viewBox="0 0 600 300"><defs>${PARTS}${RESTING}${CALF}<linearGradient id="fg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="150"><stop stop-color="#000"/><stop offset=".72" stop-color="#ddd"/><stop offset="1" stop-color="#777"/></linearGradient><mask id="fade" maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="700"><path fill="url(#fg)" d="M0 0h1600v700H0z"/></mask></defs>
  <path fill="var(--s0)" d="M0 0h600v300H0z"/>
  <path fill="var(--star, #e9ecff)" d="M540 53h1.5v1.5h-1.5zM577 67h1.5v1.5h-1.5zM374 49h1.5v1.5h-1.5zM501 84h1.5v1.5h-1.5zM25 65h1.5v1.5h-1.5zM393 142h1.5v1.5h-1.5zM331 168h1.5v1.5h-1.5zM399 125h3v3h-3zM534 43h1.5v1.5h-1.5zM489 25h1.5v1.5h-1.5zM400 97h1.5v1.5h-1.5zM428 45h1.5v1.5h-1.5zM279 69h1.5v1.5h-1.5zM335 26h1.5v1.5h-1.5zM412 120h1.5v1.5h-1.5zM296 129h1.5v1.5h-1.5zM223 1h3v3h-3zM227 91h1.5v1.5h-1.5zM505 111h1.5v1.5h-1.5zM576 93h3v3h-3zM228 148h1.5v1.5h-1.5zM303 126h1.5v1.5h-1.5zM68 21h1.5v1.5h-1.5zM146 115h1.5v1.5h-1.5zM25 149h3v3h-3zM387 131h1.5v1.5h-1.5zM169 129h1.5v1.5h-1.5zM70 88h1.5v1.5h-1.5zM16 23h1.5v1.5h-1.5zM266 104h1.5v1.5h-1.5zM388 74h1.5v1.5h-1.5zM239 160h1.5v1.5h-1.5zM7 4h1.5v1.5h-1.5zM8 98h1.5v1.5h-1.5zM574 75h1.5v1.5h-1.5zM228 52h1.5v1.5h-1.5zM84 121h1.5v1.5h-1.5zM12 81h1.5v1.5h-1.5zM177 160h1.5v1.5h-1.5zM148 144h3v3h-3zM578 22h1.5v1.5h-1.5zM29 165h3v3h-3zM121 21h1.5v1.5h-1.5zM52 108h1.5v1.5h-1.5zM377 35h1.5v1.5h-1.5zM81 113h1.5v1.5h-1.5zM250 12h1.5v1.5h-1.5zM478 158h1.5v1.5h-1.5zM560 157h1.5v1.5h-1.5zM326 90h1.5v1.5h-1.5z"/>
  <g fill="none" stroke-width="2.6" mask="url(#fade)"><path stroke="var(--a1, #1fe6b0)" d="M368 108v-50M392 102v-69M416 98v-75M424 98v-65M432 102v-65M440 104v-72M448 104v-71M456 103v-76M464 104v-82M472 110v-95M480 112v-101M488 110v-97M496 114v-95M504 120v-83M512 123v-79M520 123v-69M528 125v-55M536 131v-53M544 131v-42M552 133v-40M560 136v-36M568 136v-28M576 138v-18M584 139v-11"/>
  <path stroke="var(--a2, #18c8c8)" d="M320 115v-36M344 112v-33M352 110v-40M360 107v-39M376 106v-58M384 106v-65M400 103v-71M408 103v-76"/>
  <path stroke="var(--a3, #3b8cff)" d="M8 138v-8M16 144v-15M24 143v-24M32 148v-35M248 115v-20M256 119v-18M264 117v-18M272 121v-20M280 119v-29M288 121v-37M296 117v-36M304 120v-42M312 117v-42M328 117v-27M336 114v-29"/>
  <path stroke="var(--a4, #8a5cff)" d="M40 145v-42M48 149v-43M56 151v-49M64 148v-55M72 151v-62M80 150v-67M88 146v-82M96 144v-81M104 145v-88M112 141v-92M120 140v-88M128 138v-78M136 133v-76M144 128v-63M152 126v-59M160 125v-46M168 122v-43M176 123v-42M184 120v-46M192 117v-55M200 115v-47M208 116v-49M216 113v-49M224 115v-35M232 115v-32M240 114v-29"/></g>
  <path fill="var(--s1)" d="M0 190h600v400H0zM0 174h600v7H0zM0 156h600v4H0z"/><circle cx="470" cy="80" r="20" fill="var(--orb)"/>
  <path fill="var(--r2)" d="M0,214L85,193 121,226 195,200 272,212 335,224 400,218 445,197 518,219 600,224V300H0Z"/>
  <path fill="var(--k)" opacity="0.75" d="M83 196l11 17l-7 -9zM90 204l15 24l-10 -13zM97 213l7 8l-3 -4zM193 203l13 20l-8 -11zM200 207l9 11l-5 -6zM207 211l14 22l-9 -12zM214 215l9 12l-5 -6zM270 215l14 21l-8 -11zM277 219l8 10l-4 -5zM284 223l13 21l-8 -11zM291 228l12 19l-7 -10zM398 222l10 13l-5 -7zM405 224l13 19l-8 -10zM412 227l9 12l-5 -6zM419 230l12 19l-8 -10zM443 200l10 14l-6 -8zM450 205l14 22l-9 -12zM457 210l11 17l-7 -9zM516 222l15 23l-9 -13zM523 225l12 19l-8 -10z"/>
  <path fill="var(--bg-0)" d="M-9 262 130 254 300 260 470 250 609 258V310H-9Z"/>
  <svg class="c" x="90" y="135" width="112" height="130"><use href="#lie"/></svg><svg class="c" x="240" y="109" width="136" height="158"><use href="#lie"/></svg><svg class="c" x="400" y="192" width="64" height="74"><use href="#calf"/></svg><svg class="c" x="440" y="151" width="97" height="112"><use href="#lie"/></svg></svg>`,
}
