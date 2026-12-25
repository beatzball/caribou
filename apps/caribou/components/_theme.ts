// The theme: dark, light, or system (spec §8.6, issues 49 and 519).
//
// - Somebody signed in: the account's own setting, `theme` in
//   `caribou.prefs.<userKey>`. Dark when the reader never chose one.
// - Nobody signed in: the last theme chosen on this device, `caribou.theme`.
//   With none, the page follows the system.
//
// A sign-out removes the account's settings, so the device keeps the choice
// in a key of its own, as plain text; it names no account. It is written
// when the reader chooses, and copied from the active account (`startTheme`),
// for choices from before this key. An account that never chose writes nothing.
//
// Two places apply it, with the same rules. On a full page load the inline
// script in the head (`server/lib/theme-head.ts`) sets `data-theme` on
// `<html>` before the first paint, so the page never flashes the other theme.
// After that, `startTheme` (from `app-main.ts`) keeps it in step: a change on
// /settings, a switch of account, and for "system" a change of the system's
// own setting. The tests run both on one table of cases.
//
// `<html>` is outside every Lit template, so its attribute does not touch
// hydration.
import { effect, signal } from '@preact/signals-core'
import {
  THEME_PREFS, activeUserKey, readPrefs, themeOf, updatePrefs, type ThemePref,
} from '@beatzball/caribou-state'
import { isUserKey, type UserKey } from '@beatzball/caribou-auth'
import { LIGHT_THEME_COLOR, THEME_COLOR } from '../server/lib/brand-head.js'

export type ResolvedTheme = 'dark' | 'light'

/** `--bg-0` of each theme in tokens.css: the browser's own chrome colour. */
export const THEME_COLORS: Record<ResolvedTheme, string> = { dark: THEME_COLOR, light: LIGHT_THEME_COLOR }

export const LIGHT_QUERY = '(prefers-color-scheme: light)'

export function resolveTheme(pref: ThemePref, systemLight: boolean): ResolvedTheme {
  if (pref === 'system') return systemLight ? 'light' : 'dark'
  return pref
}

/** The last theme chosen on this device. Keep in step with the head script. */
export const THEME_KEY = 'caribou.theme'

/** The value when it is a theme that somebody chose, else null. */
function chosenTheme(raw: unknown): ThemePref | null {
  return (THEME_PREFS as readonly unknown[]).includes(raw) ? raw as ThemePref : null
}

/** The theme with nobody signed in: this device's choice, else the system. */
function deviceTheme(local: () => Pick<Storage, 'getItem'>): ThemePref {
  try {
    return chosenTheme(local().getItem(THEME_KEY)) ?? 'system'
  } catch {
    return 'system'
  }
}

/** Keeps a choice for this device. A refused write is no error: the account has it. */
function keepOnDevice(pref: ThemePref | null): void {
  if (!pref) return
  try {
    localStorage.setItem(THEME_KEY, pref)
  } catch { /* blocked or full */ }
}

/** The theme to show, read straight from `local`: the rules at the top. */
export function themeFromStorage(local: Pick<Storage, 'getItem'>): ThemePref {
  const key = activeKeyIn(local)
  if (!key) return deviceTheme(() => local)
  try {
    const raw: unknown = JSON.parse(local.getItem(`caribou.prefs.${key}`) ?? 'null')
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? themeOf(raw as Record<string, unknown>) : 'dark'
  } catch {
    return 'dark'
  }
}

// The active account, or null when nobody is signed in or storage is blocked.
function activeKeyIn(local: Pick<Storage, 'getItem'>): string | null {
  try {
    const key: unknown = JSON.parse(local.getItem('caribou.activeUserKey') ?? 'null')
    const users: unknown = JSON.parse(local.getItem('caribou.users') ?? '[]')
    if (typeof key !== 'string' || !isUserKey(key) || !Array.isArray(users)) return null
    // `loadFromStorage` drops an active key that names no stored account,
    // and an account whose session is damaged.
    return users.some((e) => Array.isArray(e) && e[0] === key && e[1] && typeof e[1] === 'object') ? key : null
  } catch {
    return null
  }
}

/** Black at `alpha` (0 to 1) over a `#rrggbb` color, as `#rrggbb`. */
export function dimmed(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  const a = Math.min(1, Math.max(0, alpha))
  return '#' + [n >> 16, (n >> 8) & 255, n & 255]
    // toFixed first: 1 - 0.55 is 0.4499…, which would round 112.5 down.
    .map((c) => Math.round(Number((c * (1 - a)).toFixed(6))).toString(16).padStart(2, '0')).join('')
}

/**
 * The browser's own bars: the page color, or with a full-screen dim open
 * (the media viewer) that dim over the page color, so the bars look dimmed
 * with the page.
 */
export function themeColor(theme: ResolvedTheme, dim: number | null): string {
  return dim === null ? THEME_COLORS[theme] : dimmed(THEME_COLORS[theme], dim)
}

export function applyTheme(doc: Document, theme: ResolvedTheme, dim: number | null = null): void {
  doc.documentElement.setAttribute('data-theme', theme)
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor(theme, dim))
}

/**
 * The dim of the full-screen overlay that is open, or null. `startTheme`
 * reads it, so the theme-color follows a theme change while the overlay is
 * open, and goes back to the current theme's color when it closes.
 */
export const chromeDim = signal<number | null>(null)
let dimHolder: object | null = null

/**
 * Dims the browser's bars; call the returned function to undo it. Only the
 * latest call's undo does anything, so a late undo from an overlay that was
 * already replaced leaves the new one's dim alone.
 */
export function dimChrome(alpha: number): () => void {
  const token = {}
  dimHolder = token
  chromeDim.value = alpha
  return () => {
    if (dimHolder !== token) return
    dimHolder = null
    chromeDim.value = null
  }
}

// Bumped by `setThemePref`, so the effect in `startTheme` reads the setting again.
const changed = signal(0)

const themePrefOf = (key: UserKey | null): ThemePref =>
  key ? themeOf(readPrefs(key)) : deviceTheme(() => localStorage)

/** The active account's stored theme; with no account, this device's. */
export function currentThemePref(): ThemePref {
  return themePrefOf(activeUserKey.peek())
}

/**
 * Saves the active account's theme, also for this device, and applies it.
 * False, and nothing changes, when there is no active account or storage
 * refused the write.
 */
export function setThemePref(pref: ThemePref): boolean {
  const key = activeUserKey.peek()
  if (!key || !updatePrefs(key, { theme: pref })) return false
  keepOnDevice(pref)
  changed.value++
  return true
}

/** Applies the theme now and on every change. Returns a stop function. */
export function startTheme(win: Window, doc: Document): () => void {
  const media = typeof win.matchMedia === 'function' ? win.matchMedia(LIGHT_QUERY) : null
  const systemLight = signal(media?.matches ?? false)
  const onChange = () => { systemLight.value = media?.matches ?? false }
  media?.addEventListener?.('change', onChange)
  // A choice from before `THEME_KEY` is only in the account's settings. Copy
  // it while the account is signed in: a sign-out removes them.
  const stopCopy = effect(() => {
    const key = activeUserKey.value
    if (key) keepOnDevice(chosenTheme(readPrefs(key).theme))
  })
  const stop = effect(() => {
    const key = activeUserKey.value
    void changed.value
    applyTheme(doc, resolveTheme(themePrefOf(key), systemLight.value), chromeDim.value)
  })
  return () => {
    stopCopy()
    stop()
    media?.removeEventListener?.('change', onChange)
  }
}
