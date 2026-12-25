// What a Mastodon post address names (app README, "Post addresses"):
// `/@<name>@<host>/<id>?origin=<id on host>`. The server and the browser both
// read these rules. `<id>` belongs to the server whose list the link came
// from; `origin` belongs to the author's own server.

/** The `origin` of a post address: digits, as Mastodon's ids are, else null. */
export function originParam(value: unknown): string | null {
  return typeof value === 'string' && /^\d{1,30}$/.test(value) ? value : null
}

/** A host as a URL spells it (lower case, punycode), or '' when it is none. */
function hostName(host: string): string {
  try {
    return new URL(`https://${host}`).host
  } catch {
    return ''
  }
}

/** `<name>` and `<host>` of a route segment; `host` is '' for a bare name. */
export function handleParts(handle: string): { name: string; host: string } {
  const full = handle.replace(/^@/, '')
  const at = full.indexOf('@')
  return at < 0 ? { name: full, host: '' } : { name: full.slice(0, at), host: hostName(full.slice(at + 1)) }
}

/** The post's id on `server`: the handle's server knows it as `origin`. */
export function postIdOn(server: string, address: { handle: string; statusId: string; origin: string | null }): string {
  const { host } = handleParts(address.handle)
  return address.origin && host && host === hostName(server) ? address.origin : address.statusId
}

/**
 * Whether a post that `server` gave is by the account the address names: the
 * name and the host, in any case. An `acct` with no host is local to
 * `server`, and so is a bare handle. An id that another server made can name
 * some other post, so every read by address checks this.
 */
export function isAuthor(handle: string, acct: string, server: string): boolean {
  const full = (segment: string) => {
    const { name, host } = handleParts(segment)
    const bare = !segment.replace(/^@/, '').includes('@')
    return { name: name.toLowerCase(), host: bare ? hostName(server) : host }
  }
  const want = full(handle)
  const got = full(acct)
  return want.name !== '' && want.host !== '' && want.name === got.name && want.host === got.host
}
