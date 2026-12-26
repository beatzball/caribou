import { createHmac, randomBytes } from 'node:crypto'
import type { Storage } from 'unstorage'
import { PAGE_KINDS, SOURCES } from '../../components/_visit-kinds.js'
import type { VisitTarget } from './visit-target.js'

// Counting visits with an Umami server (README, "Counting visits"). Off
// unless the operator names one.

export interface Visit { page: string; from?: string }

/** The visit in a request's body, or null. Only words from the two fixed lists. */
export function readVisit(body: unknown): Visit | null {
  const { page, from } = (body ?? {}) as Record<string, unknown>
  if (typeof page !== 'string' || !PAGE_KINDS.includes(page)) return null
  if (from === undefined) return { page }
  return typeof from === 'string' && SOURCES.includes(from) ? { page, from } : null
}

/**
 * The address without its last part: enough for the country, shared by many
 * people. IPv4 keeps three of four numbers, IPv6 the first 48 bits. Null for
 * anything else.
 */
export function shortIp(ip: string): string | null {
  const v4 = /^(?:::ffff:)?(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/i.exec(ip)
  if (v4) return `${v4[1]}.0`
  if (!/^[0-9a-f:]+$/i.test(ip) || !ip.includes(':')) return null
  const [head = '', tail] = ip.split('::')
  const left = head.split(':').filter(Boolean)
  const right = tail?.split(':').filter(Boolean) ?? []
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
  return groups.length === 8 ? `${groups.slice(0, 3).join(':')}::` : null
}

const PLATFORMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/iPhone|iPod/, 'iPhone; CPU iPhone OS like Mac OS X'],
  [/iPad/, 'iPad; CPU OS like Mac OS X'],
  // Firefox on a phone says so only here.
  [/Android[^)]*Mobile/, 'Android 10; Mobile; rv'],
  [/Android/, 'Linux; Android 10'],
  [/CrOS/, 'X11; CrOS'],
  [/Windows/, 'Windows NT 10.0; Win64; x64'],
  [/Macintosh/, 'Macintosh; Intel Mac OS X'],
  [/Linux|X11/, 'X11; Linux x86_64'],
]
const PRODUCTS = /\b(AppleWebKit|Gecko|Chrome|CriOS|Firefox|FxiOS|Edg|EdgA|EdgiOS|OPR|SamsungBrowser|Version|Mobile|Safari)(?:\/(\d{1,4}))?/g

/**
 * A user agent made again from known words only: the system, the browser and
 * its main version. A browser can be set to send any text, also a name. Null
 * for one that is not a known browser, and for a robot.
 */
export function plainUserAgent(raw: string): string | null {
  if (/bot|crawl|spider|headless|slurp|preview|lighthouse/i.test(raw)) return null
  const system = PLATFORMS.find(([pattern]) => pattern.test(raw))?.[1]
  const products = [...raw.slice(0, 400).matchAll(PRODUCTS)].map((m) => (m[2] ? `${m[1]}/${m[2]}.0` : m[1]!))
  if (!system || !products.some((p) => /^(Chrome|CriOS|Firefox|FxiOS|Safari)\//.test(p))) return null
  return `Mozilla/5.0 (${system}) ${[...new Set(products)].join(' ')}`
}

const SECRET_KEY = 'visits:secret'
type SecretStorage = Pick<Storage, 'getItem' | 'setItem'>
let secretOf: { month: string; secret: Promise<string> } | null = null

async function loadSecret(storage: SecretStorage, month: string): Promise<string> {
  const kept = await storage.getItem<{ month?: unknown; secret?: unknown }>(SECRET_KEY)
  if (kept?.month === month && typeof kept.secret === 'string' && kept.secret) return kept.secret
  // Takes the place of last month's, so no one can make its codes again.
  const secret = randomBytes(32).toString('base64url')
  await storage.setItem(SECRET_KEY, { month, secret })
  return secret
}

/**
 * A code for one browser on one connection, the same for one calendar month
 * (UTC). Without the month's secret it cannot be turned back into an address.
 */
export async function visitorCode(storage: SecretStorage, ip: string, userAgent: string, now = new Date()): Promise<string> {
  const month = now.toISOString().slice(0, 7)
  if (secretOf?.month !== month) {
    const mine = { month, secret: loadSecret(storage, month) }
    secretOf = mine
    mine.secret.catch(() => { if (secretOf === mine) secretOf = null })
  }
  return createHmac('sha256', await secretOf!.secret).update(`${ip}\n${userAgent}`).digest('hex').slice(0, 32)
}

/** For tests: forget the secret in memory. */
export function forgetSecret(): void { secretOf = null }

/** What Umami gets: nothing else leaves this server. */
export function umamiEvent(target: VisitTarget, visit: Visit, who: { ip: string; userAgent: string; code: string; hostname: string }) {
  return {
    type: 'event',
    payload: {
      website: target.website,
      hostname: who.hostname,
      url: `/${visit.page}`,
      ...(visit.from ? { referrer: `https://${visit.from}` } : {}),
      ip: shortIp(who.ip) ?? '0.0.0.0',
      userAgent: who.userAgent,
      id: who.code,
    },
  }
}

const TIMEOUT_MS = 3_000
const MAX_RUNNING = 20
let running = 0
let warned = false

/** Sends one event. A count that cannot be sent is dropped; the first failure goes to the log. */
export async function sendVisit(target: VisitTarget, event: ReturnType<typeof umamiEvent>): Promise<void> {
  if (running >= MAX_RUNNING) return
  running++
  try {
    const res = await fetch(target.url, {
      method: 'POST',
      redirect: 'error',
      headers: { 'content-type': 'application/json', 'user-agent': event.payload.userAgent },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    void res.body?.cancel().catch(() => {})
    if (!res.ok) throw new Error(`status ${res.status}`)
    warned = false
  } catch (err) {
    // Never the event itself: it says who.
    if (!warned) console.warn(`[caribou] visits: Umami did not take a count: ${err instanceof Error ? err.message.slice(0, 100) : 'unknown error'}`)
    warned = true
  } finally {
    running--
  }
}
