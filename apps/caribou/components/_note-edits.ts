// The text of private notes that is typed and not saved yet (README, "Your
// private note"): one entry for each reader account and person, in memory
// only. Each box (`<caribou-note>`) reads it, so a save goes on, and its
// answer is seen, when the box closes and opens again. Client only.
import { effect, signal } from '@preact/signals-core'
import type { CaribouClient } from '@beatzball/caribou-mastodon-client'
import { isSignedOut, saveLocalNote, saveServerNote, users } from '@beatzball/caribou-state'
import { beforeSwitch } from './_switch-account.js'

export interface NoteOf {
  /** The client of the account that writes: its text goes out with no other. */
  client: CaribouClient
  /** That account's sign-in. */
  generation: string | undefined
  accountId: string
  name: string
}

export interface NoteEdit extends NoteOf {
  text: string
  phase: 'typed' | 'saving' | 'saved' | 'failed'
  /** The save that is out: an answer to an earlier one says nothing any more. */
  round: number
}

const SAVE_MS = 1000
const SWITCH_WAIT_MS = 5000

const edits = signal<ReadonlyMap<string, NoteEdit>>(new Map())
const boxes = new Map<string, number>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()
const running = new Set<Promise<unknown>>()
let rounds = 0

const keyOf = (of: Pick<NoteOf, 'client' | 'accountId'>) => `${of.client.userKey} ${of.accountId}`

function put(key: string, edit: NoteEdit | null): void {
  const next = new Map(edits.peek())
  if (edit) next.set(key, edit)
  else next.delete(key)
  edits.value = next
}

/** What the reader typed about this person, unless the saved note says it all. Reads a signal. */
export function noteEdit(of: Pick<NoteOf, 'client' | 'accountId'>): NoteEdit | null {
  return edits.value.get(keyOf(of)) ?? null
}

export function typeNote(of: NoteOf, text: string): void {
  const key = keyOf(of)
  put(key, { ...of, text, phase: 'typed', round: ++rounds })
  clearTimeout(timers.get(key))
  timers.set(key, setTimeout(() => saveNote(of), SAVE_MS))
}

/** Saves what is typed, or tries a failed one again. */
export function saveNote(of: Pick<NoteOf, 'client' | 'accountId'>): void {
  const key = keyOf(of)
  clearTimeout(timers.get(key))
  timers.delete(key)
  const edit = edits.peek().get(key)
  if (!edit || edit.phase === 'saving' || edit.phase === 'saved') return
  const { client, accountId, text } = edit
  const round = ++rounds
  put(key, { ...edit, phase: 'saving', round })
  const finish = (ok: boolean) => {
    const now = edits.peek().get(key)
    if (now?.round !== round) return
    const open = boxes.has(key)
    put(key, ok && !open ? null : { ...now, phase: ok ? 'saved' : 'failed' })
    if (ok || open) return
    window.dispatchEvent(new CustomEvent('caribou:toast', { detail: { kind: 'error', message: `Could not save your note on ${now.name}.` } }))
  }
  // At once, so that the page can close right after it.
  if (client.capabilities.network === 'bluesky') return finish(saveLocalNote(client.userKey, accountId, text))
  const run = saveServerNote(client, accountId, text).then(finish).finally(() => { running.delete(run) })
  running.add(run)
}

function saveTyped(): void {
  for (const edit of edits.peek().values()) if (edit.phase === 'typed') saveNote(edit)
}

/** "Saved." was read: from here on the box shows the saved note again. */
export function doneNote(of: Pick<NoteOf, 'client' | 'accountId'>): void {
  const key = keyOf(of)
  if (edits.peek().get(key)?.phase === 'saved') put(key, null)
}

export function openBox(of: Pick<NoteOf, 'client' | 'accountId'>): void {
  const key = keyOf(of)
  boxes.set(key, (boxes.get(key) ?? 0) + 1)
}

/** A box left the page: what was typed in it is saved now. */
export function closeBox(of: Pick<NoteOf, 'client' | 'accountId'>): void {
  const key = keyOf(of)
  const left = (boxes.get(key) ?? 1) - 1
  if (left > 0) {
    boxes.set(key, left)
    return
  }
  boxes.delete(key)
  if (edits.peek().get(key)?.phase === 'typed') saveNote(of)
  doneNote(of)
}

// The text goes with a sign-out that the reader asked for. A sign-in that
// ended by itself leaves it: the browser asks before the page goes.
function forgetSignedOut(): void {
  for (const [key, edit] of edits.peek()) {
    if (!isSignedOut(edit.generation)) continue
    clearTimeout(timers.get(key))
    timers.delete(key)
    put(key, null)
  }
}

const atRisk = () => [...edits.value.values()].some((e) => e.phase !== 'saved')

const onLeave = (e: BeforeUnloadEvent) => {
  forgetSignedOut()
  saveTyped()
  if (!atRisk()) return
  e.preventDefault()
  // Older browsers ask only for this.
  e.returnValue = true
}
// Safari on a phone does not ask, so the text goes out when the page is left.
const onHide = () => { if (document.visibilityState === 'hidden') saveTyped() }

if (typeof window !== 'undefined') {
  // Only while there is something to lose: a page with this listener can stay
  // out of the browser's page cache.
  let guards = false
  effect(() => {
    const now = atRisk()
    if (now === guards) return
    guards = now
    if (now) {
      window.addEventListener('beforeunload', onLeave)
      document.addEventListener('visibilitychange', onHide)
    } else {
      window.removeEventListener('beforeunload', onLeave)
      document.removeEventListener('visibilitychange', onHide)
    }
  })
  // The mark of a sign-out is written after the account list, in the same task.
  effect(() => { void users.value; queueMicrotask(forgetSignedOut) })
  // A switch loads the page again. It waits for the saves that are out.
  beforeSwitch(async () => {
    saveTyped()
    if (running.size === 0) return
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([Promise.all(running), new Promise((done) => { timer = setTimeout(done, SWITCH_WAIT_MS) })])
    clearTimeout(timer)
  })
}

/** Tests only. */
export function _testOnlyResetNotes(): void {
  for (const t of timers.values()) clearTimeout(t)
  timers.clear()
  boxes.clear()
  running.clear()
  edits.value = new Map()
}
