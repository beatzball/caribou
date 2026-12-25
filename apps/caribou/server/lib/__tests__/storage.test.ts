// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { promises as fsp } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STATE_TTL_MS, appKey, openStorage, removeExpiredStates, stateKey } from '../storage.js'
import { isRegisteredInstance } from '../instance-cookie.js'

let base: string
let storage: ReturnType<typeof openStorage>

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'caribou-storage-'))
  storage = openStorage(base)
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(base, { recursive: true, force: true })
})

function put(path: string, ageMs = 0) {
  const file = join(base, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, '{}')
  const at = new Date(Date.now() - ageMs)
  utimesSync(file, at, at)
}

describe('getKeys', () => {
  it('finds the app of a server, and reads only the folder of that server', async () => {
    await storage.setItem(appKey('one.zz', 'https://caribou.zz'), {})
    await storage.setItem(appKey('one.zz.other.zz', 'https://caribou.zz'), {})
    await storage.setItem(stateKey('S'), {})
    const readdir = vi.spyOn(fsp, 'readdir')
    expect(await storage.getKeys('apps:one.zz:')).toEqual(['apps:one.zz:https:caribou.zz'])
    expect(readdir.mock.calls.map(([dir]) => String(dir)).every((d) => d.startsWith(join(base, 'apps', 'one.zz')))).toBe(true)
    expect(readdir).toHaveBeenCalled()
    expect(await isRegisteredInstance('one.zz', { storage })).toBe(true)
    expect(await isRegisteredInstance('two.zz', { storage })).toBe(false)
    expect(await isRegisteredInstance('other.zz', { storage })).toBe(false)
  })

  it('without a prefix lists everything', async () => {
    await storage.setItem(appKey('one.zz', 'https://caribou.zz'), {})
    await storage.setItem(stateKey('S'), {})
    expect((await storage.getKeys()).sort()).toEqual(['apps:one.zz:https:caribou.zz', 'state:S'])
  })

  it('does not leave the storage folder', async () => {
    await expect(storage.getKeys('apps:..:..:')).rejects.toThrow()
  })
})

describe('removeExpiredStates', () => {
  it('removes the state files that no sign-in can use any more, and nothing else', async () => {
    put('state/OLD', STATE_TTL_MS + 5_000)
    put('state/NEW', STATE_TTL_MS - 60_000)
    put('apps/one.zz/https/caribou.zz', STATE_TTL_MS * 100)
    await removeExpiredStates(storage)
    expect(existsSync(join(base, 'state/OLD'))).toBe(false)
    expect(existsSync(join(base, 'state/NEW'))).toBe(true)
    expect(existsSync(join(base, 'apps/one.zz/https/caribou.zz'))).toBe(true)
  })

  it('does nothing when no sign-in was ever started', async () => {
    await expect(removeExpiredStates(storage)).resolves.toBeUndefined()
  })
})
