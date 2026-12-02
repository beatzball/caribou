// The accent color: blue (the default), purple, pink, red, orange or green.
// It colors links, the primary button, a pressed toggle, the selected tab,
// the focus ring and the poll's leading bar. The theme (dark, light or
// system) does not change with it: each color has a dark and a light value.
//
// It is per device, not per account, like the text size: one localStorage
// key, `caribou.accent`, that holds a color id as plain text. It applies to
// every account and when no one is signed in.
//
// The color is `data-accent` on `<html>`. tokens.css holds each color's two
// values as `--accent-<id>`, in the dark and the light block, and maps
// `html[data-accent="<id>"]` to `--accent: var(--accent-<id>)`. The default
// sets no attribute, so `--accent` stays `var(--accent-blue)`.
//
// Two places apply it, with the same rules. On a full page load the inline
// script in the head (`server/lib/accent-head.ts`) sets the attribute before
// the first paint, so a page never shows blue first. After that,
// `startAccent` (from `app-main.ts`) keeps it in step: a change on
// /settings, and a change in another tab (the `storage` event). The tests
// run both on one table of cases.
//
// `<html>` is outside every Lit template, so its attribute does not touch
// hydration.
import { signal } from '@preact/signals-core'

export type Accent = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'green'

/** In picker order. Keep in step with tokens.css and the head script. */
export const ACCENTS: readonly Accent[] = ['blue', 'purple', 'pink', 'red', 'orange', 'green']
export const DEFAULT_ACCENT: Accent = 'blue'
export const ACCENT_KEY = 'caribou.accent'
export const ACCENT_ATTR = 'data-accent'

/** The name a reader sees and hears for each color. */
export const ACCENT_LABELS: Readonly<Record<Accent, string>> = {
  blue: 'Blue', purple: 'Purple', pink: 'Pink', red: 'Red', orange: 'Orange', green: 'Green',
}

/**
 * Each color's value in the dark and the light theme. tokens.css holds the
 * same values as `--accent-<id>` (a unit test compares them, and checks
 * every pair against WCAG AA); `accentRules` gives them to a screen
 * without the tokens.
 *
 * Dark values are light enough, and light values dark enough, that the
 * accent as text reaches 4.5:1 on `--bg-0`, `--bg-1` and `--bg-2`, and
 * `--accent-fg` (the page color) reaches 4.5:1 on the accent.
 *
 * Each value is also clearly another color than `--danger` (errors,
 * Delete), `--success` (a boost) and every other accent: at least 15
 * apart in CIEDE2000 (`__tests__/accent.test.ts`). So Red is a
 * red-orange in the dark theme and a crimson in the light one, never the
 * error red, and Green is a lime, not the boost's emerald.
 */
export const ACCENT_COLORS: Readonly<Record<Accent, { dark: string; light: string }>> = {
  blue: { dark: '#60a5fa', light: '#1d5bd6' },
  purple: { dark: '#c084fc', light: '#862bd2' },
  pink: { dark: '#f472b6', light: '#be185d' },
  red: { dark: '#f54d12', light: '#8a0f1e' },
  orange: { dark: '#fb923c', light: '#9a4a00' },
  green: { dark: '#84cc16', light: '#466c01' },
}

/**
 * Rules that set `property` to the chosen accent, for a page or a screen
 * that cannot use the tokens (the sign-in completion page, the loading
 * screen on `/`). `selector` is what gets the color; `value` wraps the
 * literal (to keep `var(--accent, …)` working where the tokens do exist).
 */
export function accentRules(
  selector: string,
  property: string,
  value: (literal: string) => string = (v) => v,
): string {
  const rules: string[] = []
  for (const id of ACCENTS) {
    const on = id === DEFAULT_ACCENT ? '' : `[${ACCENT_ATTR}="${id}"]`
    const { dark, light } = ACCENT_COLORS[id]
    rules.push(`:root${on} ${selector}{${property}:${value(dark)}}`)
    rules.push(`:root[data-theme="light"]${on} ${selector}{${property}:${value(light)}}`)
  }
  return rules.join('')
}

/** The color for a stored value. The default for anything else. */
export function accentOf(raw: unknown): Accent {
  return (ACCENTS as readonly unknown[]).includes(raw) ? raw as Accent : DEFAULT_ACCENT
}

/** The stored color. The default when nothing is stored or storage is blocked. */
export function accentFromStorage(local: Pick<Storage, 'getItem'>): Accent {
  try {
    return accentOf(local.getItem(ACCENT_KEY))
  } catch {
    return DEFAULT_ACCENT
  }
}

/** Puts the color on `<html>`; the default color removes the attribute. */
export function applyAccent(doc: Document, accent: Accent): void {
  if (accent === DEFAULT_ACCENT) doc.documentElement.removeAttribute(ACCENT_ATTR)
  else doc.documentElement.setAttribute(ACCENT_ATTR, accent)
}

// `window.localStorage` itself throws when storage is blocked, so reach it
// inside the try.
function readStored(win: Window = window): Accent {
  try {
    return accentFromStorage(win.localStorage)
  } catch {
    return DEFAULT_ACCENT
  }
}

/** The color shown now. `startAccent` and `setAccent` keep it current. */
export const accent = signal<Accent>(DEFAULT_ACCENT)

/** The stored color, read again from storage. */
export function currentAccent(): Accent {
  return readStored()
}

/**
 * Saves the color and applies it to this page. False, and nothing changes,
 * when storage refused the write.
 */
export function setAccent(value: Accent): boolean {
  try {
    window.localStorage.setItem(ACCENT_KEY, value)
  } catch {
    return false
  }
  accent.value = value
  applyAccent(document, value)
  return true
}

/**
 * Applies the stored color now, and again whenever another tab changes it.
 * Returns a stop function.
 */
export function startAccent(win: Window, doc: Document): () => void {
  const sync = () => {
    accent.value = readStored(win)
    applyAccent(doc, accent.value)
  }
  // `key` is null when another tab cleared all of storage.
  const onStorage = (e: StorageEvent) => {
    if (e.key === ACCENT_KEY || e.key === null) sync()
  }
  sync()
  win.addEventListener('storage', onStorage)
  return () => { win.removeEventListener('storage', onStorage) }
}
