import type { Account, CaribouClient } from '@beatzball/caribou-mastodon-client'

// A remote account the reader's server has not seen yet: a search with
// `resolve` makes the server fetch it. Only an exact match counts. A failed
// search throws: that is a fault, not "not found".
export async function resolveAccount(client: CaribouClient | null, handle: string): Promise<Account | null> {
  if (!client || !handle.includes('@')) return null
  const found = await client.search({ q: handle, type: 'accounts', resolve: true, limit: 1 })
  return found.accounts.find((a) => a.acct.toLowerCase() === handle.toLowerCase()) ?? null
}
