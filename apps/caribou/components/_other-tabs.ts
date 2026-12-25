import { activeUser, followOtherTabs, K_SIGNED_OUT } from '@beatzball/caribou-state'
import { claimSignOut, type LandRequest } from './_switch-account.js'

/**
 * Follows what other tabs do to the accounts (state README, "Other tabs").
 * When the reader signed out of the account shown here in another tab, this
 * tab leaves too, as after its own sign-out: a shared computer must not keep
 * private posts on screen. Everything else changes only the account list.
 */
export function followAccounts(win: Window, land: (req: LandRequest) => void): void {
  const check = () => {
    const from = activeUser.peek()?.server ?? null
    if (followOtherTabs() !== 'signed-out') return
    // A Sign out click on this page meant the account that is gone.
    claimSignOut()
    land({ from })
  }
  win.addEventListener('storage', (e) => {
    if (e.key === null || e.key === 'caribou.users' || e.key === K_SIGNED_OUT) check()
  })
  // A frozen tab can miss the event.
  win.document.addEventListener('visibilitychange', () => {
    if (win.document.visibilityState === 'visible') check()
  })
}
