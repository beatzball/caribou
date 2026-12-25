import { expect, test, type Page } from './_fixtures.js'

// The follower lists (app README, "Follower lists"). The browser reads them,
// so every server here is a `page.route` answer.
const HOST = 'lists.zz'
const account = (id: string, username: string, over = {}) => ({
  id, username, acct: username, display_name: username.toUpperCase(),
  avatar: `https://${HOST}/a.png`, avatar_static: `https://${HOST}/a.png`, header: '', header_static: '',
  url: `https://${HOST}/@${username}`, note: '', followers_count: 3, following_count: 2, statuses_count: 0,
  locked: false, bot: false, created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [], ...over,
})
const BOB = account('b1', 'bob')

async function answer(page: Page, seen: { path: string; auth: string | null }[] = []) {
  await page.route(`https://${HOST}/api/**`, async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    seen.push({ path: url.pathname + url.search, auth: (await req.allHeaders()).authorization ?? null })
    const headers: Record<string, string> = {
      'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'Link',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    let body: unknown = []
    if (url.pathname === '/api/v1/accounts/lookup') body = BOB
    else if (url.pathname === '/api/v1/accounts/relationships') {
      body = url.searchParams.getAll('id[]').map((id) => ({ id, following: false, requested: false, blocking: false, followed_by: false }))
    } else if (url.pathname === '/api/v1/accounts/b1/followers') {
      if (url.searchParams.get('max_id')) body = [account('d1', 'dan')]
      else {
        body = [account('c1', 'carol'), account('e1', 'eve')]
        headers.link = `<https://${HOST}/api/v1/accounts/b1/followers?max_id=77>; rel="next"`
      }
    }
    return route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(body) })
  })
  return seen
}

async function settled(page: Page) {
  await page.waitForSelector('litro-outlet[data-litro-settled]', { state: 'attached' })
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
}

const signIn = (page: Page) => page.addInitScript(([host, me]) => {
  const session = { userKey: `bob@${host}`, server: host, token: 'TOKEN', vapidKey: '', account: me, createdAt: 1 }
  localStorage.setItem('caribou.users', JSON.stringify([[session.userKey, session]]))
  localStorage.setItem('caribou.activeUserKey', JSON.stringify(session.userKey))
}, [HOST, BOB] as const)

test('signed out: the list, the next page on request, and a private list', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  const seen = await answer(page)
  await page.goto(`/@bob@${HOST}/followers`)
  await settled(page)
  await expect(page).toHaveTitle('Followers · Caribou')
  const names = page.locator('caribou-follow-list .account .acct')
  await expect(names).toHaveText([`@carol@${HOST}`, `@eve@${HOST}`])
  await expect(page.locator('caribou-follow-list caribou-button.follow')).toHaveCount(0)
  await page.getByRole('button', { name: 'More people' }).click()
  await expect(names).toHaveText([`@carol@${HOST}`, `@eve@${HOST}`, `@dan@${HOST}`])
  await expect(page.getByRole('button', { name: 'More people' })).toHaveCount(0)

  // Two follows by the count, none in the answer: the account hides them.
  await page.getByRole('link', { name: 'Following', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/@bob@${HOST}/following$`))
  await expect(page.getByText('This list is not available here.')).toBeVisible()
  expect(seen.every((r) => r.auth === null)).toBe(true)
  expect(errors).toEqual([])
})

test('signed in: a count on the profile opens the list, with Follow buttons', async ({ page }) => {
  await signIn(page)
  await answer(page)
  await page.goto('/@me')
  await settled(page)
  await page.locator('caribou-profile-header .counts a', { hasText: 'Followers' }).click()
  await expect(page).toHaveURL(new RegExp(`/@bob@${HOST}/followers$`))
  const row = page.locator('caribou-follow-list .account').first()
  await expect(row.locator('caribou-button.follow')).toHaveAttribute('data-state', 'follow')
  await row.locator('a.who').click()
  await expect(page).toHaveURL(new RegExp(`/@carol@${HOST}$`))
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('the page says that the list needs it', async ({ page }) => {
    await page.goto(`/@bob@${HOST}/followers`)
    await expect(page.getByRole('heading', { name: 'Followers' })).toBeVisible()
    await expect(page.getByText('This list needs JavaScript.')).toBeVisible()
    await expect(page.getByText('Loading…')).toBeHidden()
  })
})
