#!/usr/bin/env node
/* eslint-disable no-console */
import { execSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'

const BASE = (process.env.CARIBOU_BASE_URL ?? 'https://caribou.quest').replace(/\/$/, '')
// CARIBOU_SKIP_SHA_ASSERT is set by the pre-merge smoke-image job, where the
// probe target is a freshly built container on localhost and GITHUB_SHA can
// legitimately match the image's baked commit — but we don't want CI to
// assert on it, because that would couple the smoke test to the write-build-meta
// fallback chain (env → SOURCE_COMMIT → git rev-parse). The post-deploy
// probe against caribou.quest is where commit-pinning actually matters.
const EXPECTED_SHA = (() => {
  if (process.env.CARIBOU_SKIP_SHA_ASSERT === '1') return null
  const fromEnv = process.env.GITHUB_SHA?.trim()
  if (fromEnv) return fromEnv
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return null
  }
})()

// Retry budget is sized to absorb Coolify's build + container-swap window,
// which runs asynchronously after the deploy webhook returns. A fresh build
// is typically ready in 60–120s; we budget 4 minutes per check to stay
// comfortably above that without blocking CI forever. The smoke-image job
// probes a local container (starts in ~2s) and overrides these via env.
const RETRIES = Number(process.env.CARIBOU_PROBE_RETRIES) || 30
const DELAY_MS = Number(process.env.CARIBOU_PROBE_DELAY_MS) || 8000
const FETCH_TIMEOUT_MS = 10_000

async function fetchWithTimeout(url, init) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: ctrl.signal })
  } finally {
    clearTimeout(t)
  }
}

async function withRetry(name, fn) {
  const start = Date.now()
  let lastErr
  for (let i = 1; i <= RETRIES; i++) {
    try {
      await fn()
      const ms = Date.now() - start
      console.log(`  PASS  ${name.padEnd(40)} (${ms}ms, attempt ${i}/${RETRIES})`)
      return { name, ok: true, ms }
    } catch (e) {
      lastErr = e
      if (i < RETRIES) await sleep(DELAY_MS)
    }
  }
  const ms = Date.now() - start
  console.log(`  FAIL  ${name.padEnd(40)} (${ms}ms, ${RETRIES}/${RETRIES})`)
  console.log(`        ${String(lastErr?.message ?? lastErr)}`)
  return { name, ok: false, ms, err: lastErr }
}

async function checkLanding() {
  const res = await fetchWithTimeout(`${BASE}/`)
  if (res.status !== 200) throw new Error(`expected 200, got ${res.status}`)
  const body = await res.text()
  if (!/Caribou/.test(body)) throw new Error('body missing "Caribou"')
}

async function checkHealth() {
  const res = await fetchWithTimeout(`${BASE}/api/health`)
  if (res.status !== 200) throw new Error(`expected 200, got ${res.status}`)
  const body = await res.json()
  if (body.status !== 'ok') throw new Error(`status: ${body.status}`)
  if (typeof body.commit !== 'string' || body.commit.length === 0) {
    throw new Error('missing/empty commit in payload')
  }
  if (EXPECTED_SHA && body.commit !== EXPECTED_SHA) {
    throw new Error(
      `commit mismatch — deployed ${String(body.commit).slice(0, 8)}, expected ${EXPECTED_SHA.slice(0, 8)}`,
    )
  }
}

// /feed's auth gate is client-side (FeedPage.connectedCallback calls
// location.replace('/') when there's no activeUserKey). The server-side
// render returns 200 HTML regardless. Probe the route exists and serves
// HTML — the client-side gate is covered by E2E.
async function checkFeedRoute() {
  const res = await fetchWithTimeout(`${BASE}/feed`)
  if (res.status !== 200) throw new Error(`expected 200, got ${res.status}`)
  const ctype = res.headers.get('content-type') ?? ''
  if (!/text\/html/i.test(ctype)) throw new Error(`expected text/html, got ${ctype}`)
}

// Exercise the OAuth init endpoint with a guaranteed-unreachable instance.
// Proves routing + body parsing + downstream fetch wiring without registering
// a real OAuth app on a public Mastodon instance (no persistent side effects).
// The name must look like a public server, or the route answers 400 before it
// sends anything. `zz` is a country code kept for private use, so it is never a
// real top-level domain: the lookup fails, and the route answers 502.
async function checkSigninStart() {
  const res = await fetchWithTimeout(`${BASE}/api/signin/start`, {
    method: 'POST',
    // The route accepts same-origin requests only; send what the app's own
    // page sends.
    headers: {
      'content-type': 'application/json',
      origin: new URL(BASE).origin,
      'sec-fetch-site': 'same-origin',
    },
    body: JSON.stringify({ server: 'caribou-probe-nonexistent.zz' }),
  })
  if (res.status !== 502) {
    throw new Error(`expected 502 for unreachable instance, got ${res.status}`)
  }
}

// The atproto OAuth client metadata (apps/caribou/README.md, "Bluesky
// sign-in endpoints"). An authorization server fetches the client_id URL and
// requires the file to name itself, so client_id must equal the URL we just
// fetched. A wrong PUBLIC_BASE_URL fails here instead of at sign-in.
async function checkClientMetadata() {
  const url = `${BASE}/oauth/client-metadata.json`
  const res = await fetchWithTimeout(url)
  if (res.status !== 200) throw new Error(`expected 200, got ${res.status}`)
  const body = await res.json()
  if (body.client_id !== url) {
    throw new Error(`client_id ${JSON.stringify(body.client_id)} is not ${url}`)
  }
  const redirect = `${BASE}/signin/bluesky`
  if (!Array.isArray(body.redirect_uris) || body.redirect_uris.length !== 1 || body.redirect_uris[0] !== redirect) {
    throw new Error(`redirect_uris ${JSON.stringify(body.redirect_uris)} is not [${redirect}]`)
  }
  if (body.dpop_bound_access_tokens !== true) throw new Error('dpop_bound_access_tokens is not true')
}

console.log(
  `Verifying ${BASE}${EXPECTED_SHA ? ` (expecting commit ${EXPECTED_SHA.slice(0, 8)})` : ' (no SHA pin)'}`,
)

const results = []
results.push(await withRetry('GET  /', checkLanding))
results.push(await withRetry('GET  /api/health', checkHealth))
results.push(await withRetry('GET  /feed (route)', checkFeedRoute))
results.push(await withRetry('GET  /oauth/client-metadata.json', checkClientMetadata))
results.push(await withRetry('POST /api/signin/start (oauth init)', checkSigninStart))

const failed = results.filter((r) => !r.ok)
if (failed.length > 0) {
  console.error(`\n${failed.length}/${results.length} checks failed`)
  process.exit(1)
}
console.log(`\nAll ${results.length} checks passed`)
