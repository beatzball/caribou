import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ACCENTS, ACCENT_COLORS, DEFAULT_ACCENT, accent, accentFromStorage, accentOf, accentRules, applyAccent,
  currentAccent, setAccent, startAccent, type Accent,
} from '../_accent.js'
import { SPLASH_MARKUP } from '../_splash.js'
import { SIGNIN_FALLBACK_PAGE } from '../../server/lib/signin-complete-page.js'
import { ACCENT_HEAD, ACCENT_SCRIPT } from '../../server/lib/accent-head.js'
import { TOKENS_CSS } from '../../server/lib/tokens-head.generated.js'

type Store = Record<string, string>

// Each case: localStorage, and the color that must be on <html> (`blue`, the
// default, is no attribute). The head script and the client must agree.
const CASES: Array<[string, Store | null, Accent]> = [
  ['nothing stored', {}, 'blue'],
  ['blue', { 'caribou.accent': 'blue' }, 'blue'],
  ['purple', { 'caribou.accent': 'purple' }, 'purple'],
  ['pink', { 'caribou.accent': 'pink' }, 'pink'],
  ['red', { 'caribou.accent': 'red' }, 'red'],
  ['orange', { 'caribou.accent': 'orange' }, 'orange'],
  ['green', { 'caribou.accent': 'green' }, 'green'],
  ['unknown value', { 'caribou.accent': 'teal' }, 'blue'],
  ['empty value', { 'caribou.accent': '' }, 'blue'],
  ['two colors in one value', { 'caribou.accent': 'red green' }, 'blue'],
  ['other case', { 'caribou.accent': 'Purple' }, 'blue'],
  ['JSON, not the plain id', { 'caribou.accent': '"purple"' }, 'blue'],
  ['a color value, not an id', { 'caribou.accent': '#ff0000' }, 'blue'],
  ['an inherited name', { 'caribou.accent': 'constructor' }, 'blue'],
  ['an account is active: still the device value', {
    'caribou.activeUserKey': JSON.stringify('alice@example.social'),
    'caribou.users': JSON.stringify([['alice@example.social', {}]]),
    'caribou.prefs.alice@example.social': JSON.stringify({ accent: 'red' }),
    'caribou.accent': 'green',
  }, 'green'],
  ['storage blocked', null, 'blue'],
]

function storage(store: Store | null): Storage {
  if (!store) {
    return { getItem: () => { throw new DOMException('blocked', 'SecurityError') } } as unknown as Storage
  }
  return { getItem: (k: string) => (k in store ? store[k] : null) } as unknown as Storage
}

const attr = (doc: Document) => doc.documentElement.getAttribute('data-accent')
const expectedAttr = (a: Accent) => (a === 'blue' ? null : a)

// Runs the head script on a document whose parser stopped in the head.
function runHeadScript(local: Store | null, start: string | null = null) {
  const body = ACCENT_HEAD.replace(/^<script>/, '').replace(/<\/script>$/, '')
  const doc = document.implementation.createHTMLDocument('')
  doc.body.remove()
  if (start) doc.documentElement.setAttribute('data-accent', start)
  new Function('localStorage', 'document', body)(storage(local), doc)
  return doc
}

describe('accentFromStorage (client)', () => {
  it.each(CASES)('%s', (_name, local, expected) => {
    expect(accentFromStorage(storage(local))).toBe(expected)
  })
})

describe('ACCENT_HEAD (inline script before first paint)', () => {
  it.each(CASES)('%s', (_name, local, expected) => {
    expect(attr(runHeadScript(local))).toBe(expectedAttr(expected))
  })

  it('removes a stale attribute for the default', () => {
    expect(attr(runHeadScript({}, 'green'))).toBeNull()
  })

  it('is one plain inline script with no closing tag inside', () => {
    expect(ACCENT_HEAD.startsWith('<script>')).toBe(true)
    expect(ACCENT_HEAD.indexOf('</script>')).toBe(ACCENT_HEAD.length - '</script>'.length)
    expect(ACCENT_SCRIPT).not.toContain('\n')
  })

  it('reads nothing but the accent key', () => {
    expect(ACCENT_SCRIPT).not.toMatch(/activeUserKey|caribou\.users|caribou\.prefs|location/)
  })
})

describe('accentOf', () => {
  it('keeps the six colors and turns anything else into the default', () => {
    for (const a of ACCENTS) expect(accentOf(a)).toBe(a)
    for (const v of [null, undefined, 3, {}, 'blue ', 'default']) expect(accentOf(v)).toBe(DEFAULT_ACCENT)
  })

  it('has six colors, blue first and the default', () => {
    expect(ACCENTS).toEqual(['blue', 'purple', 'pink', 'red', 'orange', 'green'])
    expect(DEFAULT_ACCENT).toBe('blue')
  })
})

// ---- The tokens -----------------------------------------------------------

// The custom properties of one tokens.css block, by the block's selector.
function block(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`)
  expect(start, `no block for ${selector}`).toBeGreaterThanOrEqual(0)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  const props: Record<string, string> = {}
  for (const m of body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) props[m[1]!] = m[2]!.trim()
  return props
}

const DARK = block(TOKENS_CSS, ':root,\n[data-theme="dark"]')
// The light block sets only what differs; the rest comes from the dark one.
const LIGHT = { ...DARK, ...block(TOKENS_CSS, '[data-theme="light"]') }
const THEMES = { dark: DARK, light: LIGHT } as const

describe('the accent tokens', () => {
  it('tokens.css holds the same two values per color as ACCENT_COLORS', () => {
    for (const id of ACCENTS) {
      expect(DARK[`--accent-${id}`], id).toBe(ACCENT_COLORS[id].dark)
      expect(LIGHT[`--accent-${id}`], id).toBe(ACCENT_COLORS[id].light)
    }
  })

  it('the default is blue, and each other color has one data-accent rule', () => {
    expect(DARK['--accent']).toBe('var(--accent-blue)')
    const rules = [...TOKENS_CSS.matchAll(/html\[data-accent="(\w+)"\]\s*\{\s*--accent:\s*var\(--accent-(\w+)\);\s*\}/g)]
    expect(rules.map((m) => [m[1], m[2]])).toEqual(ACCENTS.filter((a) => a !== 'blue').map((a) => [a, a]))
    expect(TOKENS_CSS).not.toMatch(/data-accent="blue"/)
  })

  // No other token is the blue under another name, which would stay blue
  // when the reader picks another color.
  it('no other token holds the default blue', () => {
    const blues = new Set([ACCENT_COLORS.blue.dark, ACCENT_COLORS.blue.light, '#2563eb'])
    for (const theme of [DARK, LIGHT]) {
      for (const [name, value] of Object.entries(theme)) {
        if (name !== '--accent-blue') expect(blues.has(value), name).toBe(false)
      }
    }
  })

  // The screens without the tokens carry the same table, through accentRules.
  it('the loading screen and the sign-in pages carry every color in both themes', () => {
    for (const id of ACCENTS) {
      const { dark, light } = ACCENT_COLORS[id]
      expect(SPLASH_MARKUP).toContain(`var(--accent,${dark})`)
      expect(SPLASH_MARKUP).toContain(`var(--accent,${light})`)
      expect(SIGNIN_FALLBACK_PAGE).toContain(`{color:${dark}}`)
      expect(SIGNIN_FALLBACK_PAGE).toContain(`{color:${light}}`)
    }
    expect(SIGNIN_FALLBACK_PAGE).not.toMatch(/#2563eb/)
    expect(SPLASH_MARKUP).not.toMatch(/#2563eb/)
  })

  it('accentRules gives the light value more weight than the color alone', () => {
    const css = accentRules('a', 'color')
    expect(css).toContain(':root a{color:#60a5fa}')
    expect(css).toContain(':root[data-theme="light"] a{color:#1d5bd6}')
    expect(css).toContain(`:root[data-accent="green"] a{color:${ACCENT_COLORS.green.dark}}`)
    expect(css).toContain(`:root[data-theme="light"][data-accent="green"] a{color:${ACCENT_COLORS.green.light}}`)
  })
})

// ---- WCAG AA, for every color in both themes -------------------------------

type RGB = [number, number, number]
const rgb = (hex: string): RGB => {
  expect(hex, `${hex} is not a #rrggbb color`).toMatch(/^#[0-9a-f]{6}$/i)
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
}
const luminance = ([r, g, b]: RGB) => {
  const lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}
const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number]
  return (x + 0.05) / (y + 0.05)
}
// `color-mix(in srgb, a p%, b)` with both opaque, and `a` at `p` alpha over `b`
// (what `color-mix(in srgb, a p%, transparent)` paints on `b`): the same sum.
const mix = (a: RGB, b: RGB, p: number): RGB => a.map((c, i) => c * p + b[i]! * (1 - p)) as RGB

const SURFACES = ['--bg-0', '--bg-1', '--bg-2'] as const
const PAIRS = ACCENTS.flatMap((id) => (['dark', 'light'] as const).map((theme) => [id, theme] as const))

describe('every accent passes WCAG AA', () => {
  it.each(PAIRS)('%s, %s theme', (id, theme) => {
    const t = THEMES[theme]
    const accentColor = rgb(t[`--accent-${id}`]!)
    const fg = rgb(t['--accent-fg']!)
    const failures: string[] = []
    const need = (what: string, ratio: number, min: number) => {
      if (ratio < min) failures.push(`${what}: ${ratio.toFixed(2)} < ${min}`)
    }
    for (const s of SURFACES) {
      const surface = rgb(t[s]!)
      // The accent as text or a link on each background.
      need(`accent text on ${s}`, contrast(accentColor, surface), 4.5)
      // The focus ring and other accent marks (the selected tab's line, the
      // changelog dot) against each background.
      need(`focus ring on ${s}`, contrast(accentColor, surface), 3)
      // A poll's leading bar: the accent at 30% over the surface, with the
      // choice's text in --fg-0 on it.
      need(`--fg-0 on the leading poll bar over ${s}`, contrast(rgb(t['--fg-0']!), mix(accentColor, surface, 0.3)), 4.5)
    }
    // Text on an accent fill: the primary button, a pressed toggle, the
    // nav badge, the check on the picker's swatch.
    need('--accent-fg on the accent', contrast(fg, accentColor), 4.5)
    // The primary button under the pointer: 85% accent, 15% --fg-0.
    need('--accent-fg on the hover fill', contrast(fg, mix(accentColor, rgb(t['--fg-0']!), 0.85)), 4.5)
    expect(failures).toEqual([])
  })
})

// ---- Clearly another color --------------------------------------------------

// CIE L*a*b* (D65) of a #rrggbb color.
const lab = (hex: string): [number, number, number] => {
  const lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  const [r, g, b] = rgb(hex).map(lin) as RGB
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}

// CIEDE2000 color difference (Sharma, Wu and Dalal, 2005). About 2 is
// the smallest difference people see; colors read as different hues from
// about 15 (Purple and Pink are 18 apart in the dark theme).
type Lab = readonly [number, number, number]
function deltaE2000Lab([L1, a1, b1]: Lab, [L2, a2, b2]: Lab): number {
  const rad = Math.PI / 180
  const cBar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2
  const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)))
  const [a1p, a2p] = [(1 + g) * a1, (1 + g) * a2]
  const [c1p, c2p] = [Math.hypot(a1p, b1), Math.hypot(a2p, b2)]
  const hue = (a: number, b: number) => { if (a === 0 && b === 0) return 0; const h = Math.atan2(b, a) / rad; return h < 0 ? h + 360 : h }
  const [h1p, h2p] = [hue(a1p, b1), hue(a2p, b2)]
  let dh = 0
  if (c1p * c2p !== 0) { dh = h2p - h1p; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360 }
  const dL = L2 - L1
  const dC = c2p - c1p
  const dH = 2 * Math.sqrt(c1p * c2p) * Math.sin((dh * rad) / 2)
  const lBar = (L1 + L2) / 2
  const cBarP = (c1p + c2p) / 2
  let hBar = h1p + h2p
  if (c1p * c2p !== 0) { if (Math.abs(h1p - h2p) > 180) hBar += hBar < 360 ? 360 : -360; hBar /= 2 }
  const t = 1 - 0.17 * Math.cos((hBar - 30) * rad) + 0.24 * Math.cos(2 * hBar * rad)
    + 0.32 * Math.cos((3 * hBar + 6) * rad) - 0.2 * Math.cos((4 * hBar - 63) * rad)
  const rc = 2 * Math.sqrt(cBarP ** 7 / (cBarP ** 7 + 25 ** 7))
  const sl = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2)
  const sc = 1 + 0.045 * cBarP
  const sh = 1 + 0.015 * cBarP * t
  const rt = -Math.sin(2 * 30 * Math.exp(-(((hBar - 275) / 25) ** 2)) * rad) * rc
  return Math.sqrt((dL / sl) ** 2 + (dC / sc) ** 2 + (dH / sh) ** 2 + rt * (dC / sc) * (dH / sh))
}
const deltaE2000 = (hex1: string, hex2: string) => deltaE2000Lab(lab(hex1), lab(hex2))

/** The least CIEDE2000 difference between an accent and a color it must not look like. */
const MIN_COLOR_DISTANCE = 15

describe('every accent is clearly another color', () => {
  // The worked examples of the CIEDE2000 paper, so the measure itself is right.
  it.each([
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
    [[50, 2.5, 0], [50, 0, -2.5], 4.3065],
  ] as const)('the measure gives the published value: %j to %j', (lab1, lab2, expected) => {
    expect(deltaE2000Lab(lab1, lab2)).toBeCloseTo(expected, 3)
  })

  it.each(['dark', 'light'] as const)('%s theme: far from --danger, --success and each other', (theme) => {
    const t = THEMES[theme]
    const colors: Array<[string, string]> = ACCENTS.map((id) => [`--accent-${id}`, t[`--accent-${id}`]!])
    const others: Array<[string, string]> = [['--danger', t['--danger']!], ['--success', t['--success']!], ...colors]
    const close: string[] = []
    for (const [name, value] of colors) {
      for (const [other, otherValue] of others) {
        if (other === name) continue
        const de = deltaE2000(value, otherValue)
        if (de < MIN_COLOR_DISTANCE) close.push(`${name} ${value} and ${other} ${otherValue}: ${de.toFixed(1)}`)
      }
    }
    expect(close).toEqual([])
  })
})

// Error text shows on all three, such as the sign-in error banner on --bg-2 (#339).
describe('--danger text reaches 4.5:1 on every surface', () => {
  it.each(['dark', 'light'] as const)('%s theme', (theme) => {
    const t = THEMES[theme]
    for (const s of SURFACES) {
      expect(contrast(rgb(t['--danger']!), rgb(t[s]!)), s).toBeGreaterThanOrEqual(4.5)
    }
  })
})

// ---- Applying and storing ---------------------------------------------------

describe('applyAccent', () => {
  afterEach(() => { document.documentElement.removeAttribute('data-accent') })

  it('sets the attribute, and removes it for the default', () => {
    applyAccent(document, 'pink')
    expect(attr(document)).toBe('pink')
    applyAccent(document, 'blue')
    expect(document.documentElement.hasAttribute('data-accent')).toBe(false)
  })
})

describe('the stored color', () => {
  afterEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-accent')
    accent.value = 'blue'
    vi.restoreAllMocks()
  })

  it('reads the default when nothing is stored', () => {
    expect(currentAccent()).toBe('blue')
  })

  it('writes the plain color id and applies it', () => {
    expect(setAccent('orange')).toBe(true)
    expect(localStorage.getItem('caribou.accent')).toBe('orange')
    expect(currentAccent()).toBe('orange')
    expect(accent.value).toBe('orange')
    expect(attr(document)).toBe('orange')
  })

  it('a refused write returns false and changes nothing', () => {
    localStorage.setItem('caribou.accent', 'green')
    applyAccent(document, 'green')
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
    expect(setAccent('red')).toBe(false)
    expect(localStorage.getItem('caribou.accent')).toBe('green')
    expect(attr(document)).toBe('green')
    expect(accent.value).toBe('blue')
  })

  it('blocked storage never throws: reads give the default, writes give false', () => {
    const blocked = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(currentAccent()).toBe('blue')
    expect(setAccent('purple')).toBe(false)
    expect(document.documentElement.hasAttribute('data-accent')).toBe(false)
    blocked.mockRestore()
  })
})

describe('startAccent', () => {
  let stop: (() => void) | undefined
  afterEach(() => {
    stop?.()
    stop = undefined
    localStorage.clear()
    document.documentElement.removeAttribute('data-accent')
    accent.value = 'blue'
  })

  const fire = (key: string | null) => window.dispatchEvent(new StorageEvent('storage', { key }))

  it('applies the stored color at once', () => {
    localStorage.setItem('caribou.accent', 'purple')
    stop = startAccent(window, document)
    expect(attr(document)).toBe('purple')
    expect(accent.value).toBe('purple')
  })

  it('follows another tab: a change, a removal, and a clear', () => {
    stop = startAccent(window, document)
    localStorage.setItem('caribou.accent', 'pink')
    fire('caribou.accent')
    expect(attr(document)).toBe('pink')

    localStorage.setItem('caribou.accent', 'red')
    fire('caribou.users')
    expect(attr(document)).toBe('pink')

    localStorage.removeItem('caribou.accent')
    fire('caribou.accent')
    expect(document.documentElement.hasAttribute('data-accent')).toBe(false)

    localStorage.setItem('caribou.accent', 'green')
    fire('caribou.accent')
    localStorage.clear()
    fire(null)
    expect(document.documentElement.hasAttribute('data-accent')).toBe(false)
    expect(accent.value).toBe('blue')
  })

  it('stops listening when stopped', () => {
    stop = startAccent(window, document)
    stop()
    stop = undefined
    localStorage.setItem('caribou.accent', 'purple')
    fire('caribou.accent')
    expect(document.documentElement.hasAttribute('data-accent')).toBe(false)
  })
})
