import { html, svg } from 'lit'
import { CALF, COW, GRAZING, PARTS } from './_animal-art.js'

/** Two copies on each side for wide windows: mirrored, then plain, so that every line goes on without a step. Each layer of the land sticks out more than the one below it, which would shine through the cut. */
const sides = (id: 'land' | 'stars') => ['matrix(-1 0 0 1 0 0)', 'matrix(-1 0 0 1 3200 0)', 'translate(-3200)', 'translate(3200)']
  .map((move) => svg`<use class=${id} href=${`#${id}`} transform=${move}/>`)

/** Where the neck is cut: `b` keeps the body, `h` the head. The two overlap in one flat color, so no line shows. The calf (`k`) is smaller. */
const CUTS = svg`<clipPath id="cb"><path d="M0-80H118L134 52 146 92V170H0z"/></clipPath><clipPath id="ch"><path d="M112 40L128-10H230V80L150 78 138 96 118 90z"/></clipPath>
  <clipPath id="kb"><path d="M0-80H116L132 60 142 82V170H0z"/></clipPath><clipPath id="kh"><path d="M112 50L126 10H220V80L146 74 134 90 116 84z"/></clipPath>`

/** The animals of _animal-art.ts that can look up: the same drawings, with the head in groups that turn at the neck. */
const grown = (ant: string, back: number, flank: unknown) => svg`<g class="far"><g class="l3"><use href="#lf" x="6"/></g><g class="l4"><use href="#lh" x="8"/></g></g>
    <g class="head"><use href=${ant} class="antb" x=${back} y="2"/></g>
    <g class="l1"><use href="#lh"/></g><g class="l2"><use href="#lf"/></g>
    <path class="tail" d="M31 66C24 61 18 65 18 73 23 78 28 78 32 76Z"/>
    <g clip-path="url(#cb)"><use href="#bod"/></g><g class="head"><g clip-path="url(#ch)"><use href="#bod"/></g></g>
    <use href="#mane" class="mane"/>${flank}
    <g class="head"><use href="#ear"/><use href=${ant} class="antf"/><circle class="eye" cx="157" cy="46" r="2"/></g>`
const bull = grown('#ant', 9, svg`<path class="flank" d="M40 88C58 95 84 97 108 90 100 101 78 104 63 99 53 102 44 98 40 88Z"/>`)
const cow = grown('#sant', 8, null)
const calf = svg`<g class="far"><g class="l3"><use href="#lf" x="4"/></g><g class="l4"><use href="#lh" x="10"/></g></g>
    <g class="l1"><use href="#lh" x="4"/></g><g class="l2"><use href="#lf" x="-2"/></g>
    <g clip-path="url(#kb)"><use href="#kbod"/></g>
    <g class="head"><g clip-path="url(#kh)"><use href="#kbod"/></g><use href="#ear" y="4"/><circle class="eye" cx="153" cy="50" r="2.4"/></g>
    <path class="tail" d="M35 70C28 64 22 68 22 76 27 80 32 80 36 78Z"/>`

/** The birds of the day, as they fly over. */
export const BIRDS = html`<svg class="birds" viewBox="-96 -40 108 80" width="108" height="80"><path d="M-9-5Q-4-6 0 0Q4-6 9-5M-35-18Q-30-19-26-13Q-22-19-17-18M-37 7Q-32 6-28 12Q-24 6-19 7M-63-32Q-58-33-54-27Q-50-33-45-32M-66 19Q-61 18-57 24Q-53 18-48 19M-92 32Q-87 31-83 37Q-79 31-74 32"/></svg>`

/** The scene of the front page: a herd on a ridge. Drawn by <caribou-ridge>. */
export const RIDGE = html`<svg viewBox="0 0 1600 700" preserveAspectRatio="xMidYMax slice"><defs>${PARTS}${COW}${GRAZING}${CALF}${CUTS}<linearGradient id="fg" gradientUnits="userSpaceOnUse" x1="0" y1="20" x2="0" y2="330"><stop stop-color="#000"/><stop offset=".72" stop-color="#ddd"/><stop offset="1" stop-color="#777"/></linearGradient><mask id="fade" maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="700"><path fill="url(#fg)" d="M0 0h1600v700H0z"/></mask></defs>
  <path fill="var(--s0)" d="M0 0h1600v700H0z"/>
  <g id="stars"><path fill="var(--star, #e9ecff)" d="M308 196h1.5v1.5h-1.5zM736 18h1.5v1.5h-1.5zM303 18h1.5v1.5h-1.5zM146 140h1.5v1.5h-1.5zM847 137h1.5v1.5h-1.5zM1210 112h1.5v1.5h-1.5zM32 49h1.5v1.5h-1.5zM1411 92h1.5v1.5h-1.5zM856 185h3v3h-3zM842 233h1.5v1.5h-1.5zM730 40h1.5v1.5h-1.5zM989 315h1.5v1.5h-1.5zM464 316h1.5v1.5h-1.5zM580 143h1.5v1.5h-1.5zM1566 259h1.5v1.5h-1.5zM1053 42h1.5v1.5h-1.5zM927 4h1.5v1.5h-1.5zM770 301h1.5v1.5h-1.5zM647 134h1.5v1.5h-1.5zM281 228h1.5v1.5h-1.5zM973 84h1.5v1.5h-1.5zM1377 244h1.5v1.5h-1.5zM889 217h1.5v1.5h-1.5zM428 232h1.5v1.5h-1.5zM887 333h1.5v1.5h-1.5zM508 291h1.5v1.5h-1.5zM1555 215h1.5v1.5h-1.5zM1342 239h1.5v1.5h-1.5zM1416 197h1.5v1.5h-1.5zM256 62h1.5v1.5h-1.5zM34 101h3v3h-3zM1367 75h1.5v1.5h-1.5zM181 131h3v3h-3zM1151 209h1.5v1.5h-1.5zM698 126h1.5v1.5h-1.5zM1540 172h1.5v1.5h-1.5zM141 165h1.5v1.5h-1.5zM69 210h1.5v1.5h-1.5zM102 11h1.5v1.5h-1.5zM206 43h1.5v1.5h-1.5zM1436 12h1.5v1.5h-1.5zM1314 164h1.5v1.5h-1.5zM375 178h1.5v1.5h-1.5zM645 265h1.5v1.5h-1.5zM1002 122h1.5v1.5h-1.5zM267 8h1.5v1.5h-1.5zM146 54h1.5v1.5h-1.5zM612 75h1.5v1.5h-1.5zM1142 135h1.5v1.5h-1.5zM1491 129h1.5v1.5h-1.5zM1083 140h3v3h-3zM1313 264h1.5v1.5h-1.5zM1573 322h1.5v1.5h-1.5zM991 117h3v3h-3zM535 199h1.5v1.5h-1.5zM1485 289h3v3h-3zM615 132h1.5v1.5h-1.5zM1036 169h1.5v1.5h-1.5zM1241 154h1.5v1.5h-1.5zM1083 0h1.5v1.5h-1.5zM1069 27h1.5v1.5h-1.5zM1253 33h1.5v1.5h-1.5zM1367 6h1.5v1.5h-1.5zM1148 202h3v3h-3zM695 247h1.5v1.5h-1.5zM1236 181h3v3h-3zM32 309h1.5v1.5h-1.5zM228 228h1.5v1.5h-1.5zM1526 38h1.5v1.5h-1.5zM866 5h1.5v1.5h-1.5zM1501 307h1.5v1.5h-1.5zM954 91h1.5v1.5h-1.5zM186 202h1.5v1.5h-1.5zM1438 30h1.5v1.5h-1.5zM1320 126h1.5v1.5h-1.5zM1530 41h1.5v1.5h-1.5zM146 289h1.5v1.5h-1.5zM1568 264h3v3h-3zM1008 8h1.5v1.5h-1.5zM716 174h1.5v1.5h-1.5z"/></g>${sides('stars')}
  <g class="lights" fill="none" stroke-width="2.6" mask="url(#fade)">
  <g class="b" style="--k:47"><path class="a2" d="M705 343v-8M715 346v-29"/><path class="a3" d="M710 344v-18"/></g>
  <g class="b" style="--k:48"><path class="a2" d="M720 349v-41M725 348v-48M730 349v-62"/></g>
  <g class="b" style="--k:49"><path class="a3" d="M735 352v-68M745 355v-90"/><path class="a2" d="M740 349v-80"/></g>
  <g class="b" style="--k:50"><path class="a3" d="M750 353v-99M755 354v-111M760 355v-113"/></g>
  <g class="b" style="--k:51"><path class="a3" d="M765 354v-121M770 359v-127"/><path class="a2" d="M775 358v-145"/></g>
  <g class="b" style="--k:52"><path class="a3" d="M780 354v-151M785 360v-158M790 359v-157"/></g>
  <g class="b" style="--k:53"><path class="a3" d="M795 358v-170M800 359v-161M805 357v-177"/></g>
  <g class="b" style="--k:54"><path class="a3" d="M810 356v-197M815 358v-198M820 354v-220"/></g>
  <g class="b" style="--k:55"><path class="a3" d="M825 354v-238M830 350v-218M835 355v-243"/></g>
  <g class="b" style="--k:56"><path class="a3" d="M840 350v-239M845 351v-246M850 348v-247"/></g>
  <g class="b" style="--k:57"><path class="a3" d="M855 347v-258M860 345v-255M865 346v-260"/></g>
  <g class="b" style="--k:58"><path class="a3" d="M870 345v-260M875 341v-254M880 338v-264"/></g>
  <g class="b" style="--k:59"><path class="a3" d="M885 340v-238M890 340v-248M895 336v-225"/></g>
  <g class="b" style="--k:60"><path class="a3" d="M900 334v-214M905 330v-196M910 331v-213"/></g>
  <g class="b" style="--k:61"><path class="a3" d="M915 330v-202M920 324v-169M925 325v-158"/></g>
  <g class="b" style="--k:62"><path class="a3" d="M930 325v-176M935 323v-168M940 321v-150"/></g>
  <g class="b" style="--k:63"><path class="a3" d="M945 319v-149M950 318v-131M955 316v-133"/></g>
  <g class="b" style="--k:64"><path class="a3" d="M960 315v-159M965 308v-154M970 311v-154"/></g>
  <g class="b" style="--k:65"><path class="a3" d="M975 310v-135M980 306v-137M985 302v-163"/></g>
  <g class="b" style="--k:66"><path class="a3" d="M990 303v-143M995 303v-173M1000 299v-163"/></g>
  <g class="b" style="--k:67"><path class="a3" d="M1005 301v-155M1010 297v-135M1015 300v-154"/></g>
  <g class="b" style="--k:68"><path class="a3" d="M1020 293v-123M1025 292v-126M1030 296v-124"/></g>
  <g class="b" style="--k:69"><path class="a3" d="M1035 292v-125M1040 292v-120M1045 290v-102"/></g>
  <g class="b" style="--k:70"><path class="a3" d="M1050 293v-71M1055 290v-89M1060 292v-71"/></g>
  <g class="b" style="--k:71"><path class="a3" d="M1065 287v-80M1070 287v-47M1075 290v-47"/></g>
  <g class="b" style="--k:72"><path class="a3" d="M1080 286v-51M1085 289v-57M1090 287v-45"/></g>
  <g class="b" style="--k:73"><path class="a3" d="M1095 282v-66M1105 285v-76"/><path class="a2" d="M1100 283v-66"/></g>
  <g class="b" style="--k:74"><path class="a3" d="M1110 283v-56M1120 280v-83"/><path class="a2" d="M1115 280v-62"/></g>
  <g class="b" style="--k:75"><path class="a2" d="M1125 278v-108M1130 282v-97M1135 281v-106"/></g>
  <g class="b" style="--k:76"><path class="a2" d="M1140 281v-119M1145 278v-120M1150 280v-99"/></g>
  <g class="b" style="--k:77"><path class="a2" d="M1155 277v-117M1160 279v-97M1165 277v-128"/></g>
  <g class="b" style="--k:78"><path class="a1" d="M1170 277v-95M1180 271v-117"/><path class="a2" d="M1175 275v-116"/></g>
  <g class="b" style="--k:79"><path class="a1" d="M1185 273v-112M1195 273v-95"/><path class="a2" d="M1190 272v-87"/></g>
  <g class="b" style="--k:80"><path class="a2" d="M1200 270v-95"/><path class="a1" d="M1205 271v-95M1210 271v-83"/></g>
  <g class="b" style="--k:81"><path class="a1" d="M1215 268v-94M1220 263v-105"/><path class="a2" d="M1225 264v-92"/></g>
  <g class="b" style="--k:82"><path class="a1" d="M1230 265v-123M1235 262v-113"/><path class="a0" d="M1240 263v-122"/></g>
  <g class="b" style="--k:83"><path class="a1" d="M1245 264v-140M1250 258v-160M1255 263v-165"/></g>
  <g class="b" style="--k:84"><path class="a1" d="M1260 259v-176M1265 261v-183M1270 260v-201"/></g>
  <g class="b" style="--k:85"><path class="a1" d="M1275 259v-187M1280 259v-217"/><path class="a0" d="M1285 258v-228"/></g>
  <g class="b" style="--k:86"><path class="a0" d="M1290 257v-208"/><path class="a1" d="M1295 256v-234M1300 255v-238"/></g>
  <g class="b" style="--k:87"><path class="a0" d="M1305 255v-223M1310 257v-232M1315 255v-230"/></g>
  <g class="b" style="--k:88"><path class="a0" d="M1320 254v-213M1325 257v-193M1330 253v-224"/></g>
  <g class="b" style="--k:89"><path class="a0" d="M1335 256v-212M1340 256v-201M1345 256v-221"/></g>
  <g class="b" style="--k:90"><path class="a0" d="M1350 260v-196M1355 257v-210M1360 260v-211"/></g>
  <g class="b" style="--k:91"><path class="a0" d="M1365 263v-200M1370 264v-218M1375 264v-227"/></g>
  <g class="b" style="--k:92"><path class="a0" d="M1380 266v-248M1385 264v-243M1390 264v-242"/></g>
  <g class="b" style="--k:93"><path class="a0" d="M1395 266v-272M1400 270v-281M1405 272v-287"/></g>
  <g class="b" style="--k:94"><path class="a0" d="M1410 273v-273M1415 274v-298M1420 278v-302"/></g>
  <g class="b" style="--k:95"><path class="a0" d="M1425 277v-275M1430 280v-292M1435 285v-300"/></g>
  <g class="b" style="--k:96"><path class="a0" d="M1440 286v-282M1445 288v-271M1450 293v-283"/></g>
  <g class="b" style="--k:97"><path class="a0" d="M1455 290v-253M1460 297v-264M1465 296v-258"/></g>
  <g class="b" style="--k:98"><path class="a0" d="M1470 301v-214M1475 304v-227M1480 306v-190"/></g>
  <g class="b" style="--k:99"><path class="a0" d="M1485 307v-186M1490 306v-175M1495 309v-156"/></g>
  <g class="b" style="--k:100"><path class="a0" d="M1500 312v-148M1505 316v-137M1510 313v-136"/></g>
  <g class="b" style="--k:101"><path class="a0" d="M1515 316v-139M1520 316v-127M1525 321v-114"/></g>
  <g class="b" style="--k:102"><path class="a0" d="M1530 321v-109M1535 323v-111M1540 323v-101"/></g>
  <g class="b" style="--k:103"><path class="a0" d="M1545 328v-94M1550 332v-81M1555 329v-77"/></g>
  <g class="b" style="--k:104"><path class="a0" d="M1560 332v-66M1565 333v-61M1570 331v-45"/></g>
  <g class="b" style="--k:105"><path class="a0" d="M1575 335v-37M1580 335v-27M1585 333v-20"/></g>
  <g class="b" style="--k:106"><path class="a0" d="M1590 335v-13M1595 340v-7"/></g></g>
  <path fill="var(--s1)" d="M-3200 420h8000v400H-3200zM-3200 404h8000v7H-3200zM-3200 386h8000v4H-3200z"/>
  <circle class="moon" cx="1010" cy="432" r="46" fill="var(--orb)"/>
  <g id="land" class="land"><path fill="var(--r1)" d="M-2 427L0 427 63,384 125,446 199,451 298,413 367,425 441,439 529,446 586,419 677,364 713,409 808,410 882,441 965,434 1034,446 1105,447 1186,417 1237,427 1286,438 1370,426 1435,450 1528,375 1600 434H1602V700H-2Z"/>
  <path fill="var(--k)" opacity="0.55" d="M61 387l13 20l-8 -11zM68 395l22 38l-15 -20zM75 405l20 33l-13 -18zM123 449l18 31l-12 -17zM130 452l15 24l-10 -13zM137 456l18 30l-12 -16zM296 416l26 45l-18 -25zM303 420l21 35l-14 -19zM310 424l17 28l-11 -15zM365 428l12 18l-7 -10zM372 432l26 46l-19 -25zM379 436l16 27l-11 -15zM386 441l17 28l-11 -15zM393 445l14 23l-9 -12zM439 442l13 19l-8 -10zM446 445l16 25l-10 -14zM453 449l16 26l-10 -14zM460 453l11 16l-6 -8zM467 456l28 49l-20 -27zM584 423l14 22l-9 -12zM591 425l24 43l-17 -23zM598 428l16 26l-10 -14zM605 431l15 24l-10 -13zM675 367l22 38l-15 -21zM682 376l13 20l-8 -11zM711 412l27 48l-19 -26zM718 415l21 36l-14 -19zM725 418l19 32l-13 -17zM806 413l19 32l-13 -17zM813 418l28 50l-20 -27zM820 424l12 17l-7 -9zM963 437l28 50l-20 -27zM970 441l13 20l-8 -11zM1032 449l26 45l-18 -25zM1039 452l12 17l-7 -9zM1046 455l23 40l-16 -22zM1053 458l22 39l-15 -21zM1184 420l19 32l-13 -17zM1191 424l11 16l-6 -9zM1198 428l14 22l-9 -12zM1205 433l22 38l-15 -21zM1235 430l28 50l-20 -27zM1242 434l26 46l-18 -25zM1249 439l25 43l-17 -23zM1256 443l16 25l-10 -14zM1368 429l11 15l-6 -8zM1375 434l23 40l-16 -21zM1382 439l18 30l-12 -16zM1389 445l27 48l-19 -26zM1526 378l19 32l-13 -17zM1533 385l23 39l-16 -21zM1540 394l14 22l-9 -12z"/>
  <path fill="var(--r2)" d="M-4 497L0 497 85,494 175,508 295,453 326,494 473,502 516,507 599,503 739,490 806,445 873,501 952,521 1037,516 1176,455 1226,510 1317,512 1426,494 1502,442 1600 503H1604V700H-4Z"/>
  <path fill="var(--k)" opacity="0.6" d="M83 497l16 27l-11 -14zM90 501l23 40l-16 -22zM97 505l15 23l-9 -13zM293 456l17 27l-11 -15zM300 466l17 28l-11 -15zM307 478l19 33l-13 -18zM314 490l11 17l-7 -9zM324 497l15 25l-10 -13zM331 500l15 24l-10 -13zM338 504l12 18l-7 -10zM345 507l10 15l-6 -8zM471 505l14 23l-9 -12zM478 509l18 31l-12 -17zM485 512l20 34l-14 -19zM492 516l22 38l-15 -20zM499 520l14 21l-8 -12zM597 506l11 16l-6 -9zM604 509l11 17l-7 -9zM611 512l11 16l-6 -9zM737 494l22 38l-15 -21zM744 496l20 34l-14 -19zM804 448l16 27l-11 -15zM811 455l19 31l-12 -17zM818 464l16 27l-11 -14zM871 504l17 28l-11 -15zM878 508l9 13l-5 -7zM885 513l22 38l-15 -21zM1035 520l15 25l-10 -13zM1042 522l12 18l-7 -10zM1049 525l21 36l-14 -19zM1056 528l10 14l-6 -8zM1063 531l17 29l-12 -16zM1174 458l11 15l-6 -8zM1181 467l19 32l-13 -17zM1188 477l14 22l-9 -12zM1195 488l15 24l-9 -13zM1224 513l21 36l-14 -19zM1231 516l15 25l-10 -13zM1238 519l18 30l-12 -16zM1245 522l21 37l-15 -20zM1424 498l10 14l-6 -8zM1431 500l23 40l-16 -22zM1500 445l20 35l-14 -19zM1507 451l20 34l-14 -19z"/>
  <path fill="var(--r3)" d="M-6 574L0 574 133,552 204,571 326,589 469,583 582,559 686,579 798,561 916,580 1022,574 1112,578 1218,540 1400,582 1478,553 1600 572H1606V700H-6Z"/>
  <path fill="var(--k)" opacity="0.75" d="M131 555l10 14l-6 -8zM138 559l13 20l-8 -11zM202 574l12 18l-7 -10zM209 578l8 11l-4 -6zM216 582l10 13l-5 -7zM467 586l13 20l-8 -11zM474 589l13 20l-8 -11zM580 562l8 11l-4 -6zM587 566l9 12l-5 -7zM594 570l13 19l-8 -11zM796 564l9 13l-5 -7zM803 568l11 17l-7 -9zM1020 577l10 14l-6 -8zM1027 580l10 13l-5 -7zM1034 584l7 7l-3 -4zM1041 587l12 19l-8 -10zM1216 543l8 11l-4 -6zM1223 547l11 16l-6 -9zM1230 552l13 20l-8 -11zM1237 556l11 16l-6 -9zM1476 556l7 8l-3 -4zM1483 560l8 10l-4 -5zM1490 564l10 15l-6 -8zM1497 568l13 20l-8 -11z"/>
  <path fill="var(--bg-0)" d="M-8 652L0 652 180 640 420 650 700 634 980 646 1240 632 1600 648H1608V700H-8Z"/>
  <path fill="none" stroke="var(--k)" stroke-width="1.8" stroke-linecap="round" d="M678 661l-5 -9M680 661l-2 -8M682 661l2 -10M684 661l3 -11M686 661l9 -9M1384 663l-4 -8M1386 663l-3 -11M1388 663l2 -10M1390 663l5 -15M1392 663l7 -10M619 657l-4 -15M621 657l-2 -12M623 657l3 -14M625 657l6 -11M627 657l6 -15M670 657l-4 -15M672 657l-1 -10M674 657l2 -13M676 657l6 -15M678 657l7 -9M1544 662l-4 -12M1546 662l-2 -10M1548 662l0 -14M1550 662l6 -9M1552 662l7 -8M937 652l-6 -11M939 652l-3 -13M941 652l3 -9M943 652l5 -13M945 652l8 -8M537 651l-3 -10M539 651l-2 -9M541 651l2 -15M543 651l3 -7M545 651l7 -11M576 658l-5 -10M578 658l0 -13M580 658l0 -12M582 658l3 -9M584 658l8 -9M1254 656l-5 -10M1256 656l-2 -9M1258 656l3 -12M1260 656l3 -12M1262 656l8 -11M1317 656l-4 -9M1319 656l0 -13M1321 656l2 -16M1323 656l4 -11M1325 656l8 -8M175 652l-4 -12M177 652l-2 -15M179 652l1 -13M181 652l4 -9M183 652l9 -8M419 652l-6 -7M421 652l-2 -8M423 652l1 -10M425 652l5 -11M427 652l7 -13M1131 654l-5 -9M1133 654l-2 -14M1135 654l2 -14M1137 654l6 -15M1139 654l9 -14M150 653l-6 -8M152 653l-2 -7M154 653l2 -13M156 653l3 -16M158 653l7 -11M1215 652l-5 -10M1217 652l-3 -15M1219 652l1 -13M1221 652l4 -15M1223 652l9 -15M1337 659l-4 -7M1339 659l-1 -15M1341 659l0 -10M1343 659l4 -13M1345 659l8 -14M1000 661l-4 -9M1002 661l-2 -15M1004 661l0 -15M1006 661l6 -12M1008 661l6 -14M99 658l-5 -8M101 658l0 -13M103 658l1 -14M105 658l5 -7M107 658l6 -7M452 653l-5 -10M454 653l0 -10M456 653l2 -7M458 653l4 -15M460 653l7 -8M707 658l-4 -15M709 658l-2 -15M711 658l2 -9M713 658l3 -16M715 658l8 -14M666 656l-5 -14M668 656l-1 -11M670 656l3 -15M672 656l4 -11M674 656l7 -9M497 654l-4 -14M499 654l-2 -8M501 654l2 -12M503 654l4 -15M505 654l7 -15M326 660l-5 -14M328 660l-1 -15M330 660l1 -15M332 660l6 -7M334 660l7 -7M32 660l-4 -15M34 660l-1 -10M36 660l2 -12M38 660l4 -12M40 660l9 -12M1416 655l-4 -14M1418 655l-2 -8M1420 655l2 -9M1422 655l5 -16M1424 655l9 -13M1468 653l-5 -12M1470 653l-2 -7M1472 653l1 -11M1474 653l6 -16M1476 653l8 -15M1585 657l-6 -7M1587 657l0 -12M1589 657l1 -16M1591 657l5 -9M1593 657l8 -10M265 656l-5 -9M267 656l-1 -8M269 656l2 -8M271 656l6 -14M273 656l7 -11M1377 662l-5 -10M1379 662l-2 -12M1381 662l2 -16M1383 662l4 -9M1385 662l7 -16M239 659l-4 -11M241 659l-1 -11M243 659l1 -15M245 659l3 -15M247 659l7 -9M48 661l-5 -8M50 661l0 -11M52 661l3 -12M54 661l5 -7M56 661l7 -12M1160 661l-5 -12M1162 661l-2 -12M1164 661l0 -13M1166 661l3 -13M1168 661l8 -12M1118 651l-6 -11M1120 651l-1 -15M1122 651l1 -13M1124 651l4 -14M1126 651l7 -12M265 660l-4 -16M267 660l-1 -15M269 660l1 -9M271 660l5 -14M273 660l9 -14"/></g>${sides('land')}
  <g class="herd"><svg class="c looker n0" x="1010" y="476" width="152" height="176" viewBox="0 -70 200 232">${bull}</svg>
  <svg class="c looker n1" x="868" y="517" width="119" height="138" viewBox="0 -70 200 232">${cow}</svg>
  <svg class="c looker n2" x="806" y="572" width="72" height="84" viewBox="0 -70 200 232">${calf}</svg>
  <svg class="c looker n3" x="668" y="513" width="121" height="140" viewBox="0 -70 200 232">${cow}</svg>
  <svg class="c looker n4" x="500" y="493" width="143" height="166" viewBox="0 -70 200 232">${bull}</svg>
  <svg class="c" x="372" y="527" width="114" height="132"><use href="#cow"/></svg>
  <svg class="c" x="188" y="525" width="131" height="132"><use href="#graze"/></svg>
  <svg class="c" x="1250" y="519" width="110" height="128"><use href="#cow"/></svg>
  <svg class="c" x="1192" y="573" width="67" height="78"><use href="#calf"/></svg></g></svg>`
