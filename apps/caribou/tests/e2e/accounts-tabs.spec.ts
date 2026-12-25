import { expect, test, type BrowserContext, type Page } from './_fixtures.js'

// Two tabs of one browser (#214), and the data a 401 leaves behind (#215).
// Only a sign-out that the reader asked for moves the other tabs. Every
// server here is fake: `context.route` answers for both pages.

const INSTANCE = 'example.social'
const ALICE = `alice@${INSTANCE}`
const BOB = `bob@${INSTANCE}`
const CAROL = `carol@${INSTANCE}`

const account = (username: string) => ({
  id: username, username, acct: username, display_name: username, avatar: '', avatar_static: '',
  url: `https://${INSTANCE}/@${username}`, header: '', header_static: '', note: '',
  followers_count: 0, following_count: 0, statuses_count: 0, locked: false, bot: false, discoverable: true,
  created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [],
})
const session = (userKey: string) => {
  const name = userKey.split('@')[0]!
  return { userKey, server: INSTANCE, token: name, generation: `GEN-${name}`, vapidKey: '', account: null, createdAt: 1 }
}

/** Tokens the fake server refuses, and what it was asked to post. */
interface Server { refused: Set<string>; posts: string[] }

// The first of `keys` is active.
async function setup(context: BrowserContext, keys: string[]): Promise<Server> {
  const server: Server = { refused: new Set(), posts: [] }
  await context.addInitScript((sessions) => {
    if (localStorage.getItem('__seeded')) return
    localStorage.setItem('__seeded', '1')
    localStorage.setItem('caribou.users', JSON.stringify(sessions.map((s) => [s.userKey, s])))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(sessions[0]!.userKey))
  }, keys.map(session))
  await context.route(`https://${INSTANCE}/api/**`, (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const token = (req.headers()['authorization'] ?? '').replace('Bearer ', '')
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (server.refused.has(token)) return json({ error: 'The access token was revoked' }, 401)
    if (req.method() === 'POST' && url.pathname === '/api/v1/statuses') {
      server.posts.push(token)
      return json({ error: 'no' }, 422)
    }
    if (url.pathname === '/api/v1/accounts/verify_credentials') return json(account(token))
    if (url.pathname === '/api/v1/timelines/home' && !url.searchParams.has('max_id') && !url.searchParams.has('since_id')) {
      return json([{
        id: '1', uri: `https://${INSTANCE}/1`, url: `https://${INSTANCE}/1`, created_at: '2024-01-01T00:00:00.000Z',
        account: account('dave'), content: `<p>private post for ${token}</p>`, visibility: 'private', sensitive: false,
        spoiler_text: '', media_attachments: [], mentions: [], tags: [], emojis: [], reblogs_count: 0,
        favourites_count: 0, replies_count: 0, favourited: false, reblogged: false, bookmarked: false, language: 'en',
      }])
    }
    return json([])
  })
  return server
}

async function open(page: Page, path = '/home') {
  await page.goto(path)
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
}

const privatePost = (page: Page, name: string) => page.getByText(`private post for ${name}`)

const rail = (page: Page) => page.locator('caribou-nav-rail')
const accounts = (page: Page) => rail(page).getByRole('button', { name: /^Accounts/ })
async function signOut(page: Page) {
  await accounts(page).click()
  await rail(page).locator('caribou-menu.account button.signout-btn').click()
}

async function draft(page: Page, text: string) {
  await page.getByRole('button', { name: 'New post' }).click()
  await page.getByRole('dialog', { name: 'New post' }).getByRole('textbox', { name: 'Post text' }).fill(text)
}

const local = (page: Page) => page.evaluate(() => ({
  keys: (JSON.parse(localStorage.getItem('caribou.users') ?? '[]') as [string][]).map(([k]) => k),
  active: JSON.parse(localStorage.getItem('caribou.activeUserKey') ?? 'null') as string | null,
  drafts: Object.keys(localStorage).filter((k) => k.startsWith('caribou.drafts.')),
  all: JSON.stringify({ ...localStorage }),
}))

/** Counts full page loads from now on. */
function loads(page: Page): () => number {
  let n = 0
  page.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) n++ })
  return () => n
}

// Gives the other tab time to act on a storage event that must do nothing.
const quiet = (page: Page) => page.waitForTimeout(500)

test('rule 1: a sign-out moves the other tab to the next account, and its open draft is not saved again', async ({ context }) => {
  const server = await setup(context, [ALICE, BOB])
  const [one, two] = [await context.newPage(), await context.newPage()]
  await open(one)
  await open(two)
  await expect(privatePost(one, 'alice')).toBeVisible()
  await draft(one, 'a secret draft')
  await signOut(two)
  await expect(privatePost(one, 'bob')).toBeVisible()
  await expect(privatePost(one, 'alice')).toHaveCount(0)
  await expect(privatePost(two, 'bob')).toBeVisible()
  const now = await local(one)
  expect([now.keys, now.active, now.drafts]).toEqual([[BOB], BOB, []])
  expect(now.all).not.toContain('a secret draft')
  expect(now.all).not.toContain('"token":"alice"')
  expect(server.posts).toEqual([])
})

test('rule 1: the last sign-out moves the other tab to the start page', async ({ context }) => {
  await setup(context, [ALICE])
  const [one, two] = [await context.newPage(), await context.newPage()]
  await open(one)
  await open(two)
  await expect(privatePost(one, 'alice')).toBeVisible()
  await signOut(two)
  await one.waitForURL((u) => u.pathname === '/')
  await expect(privatePost(one, 'alice')).toHaveCount(0)
  expect((await local(one)).keys).toEqual([])
})

test('rule 1: signed in again in another tab, then signed out there: this tab with the older sign-in leaves', async ({ context }) => {
  await setup(context, [ALICE])
  const [one, two] = [await context.newPage(), await context.newPage()]
  await open(one)
  await open(two)
  await expect(privatePost(one, 'alice')).toBeVisible()
  await draft(one, 'a secret draft')
  const loaded = loads(one)
  // As the page that ends a sign-in writes it; then the app loads.
  await two.evaluate((s) => {
    localStorage.setItem('caribou.users', JSON.stringify([[s.userKey, s]]))
  }, { ...session(ALICE), generation: 'GEN-2' })
  await open(two)
  await quiet(one)
  expect(loaded()).toBe(0)
  await signOut(two)
  await one.waitForURL((u) => u.pathname === '/')
  const now = await local(one)
  expect([now.keys, now.drafts]).toEqual([[], []])
  expect(now.all).not.toContain('a secret draft')
})

test('a page restored after a switch elsewhere keeps the account it shows', async ({ context }) => {
  await setup(context, [ALICE, BOB])
  const [one, two] = [await context.newPage(), await context.newPage()]
  await open(one)
  await open(two)
  const loaded = loads(one)
  await expect(privatePost(one, 'alice')).toBeVisible()
  // The browser under test keeps no page cache, so the event stands in for it.
  const restored = () => one.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })) })
  await accounts(two).click()
  await rail(two).getByRole('button', { name: /^Switch to @?bob/ }).click()
  await expect(privatePost(two, 'bob')).toBeVisible()
  await restored()
  await quiet(one)
  expect(loaded()).toBe(0)
  await expect(privatePost(one, 'alice')).toBeVisible()
  await expect(accounts(one)).toHaveAccessibleName(/alice/)
})

test('rule 2: a 401 in another tab leaves this one as it is, until its own next request', async ({ context }) => {
  const server = await setup(context, [ALICE, BOB])
  const [one, two] = [await context.newPage(), await context.newPage()]
  await open(one)
  await expect(privatePost(one, 'alice')).toBeVisible()
  await draft(one, 'half a post')
  const loaded = loads(one)
  server.refused.add('alice')
  await open(two)
  await expect(privatePost(two, 'bob')).toBeVisible()
  await quiet(one)
  expect(loaded()).toBe(0)
  await expect(privatePost(one, 'alice')).toBeVisible()
  const dialog = one.getByRole('dialog', { name: 'New post' })
  await expect(dialog.getByRole('textbox', { name: 'Post text' })).toHaveValue('half a post')
  // Its next request: the reader sends the post, and gets the usual 401 landing.
  await dialog.getByRole('button', { name: 'Post', exact: true }).click()
  await expect(privatePost(one, 'bob')).toBeVisible()
  const now = await local(one)
  expect([now.keys, now.drafts]).toEqual([[BOB], [`caribou.drafts.${ALICE}`]])
  expect(now.all).toContain('half a post')
})

test('rule 3: a switch, or a sign-out of an account this tab does not show, changes nothing here', async ({ context }) => {
  await setup(context, [ALICE, BOB, CAROL])
  const [one, two] = [await context.newPage(), await context.newPage()]
  await open(one)
  await open(two)
  await expect(privatePost(one, 'alice')).toBeVisible()
  const loaded = loads(one)
  await accounts(two).click()
  await rail(two).getByRole('button', { name: /^Switch to @?bob/ }).click()
  await expect(privatePost(two, 'bob')).toBeVisible()
  await signOut(two)
  await expect(privatePost(two, 'carol')).toBeVisible()
  await quiet(one)
  expect(loaded()).toBe(0)
  await expect(privatePost(one, 'alice')).toBeVisible()
  await accounts(one).click()
  await expect(rail(one).getByRole('button', { name: /^Switch to/ })).toHaveCount(1)
  // A switch here does not bring bob's token back.
  await rail(one).getByRole('button', { name: /^Switch to @?carol/ }).click()
  await expect(privatePost(one, 'carol')).toBeVisible()
  expect((await local(one)).keys).toEqual([ALICE, CAROL])
})

test('rule 4: a sign-in in another tab only adds to the list', async ({ context }) => {
  await setup(context, [ALICE])
  const [one, two] = [await context.newPage(), await context.newPage()]
  await open(one)
  await open(two)
  await expect(privatePost(one, 'alice')).toBeVisible()
  const loaded = loads(one)
  // As the page that ends a sign-in writes it (signin-complete-page.ts).
  await two.evaluate((bob) => {
    const list = JSON.parse(localStorage.getItem('caribou.users')!) as unknown[]
    localStorage.setItem('caribou.users', JSON.stringify([...list, [bob.userKey, bob]]))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(bob.userKey))
  }, session(BOB))
  await quiet(one)
  expect(loaded()).toBe(0)
  await expect(privatePost(one, 'alice')).toBeVisible()
  await accounts(one).click()
  await expect(rail(one).getByRole('button', { name: /^Switch to @?bob/ })).toBeVisible()
  // The page inside the app still belongs to alice.
  await one.keyboard.press('Escape')
  await rail(one).getByRole('link', { name: /^Notifications/ }).click()
  await one.waitForURL('**/notifications')
  await expect(one.getByText('Sign in to continue')).toHaveCount(0)
})

test('kept data: listed in Settings after a 401, also with no account left, and deleted after a question', async ({ context }) => {
  const server = await setup(context, [ALICE])
  const page = await context.newPage()
  await open(page)
  await draft(page, 'half a post')
  await page.keyboard.press('Escape')
  server.refused.add('alice')
  await page.goto('/home')
  await page.waitForURL((u) => u.pathname === '/')
  await open(page, '/settings')
  const kept = page.locator('caribou-settings-kept')
  await expect(kept).toContainText(`@${ALICE}`)
  await expect(kept).toContainText('1 draft')
  const remove = kept.getByRole('button', { name: `Delete the data of @${ALICE}` })
  await remove.click()
  const ask = page.getByRole('dialog', { name: `Delete the data of @${ALICE}?` })
  await ask.getByRole('button', { name: 'Cancel' }).click()
  expect((await local(page)).drafts).toHaveLength(1)
  await remove.click()
  await ask.getByRole('button', { name: 'Delete' }).click()
  await expect(kept.getByRole('status')).toHaveText(`Deleted the data of @${ALICE}.`)
  await expect(remove).toHaveCount(0)
  expect(Object.keys(JSON.parse((await local(page)).all) as object).filter((k) => k.includes(ALICE))).toEqual([])
})
