import type { Status } from '@beatzball/caribou-mastodon-client'
import { isPostBy, isWholePost, postIdOn } from '../../components/_post-route.js'
import { fetchStatus, fetchThreadContext } from './mastodon-public.js'
import { NotThere } from './page-error.js'

/** How long the first server has before the second one is asked too. */
export const FIRST_SERVER_MS = 1_000

/** What a server said about a post. `answered`: it gave some other post. */
type Answer = { post: Status } | { err: unknown; answered: boolean }

export interface PostRead {
  server: string
  /** The post's id there. */
  id: string
  /** Undefined while the server has not answered. */
  answer?: Answer
  context: Promise<PromiseSettledResult<unknown>>
}

interface Address { handle: string; statusId: string; origin: string | null }

// The post and its context at once. Neither promise ever rejects: the page
// can be done before a slow server fails.
function ask(server: string, address: Address): PostRead & { done: Promise<Answer> } {
  const id = postIdOn(server, address)
  const read = {
    server, id,
    context: Promise.allSettled([fetchThreadContext(id, { instance: server })]).then(([r]) => r),
  } as PostRead
  const done = fetchStatus(id, { instance: server }).then(
    // Any server can be asked here, so its answers can have any shape.
    (post: unknown): Answer => isWholePost(post) && isPostBy(address.handle, post, server) ? { post }
      : { err: new NotThere('the answer is not the post in the address'), answered: true },
    (err: unknown): Answer => ({ err, answered: false }),
  ).then((answer) => (read.answer = answer))
  return Object.assign(read, { done })
}

/**
 * Asks one server, or two, for the post in `address`: README, "Post
 * addresses". The second is asked when the first has failed, or has not
 * answered in `FIRST_SERVER_MS`; then the first right post wins. `won` is
 * null when no server gave the post. `reads` are in the order of `servers`.
 */
export async function readPost(
  servers: readonly string[], address: Address,
): Promise<{ won: (PostRead & { answer: { post: Status } }) | null; reads: PostRead[] }> {
  const reads: ReturnType<typeof ask>[] = [ask(servers[0]!, address)]
  if (servers[1] !== undefined) {
    let timer: ReturnType<typeof setTimeout> | undefined
    const wait = new Promise<void>((r) => { timer = setTimeout(r, FIRST_SERVER_MS) })
    await Promise.race([reads[0]!.done, wait])
    clearTimeout(timer)
    const first = reads[0]!.answer
    if (!first || !('post' in first)) reads.push(ask(servers[1], address))
  }
  const won = await Promise.any(reads.map(async (read) => {
    const answer = await read.done
    if (!('post' in answer)) throw answer.err
    return Object.assign(read, { answer })
  })).catch(() => null)
  return { won, reads }
}
