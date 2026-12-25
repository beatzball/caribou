import { expect, test, type Page } from './_fixtures.js'
import { checkComposeHistory } from './_compose-scroll.js'
import { expectComposeAlert, LONG_COMPOSE_ERROR } from './_compose-a11y.js'
import { onConsoleError } from './_console.js'

const INSTANCE = 'example.social'
const AVATAR = `https://${INSTANCE}/a.png`

const ALICE = {
  id: 'a1', username: 'alice', acct: 'alice', display_name: 'Alice Example',
  avatar: AVATAR, avatar_static: AVATAR,
  url: `https://${INSTANCE}/@alice`, header: '', header_static: '', note: '',
  followers_count: 0, following_count: 0, statuses_count: 1, locked: false, bot: false,
  discoverable: true, created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [],
}

function makeStatus(id: string, content: string) {
  return {
    id, uri: `https://${INSTANCE}/@alice/${id}`, url: `https://${INSTANCE}/@alice/${id}`,
    created_at: '2024-01-01T00:00:00.000Z', account: ALICE, content,
    visibility: 'public', sensitive: false, spoiler_text: '',
    media_attachments: [], mentions: [], tags: [], emojis: [],
    reblogs_count: 0, favourites_count: 0, replies_count: 0,
    favourited: false, reblogged: false, bookmarked: false, language: 'en',
  }
}

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

function collectErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  onConsoleError(page, (m) => {
    errors.push(`console: ${m.text()}`)
  })
  return errors
}

async function gotoSettled(page: Page, path: string) {
  await page.goto(path)
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
}

// `account: null` is what sign-in stores (`server/lib/signin-complete-page.ts`);
// the app loads the account afterwards.
async function seedSession(page: Page, account: typeof ALICE | null = ALICE) {
  const session = {
    userKey: `alice@${INSTANCE}`, server: INSTANCE, token: 'TOKEN',
    vapidKey: '', account, createdAt: 1,
  }
  await page.addInitScript((data) => {
    if (localStorage.getItem('caribou.__seeded__') === '1') return
    localStorage.setItem('caribou.users', JSON.stringify([[data.userKey, data]]))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(data.userKey))
    localStorage.setItem('caribou.__seeded__', '1')
  }, session)
}

interface Posted { body: Record<string, unknown>; key: string | undefined }

async function mockApi(page: Page): Promise<Posted[]> {
  const posted: Posted[] = []
  await page.route('**/a.png', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }))
  await page.route('**/api/v1/timelines/home*', (route) => {
    const u = new URL(route.request().url())
    const body = u.searchParams.get('since_id') || u.searchParams.get('max_id')
      ? [] : [makeStatus('a', '<p>first post</p>')]
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.route('**/api/v2/instance', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      domain: INSTANCE,
      configuration: { statuses: { max_characters: 50, max_media_attachments: 4 }, media_attachments: {} },
    }),
  }))
  await page.route('**/api/v1/statuses', (route) => {
    const req = route.request()
    posted.push({ body: req.postDataJSON() as Record<string, unknown>, key: req.headers()['idempotency-key'] })
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify(makeStatus('new', '<p>posted</p>')),
    })
  })
  return posted
}

test('n opens compose; Ctrl+Enter posts the right body and closes it', async ({ page }) => {
  await seedSession(page)
  const posted = await mockApi(page)
  const errors = collectErrors(page)
  await gotoSettled(page, '/home')
  await expect(page.getByText('first post')).toBeVisible()

  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog', { name: 'New post' })
  await expect(dialog).toBeVisible()
  const text = dialog.getByRole('textbox', { name: 'Post text' })
  await expect(text).toBeFocused()
  await text.fill('hello from caribou')
  // The limit comes from the instance: 50 - 18.
  await expect(dialog.locator('.count')).toHaveText('32')
  await dialog.getByLabel('Visibility').selectOption('unlisted')
  await text.press('ControlOrMeta+Enter')

  await expect(dialog).toBeHidden()
  expect(posted).toHaveLength(1)
  expect(posted[0]!.body).toEqual({ status: 'hello from caribou', visibility: 'unlisted' })
  expect(posted[0]!.key).toMatch(/^[0-9a-f-]{36}$/)
  // The draft is gone once posted.
  expect(await page.evaluate(() => localStorage.getItem('caribou.drafts.alice@example.social'))).toBeNull()
  expect(errors).toEqual([])
})

test('the New post button opens compose, and Esc keeps the draft', async ({ page }) => {
  await seedSession(page)
  await mockApi(page)
  await gotoSettled(page, '/home')
  await page.getByRole('button', { name: 'New post' }).click()
  const dialog = page.getByRole('dialog', { name: 'New post' })
  await dialog.getByRole('textbox', { name: 'Post text' }).fill('not done yet')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await page.getByRole('button', { name: 'New post' }).click()
  await expect(dialog.getByRole('textbox', { name: 'Post text' })).toHaveValue('not done yet')
})

test('a reply shows the post, prefills the mentions and sends in_reply_to_id', async ({ page }) => {
  await seedSession(page)
  const posted = await mockApi(page)
  await gotoSettled(page, '/home')
  // Until cards carry a reply button, open the dialog the way they will.
  await page.evaluate(() => {
    const bob = { id: 'b1', acct: 'bob@example.net', username: 'bob', displayName: 'Bob' }
    window.dispatchEvent(new CustomEvent('caribou:compose', {
      detail: {
        inReplyTo: {
          id: '42', content: '<p>what do you think?</p>', visibility: 'unlisted', spoilerText: '',
          account: bob, mentions: [{ acct: 'alice' }, { acct: 'carol' }],
        },
      },
    }))
  })
  const dialog = page.getByRole('dialog', { name: 'Reply' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('what do you think?')).toBeVisible()
  const text = dialog.getByRole('textbox', { name: 'Post text' })
  await expect(text).toHaveValue('@bob@example.net @carol ')
  await text.press('End')
  await text.pressSequentially('sounds good')
  await dialog.getByRole('button', { name: 'Reply' }).click()
  await expect(dialog).toBeHidden()
  expect(posted[0]!.body).toEqual({
    status: '@bob@example.net @carol sounds good', visibility: 'unlisted', in_reply_to_id: '42',
  })
})

test('a failed post keeps the dialog open with the draft', async ({ page }) => {
  await seedSession(page)
  await mockApi(page)
  await page.route('**/api/v1/statuses', (route) => route.fulfill({
    status: 422, contentType: 'application/json',
    body: JSON.stringify({ error: 'Validation failed: try again' }),
  }))
  await gotoSettled(page, '/home')
  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog', { name: 'New post' })
  await dialog.getByRole('textbox', { name: 'Post text' }).fill('keep this')
  await dialog.getByRole('button', { name: 'Post', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Post', exact: true })).toBeEnabled()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('textbox', { name: 'Post text' })).toHaveValue('keep this')
})

test('plain Enter in the content warning field does not publish', async ({ page }) => {
  await seedSession(page)
  const posted = await mockApi(page)
  await gotoSettled(page, '/home')
  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog', { name: 'New post' })
  await dialog.getByRole('textbox', { name: 'Post text' }).fill('body')
  await dialog.getByRole('button', { name: 'Content warning' }).click()
  const cw = dialog.getByRole('textbox', { name: 'Content warning' })
  await cw.fill('spoiler')
  await cw.press('Enter')
  // Give a stray submit time to reach the network.
  await page.waitForTimeout(300)
  expect(posted).toHaveLength(0)
  await expect(dialog).toBeVisible()
})

test('the content warning icon button opens the warning field', async ({ page }) => {
  await seedSession(page)
  await mockApi(page)
  await gotoSettled(page, '/home')
  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog', { name: 'New post' })
  const toggle = dialog.getByRole('button', { name: 'Content warning' })
  await expect(toggle).toHaveAttribute('title', 'Content warning')
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(dialog.getByRole('textbox', { name: 'Content warning' })).toHaveCount(0)
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByRole('textbox', { name: 'Content warning' })).toBeVisible()
  const box = await toggle.boundingBox()
  expect(box!.width).toBeGreaterThanOrEqual(24)
  expect(box!.height).toBeGreaterThanOrEqual(24)
})

for (const key of ['Enter', 'Space']) {
  test(`${key} on the focused media picker opens the file chooser`, async ({ page }) => {
    await seedSession(page)
    await mockApi(page)
    // Start waiting before the page loads. Playwright tells the browser to
    // catch file choosers when the wait starts, and does not wait for the
    // browser to agree. The key press below is one quick step, so on a
    // busy machine it can open the chooser before the browser catches it,
    // and the event never comes.
    const chooser = page.waitForEvent('filechooser')
    await gotoSettled(page, '/home')
    await page.keyboard.press('n')
    const picker = page.getByRole('dialog', { name: 'New post' }).getByLabel('Add images or video')
    await picker.focus()
    await expect(picker).toBeFocused()
    await page.keyboard.press(key)
    await chooser
  })
}

test('the media button uploads the file the picker returns', async ({ page }) => {
  await seedSession(page)
  await mockApi(page)
  await page.route('**/api/v2/media', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ id: 'm1', type: 'image', url: AVATAR, preview_url: AVATAR, description: null }),
  }))
  await gotoSettled(page, '/home')
  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog', { name: 'New post' })
  const chooser = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: 'Add images or video' }).click()
  await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: PIXEL })
  await expect(dialog.getByRole('list', { name: 'Attachments' }).getByRole('textbox', { name: 'Alt text' })).toHaveCount(1)
  await expect(dialog.getByRole('button', { name: 'Post', exact: true })).toBeEnabled()
})

test('a failed upload offers Retry and Remove; Cancel closes from the keyboard', async ({ page }) => {
  await seedSession(page)
  await mockApi(page)
  let uploads = 0
  await page.route('**/api/v2/media', (route) => {
    uploads++
    if (uploads === 1) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"boom"}' })
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ id: 'm1', type: 'image', url: AVATAR, preview_url: AVATAR, description: null }),
    })
  })
  await gotoSettled(page, '/home')
  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog', { name: 'New post' })
  const chooser = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: 'Add images or video' }).click()
  await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: PIXEL })
  const list = dialog.getByRole('list', { name: 'Attachments' })
  await expect(list.getByRole('status')).toHaveText('Upload failed')
  await expectComposeAlert(page, dialog, 'Upload failed: boom')
  await list.getByRole('button', { name: 'Retry' }).click()
  await expect(list.getByRole('button', { name: 'Retry' })).toHaveCount(0)
  // Only a pending item has a status line, so this waits for the retry to land.
  await expect(list.getByRole('status')).toHaveCount(0)
  await expect(list.locator('[data-media="m1"]')).toHaveCount(1)
  await list.getByRole('button', { name: 'Remove' }).click()
  await expect(dialog.getByRole('list', { name: 'Attachments' })).toHaveCount(0)

  await dialog.getByRole('textbox', { name: 'Post text' }).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
})

test('each attachment control names its place and file, even when two files share a name', async ({ page }) => {
  await seedSession(page)
  await mockApi(page)
  let uploads = 0
  await page.route('**/api/v2/media', (route) => {
    uploads++
    // The second file fails, so one item is uploaded and one is pending.
    if (uploads === 2) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"boom"}' })
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ id: `m${uploads}`, type: 'image', url: AVATAR, preview_url: AVATAR, description: null }),
    })
  })
  await gotoSettled(page, '/home')
  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog', { name: 'New post' })
  const list = dialog.getByRole('list', { name: 'Attachments' })
  // A phone's photo picker gives every photo the same name.
  for (const count of [1, 2]) {
    const chooser = page.waitForEvent('filechooser')
    await dialog.getByRole('button', { name: 'Add images or video' }).click()
    await (await chooser).setFiles({ name: 'image.png', mimeType: 'image/png', buffer: PIXEL })
    await expect(list.getByRole('listitem')).toHaveCount(count)
  }
  await expect(list.getByRole('status')).toHaveText('Upload failed')
  const exact = (name: string) => ({ name, exact: true })
  await expect(list.getByRole('button', exact('Remove image 1, image.png'))).toHaveCount(1)
  await expect(list.getByRole('button', exact('Remove image 2, image.png'))).toHaveCount(1)
  await expect(list.getByRole('button', exact('Retry image 2, image.png'))).toHaveCount(1)
  await expect(list.getByRole('textbox', exact('Alt text for image 1, image.png'))).toHaveCount(1)
  await expect(list.getByRole('textbox', exact('Alt text for image 2, image.png'))).toHaveCount(1)

  // The place and file name are for screen readers. The visible text stays
  // "Remove": the extra text is clipped to a 1px box.
  const remove = list.locator('[data-media="m1"] [data-action="remove-media"]')
  const hidden = remove.locator('.visually-hidden')
  await expect(hidden).toHaveText('image 1, image.png')
  const box = await hidden.boundingBox()
  expect(box!.width).toBeLessThanOrEqual(1)
  expect(box!.height).toBeLessThanOrEqual(1)

  // The file name is stored with the draft, so it is still there after a reload.
  await page.reload()
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await page.keyboard.press('n')
  await expect(list.getByRole('button', exact('Remove image 1, image.png'))).toHaveCount(1)
})

test('a stored draft with no file names names each item by kind and place, and renumbers', async ({ page }) => {
  await seedSession(page)
  await mockApi(page)
  await page.addInitScript((key) => {
    if (sessionStorage.getItem('draft-seeded')) return
    sessionStorage.setItem('draft-seeded', '1')
    const media = (id: string, type: string) =>
      ({ id, type, url: 'https://example.social/a.png', previewUrl: null, description: '' })
    localStorage.setItem(key, JSON.stringify({
      new: {
        text: '', spoilerText: '', cw: false, visibility: 'public', inReplyToId: null,
        idempotencyKey: 'k1', media: [media('m1', 'image'), media('m2', 'video'), media('m3', 'image')],
      },
    }))
  }, `caribou.drafts.alice@${INSTANCE}`)
  await gotoSettled(page, '/home')
  await page.keyboard.press('n')
  const list = page.getByRole('dialog', { name: 'New post' }).getByRole('list', { name: 'Attachments' })
  const remove = list.getByRole('button')
  const alt = list.getByRole('textbox')
  await expect(remove).toHaveCount(3)
  await expect(remove.nth(0)).toHaveAccessibleName('Remove image 1')
  await expect(remove.nth(1)).toHaveAccessibleName('Remove video 2')
  await expect(remove.nth(2)).toHaveAccessibleName('Remove image 3')
  await expect(alt.nth(1)).toHaveAccessibleName('Alt text for video 2')

  // Removing the first item moves the others up a place.
  await remove.nth(0).click()
  await expect(remove).toHaveCount(2)
  await expect(remove.nth(0)).toHaveAccessibleName('Remove video 1')
  await expect(remove.nth(1)).toHaveAccessibleName('Remove image 2')
  await expect(alt.nth(0)).toHaveAccessibleName('Alt text for video 1')
  await expect(alt.nth(1)).toHaveAccessibleName('Alt text for image 2')
})

test('Tab stops once on each toolbar control; Space on Post publishes', async ({ page }) => {
  await seedSession(page)
  const posted = await mockApi(page)
  await gotoSettled(page, '/home')
  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog', { name: 'New post' })
  await dialog.getByRole('textbox', { name: 'Post text' }).fill('by keyboard')
  const order: string[] = []
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab')
    order.push(await page.evaluate(() => {
      let el = document.activeElement
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
      if (!el) return ''
      const own = el.getAttribute('aria-label') ?? (el.id || null)
      if (own) return own
      // A slotted label lives on the host, outside the shadow root.
      const root = el.getRootNode()
      return (root instanceof ShadowRoot ? root.host : el).textContent!.trim()
    }))
  }
  expect(order).toEqual(['Add images or video', 'Poll', 'Content warning', 'compose-visibility', 'Post'])
  await page.keyboard.press('Space')
  await expect(dialog).toBeHidden()
  expect(posted).toHaveLength(1)
  expect(posted[0]!.body).toEqual({ status: 'by keyboard', visibility: 'public' })
})

test('Post is busy, not disabled, while it sends', async ({ page }) => {
  await seedSession(page)
  await mockApi(page)
  let release!: () => void
  const held = new Promise<void>((r) => { release = r })
  let calls = 0
  await page.route('**/api/v1/statuses', async (route) => {
    calls += 1
    await held
    await route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify(makeStatus('new', '<p>posted</p>')),
    })
  })
  await gotoSettled(page, '/home')
  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog', { name: 'New post' })
  await dialog.getByRole('textbox', { name: 'Post text' }).fill('slow')
  await dialog.getByRole('button', { name: 'Post', exact: true }).focus()
  await page.keyboard.press('Enter')
  const busy = dialog.getByRole('button', { name: 'Posting…' })
  await expect(busy).toHaveAttribute('aria-busy', 'true')
  await expect(busy).toBeFocused()
  // A second press while busy sends nothing more.
  await page.keyboard.press('Enter')
  release()
  await expect(dialog).toBeHidden()
  expect(calls).toBe(1)
})

test('signed out: no New post button and n does nothing', async ({ page }) => {
  await page.route('**/a.png', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }))
  const errors = collectErrors(page)
  await gotoSettled(page, '/home')
  await expect(page.getByRole('button', { name: 'New post' })).toHaveCount(0)
  await page.keyboard.press('n')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a fresh sign-in (no stored account yet): cards load, New post and Reply open', async ({ page }) => {
  await seedSession(page, null)
  await mockApi(page)
  // The account never loads, so every reader must cope with null.
  await page.route('**/api/v1/accounts/verify_credentials', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"down"}' }))
  const errors = collectErrors(page)
  await gotoSettled(page, '/home')
  await expect(page.getByText('first post')).toBeVisible()

  await page.getByRole('button', { name: 'New post' }).click()
  const dialog = page.getByRole('dialog', { name: 'New post' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Visibility')).toHaveValue('public')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  // Alice's own post: the reply does not mention her.
  await page.getByRole('button', { name: 'Reply' }).first().click()
  const reply = page.getByRole('dialog', { name: 'Reply' })
  await expect(reply).toBeVisible()
  await expect(reply.getByRole('textbox', { name: 'Post text' })).toHaveValue('')
  // The 500 above is the only expected error.
  expect(errors.filter((e) => !e.includes('500'))).toEqual([])
})

test('a fresh sign-in loads the account once, and compose then uses its default visibility', async ({ page }) => {
  await seedSession(page, null)
  await mockApi(page)
  let calls = 0
  await page.route('**/api/v1/accounts/verify_credentials', (route) => {
    calls += 1
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ ...ALICE, source: { privacy: 'unlisted', note: '', fields: [] } }),
    })
  })
  const errors = collectErrors(page)
  await gotoSettled(page, '/home')
  await expect.poll(() => page.evaluate(() =>
    (JSON.parse(localStorage.getItem('caribou.users') ?? '[]') as [string, { account: { id: string } | null }][])[0]?.[1].account?.id,
  )).toBe('a1')
  await page.getByRole('button', { name: 'New post' }).click()
  const dialog = page.getByRole('dialog', { name: 'New post' })
  await expect(dialog.getByLabel('Visibility')).toHaveValue('unlisted')

  // A reload finds the stored account and does not ask again.
  await page.reload()
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await expect(page.getByText('first post')).toBeVisible()
  expect(calls).toBe(1)
  expect(errors).toEqual([])
})

test('compose rule 3: native wheel cannot move the page; closing restores its position without a layout jump', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await seedSession(page)
  await mockApi(page)
  await gotoSettled(page, '/home')
  // Make the otherwise short fixture timeline scrollable.
  await page.locator('caribou-timeline').evaluate((timeline) => { timeline.style.minHeight = '3000px' })
  await page.evaluate(() => window.scrollTo(0, 400))
  const card = page.locator('caribou-status-card').first()
  const before = (await card.boundingBox())!
  const rail = page.locator('caribou-nav-rail nav')
  const railBefore = await rail.boundingBox()
  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog', { name: 'New post' })
  await expect(dialog).toBeVisible()
  expect(await rail.boundingBox()).toEqual(railBefore)
  const locked = (await card.boundingBox())!
  expect(locked.x).toBeCloseTo(before.x, 0)
  expect(locked.y).toBeCloseTo(before.y, 0)
  expect(locked.width).toBeCloseTo(before.width, 0)
  const sheet = (await dialog.boundingBox())!
  const viewport = page.viewportSize()!
  expect(sheet.width).toBeLessThan(viewport.width)
  expect(sheet.y + sheet.height / 2).toBeCloseTo(viewport.height / 2, 0)
  await page.mouse.move(5, 5)
  await page.mouse.wheel(0, 600)
  await page.waitForTimeout(200)
  expect((await card.boundingBox())!.y).toBeCloseTo(locked.y, 0)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(400)
  const after = (await card.boundingBox())!
  expect(after.x).toBeCloseTo(before.x, 0)
  expect(after.width).toBeCloseTo(before.width, 0)
  expect(await rail.boundingBox()).toEqual(railBefore)
})

test('compose rule 3: Back then Forward restores the reading position with the real router', async ({ page }) => {
  await checkComposeHistory(page)
})

test('compose touch behavior: native header swipes preserve the page position while the sheet is open', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Native swipe input uses Chromium CDP; WebKit has tap automation only.')
  await page.setViewportSize({ width: 393, height: 852 })
  const input = await page.context().newCDPSession(page)
  await input.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  const swipe = async (startY = 600, endY = 300) => {
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: startY }] })
    for (let i = 1; i <= 10; i++) {
      await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: startY + (endY - startY) * i / 10 }] })
      await page.waitForTimeout(20)
    }
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.evaluate(() => new Promise<void>((resolve) => {
      let previous = window.scrollY
      let stableFrames = 0
      let stableSince = performance.now()
      const sample = () => {
        const current = window.scrollY
        stableFrames = current === previous ? stableFrames + 1 : 0
        if (current !== previous) stableSince = performance.now()
        previous = current
        // Near the end of a fling, rounded scrollY can pause for several
        // frames before its final pixel. Require a quiet interval as well.
        if (stableFrames >= 3 && performance.now() - stableSince >= 200) resolve()
        else requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    }))
  }
  await seedSession(page)
  await mockApi(page)
  await gotoSettled(page, '/home')
  await page.locator('caribou-timeline').evaluate((timeline) => { timeline.style.minHeight = '4000px' })
  await page.evaluate(() => window.scrollTo(0, 400))
  // A control gesture proves this input drives the browser's native scroll.
  await swipe()
  // Capture and open in one browser task so momentum cannot advance
  // between separate evaluations of the baseline and the compose event.
  const before = await page.evaluate(() => {
    const y = window.scrollY
    window.dispatchEvent(new CustomEvent('caribou:compose'))
    return y
  })
  expect(before).toBeGreaterThan(400)
  const dialog = page.getByRole('dialog', { name: 'New post' })
  await expect(dialog).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(before)
  const header = (await dialog.locator('header').boundingBox())!
  const startY = header.y + header.height / 2
  // Start on the non-scrolling header. This checks the combined native
  // modal/overscroll behavior, not the root lock in isolation.
  await swipe(startY, startY + 300)
  expect(await page.evaluate(() => window.scrollY)).toBe(before)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => window.scrollY)).toBe(before)
  await swipe()
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before)
})


for (const rejection of ['Fixture rejection: try again', LONG_COMPOSE_ERROR]) {
  test(`compose rule 5: a ${rejection.length}-character send error stays in the modal AX tree and permits retry`, async ({ page }) => {
    if (rejection === LONG_COMPOSE_ERROR) {
      await page.setViewportSize({ width: 393, height: 852 })
      await page.addInitScript(() => {
        const viewport = Object.assign(new EventTarget(), { height: 300, offsetTop: 90 })
        Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
      })
    }
    await seedSession(page)
    const posted = await mockApi(page)
    let reject = true
    await page.route('**/api/v1/statuses', (route) => reject
      ? route.fulfill({ status: 422, json: { error: rejection } })
      : route.fallback())
    await gotoSettled(page, '/home')
    await page.keyboard.press('n')
    const dialog = page.getByRole('dialog', { name: 'New post' })
    const text = dialog.getByRole('textbox', { name: 'Post text' })
    await text.fill('keep my draft')
    await dialog.getByRole('button', { name: 'Post', exact: true }).click()
    await expectComposeAlert(page, dialog, `Could not post: ${rejection.trim()}`)
    await expect(text).toHaveValue('keep my draft')
    await expect(dialog.getByRole('button', { name: 'Post', exact: true })).toBeEnabled()
    reject = false
    await dialog.getByRole('button', { name: 'Post', exact: true }).click()
    await expect(dialog).toBeHidden()
    expect(posted).toHaveLength(1)
  })
}
