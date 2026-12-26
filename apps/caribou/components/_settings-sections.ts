import { html, type TemplateResult } from 'lit'
import './caribou-settings-appearance.js'
import './caribou-settings-timeline.js'
import './caribou-settings-keyboard.js'
import './caribou-settings-moderation.js'
import './caribou-settings-account.js'
import './caribou-signout-all.js'
import './caribou-settings-kept.js'
import './caribou-visit-switch.js'
import { countsVisits } from './_visit-count.js'
import './caribou-settings-about.js'

// The sections of /settings, in page order. `<caribou-settings>` renders each
// one as `<section id=${id}>` with an `<h2>` of `heading`, then `render()`.
//
// To add a section:
// 1. Write its element, `components/caribou-settings-<name>.ts`. It renders
//    only its controls: the heading comes from here. It is rendered in the
//    browser only (the page shows the settings after it has read the
//    session), so it may read storage when it connects, but never let a
//    storage error throw: `readPrefs` already catches. Save a
//    per-account preference with `updatePrefs(userKey, { … })` from
//    `@beatzball/caribou-state`, which keeps the other keys.
// 2. Import it above and add one entry below. `id` is also the URL fragment:
//    `/settings#<id>` scrolls to the section (`<caribou-settings>` handles it,
//    as the section is in its shadow root). Keep it short and stable.
// 3. A save can be refused (storage full or blocked). Then put the control
//    back to the stored value and say so in a polite status; see
//    `caribou-settings-timeline.ts`.
export interface SettingsSection {
  id: string
  heading: string
  render: () => TemplateResult
  /** Whether to show it. Absent: always. Asked in the browser only. */
  shown?: () => boolean
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    id: 'appearance',
    heading: 'Appearance',
    render: () => html`<caribou-settings-appearance></caribou-settings-appearance>`,
  },
  {
    id: 'timeline',
    heading: 'Timeline',
    render: () => html`<caribou-settings-timeline></caribou-settings-timeline>`,
  },
  {
    id: 'keyboard',
    heading: 'Keyboard',
    render: () => html`<caribou-settings-keyboard></caribou-settings-keyboard>`,
  },
  {
    id: 'moderation',
    heading: 'Moderation',
    render: () => html`<caribou-settings-moderation></caribou-settings-moderation>`,
  },
  {
    id: 'account',
    heading: 'Account',
    render: () => html`<caribou-settings-account></caribou-settings-account><caribou-signout-all></caribou-signout-all><caribou-settings-kept></caribou-settings-kept>`,
  },
  {
    id: 'privacy',
    heading: 'Privacy',
    shown: () => countsVisits(),
    render: () => html`<caribou-visit-switch></caribou-visit-switch>`,
  },
  {
    id: 'about',
    heading: 'About',
    render: () => html`<caribou-settings-about></caribou-settings-about>`,
  },
]
