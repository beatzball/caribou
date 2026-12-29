import { html } from 'lit'
import { customElement } from 'lit/decorators.js'
import { LitroPage, type LitroLocation } from '@beatzball/litro/runtime'
import { definePageData } from '@beatzball/litro'
import { getQuery } from 'nitro/h3'
import { DECIDED_ATTR, rootForwardTarget, replaceWithTimeline } from '../components/_root-forward.js'
import { NO_FRONT_POSTS, type FrontPosts } from '../components/_front-post.js'
import '../components/caribou-landing.js'

export interface IndexData {
  // `/?add`: a signed-in reader adds another account (the account menu's
  // "Add account" link). The server sees the query, so it renders the same
  // heading as the client.
  add: boolean
  popular: FrontPosts
}

export const pageData = definePageData<IndexData>(async (event) => {
  const add = getQuery(event).add !== undefined
  if (add) return { add, popular: NO_FRONT_POSTS }
  // Dynamic: no browser needs it. It answers at once with what is loaded, so
  // the sign-in never waits for another server.
  const { frontPosts } = await import('../server/lib/front-lists.js')
  return { add, popular: frontPosts() }
})

@customElement('page-index')
export class IndexPage extends LitroPage {
  // With an active account, `/` is its default timeline (issue 135). A full load of `/`
  // is decided by the head script, before anything can consume a stashed
  // sign-in error: it either left already or marked `<html>` to stay. So
  // this checks only a client-side navigation to `/`.
  override onBeforeEnter(location: LitroLocation) {
    const root = document.documentElement
    if (root.hasAttribute(DECIDED_ATTR)) {
      root.removeAttribute(DECIDED_ATTR)
    } else {
      let to: string | null = null
      try { to = rootForwardTarget(location.search, localStorage, sessionStorage) } catch { /* blocked */ }
      if (to) {
        replaceWithTimeline(to)
        return Promise.resolve()
      }
    }
    return super.onBeforeEnter(location)
  }

  override render() {
    const data = (this.serverData ?? { add: false, popular: NO_FRONT_POSTS }) as IndexData
    return html`
      <caribou-landing ?add=${data.add} .popular=${data.popular}></caribou-landing>
    `
  }
}

export default IndexPage
