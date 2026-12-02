import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LitElement } from 'lit'
import '../caribou-settings-appearance.js'
import { CaribouAccentPicker } from '../caribou-accent-picker.js'
import { accent, startAccent } from '../_accent.js'

async function settle(el: LitElement) {
  while (!(await el.updateComplete)) { /* follow-up update */ }
}

// The Appearance section with its accent picker, both settled.
async function mount() {
  const section = document.createElement('caribou-settings-appearance') as LitElement
  document.body.append(section)
  await settle(section)
  const picker = section.shadowRoot!.querySelector('caribou-accent-picker') as LitElement
  await settle(picker)
  return { section, picker }
}

const radios = (picker: LitElement) => [...picker.shadowRoot!.querySelectorAll<HTMLInputElement>('input[name="accent"]')]
// What a screen reader names each radio: its label's text, less the
// hidden swatch.
const nameOf = (input: HTMLInputElement) => {
  const label = input.closest('label')!
  return [...label.childNodes]
    .filter((n) => !(n instanceof Element && n.getAttribute('aria-hidden') === 'true'))
    .map((n) => n.textContent).join('').trim()
}

function pick(input: HTMLInputElement) {
  input.checked = true
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('caribou-accent-picker in Settings > Appearance', () => {
  afterEach(() => {
    document.body.replaceChildren()
    localStorage.clear()
    document.documentElement.removeAttribute('data-accent')
    accent.value = 'blue'
    vi.restoreAllMocks()
  })

  it('is one named radio group of six colors, blue checked by default', async () => {
    const { picker } = await mount()
    const group = picker.shadowRoot!.querySelector('fieldset')!
    expect(group.querySelector('legend')!.textContent).toBe('Accent color')
    const list = radios(picker)
    expect(list.map((r) => r.value)).toEqual(['blue', 'purple', 'pink', 'red', 'orange', 'green'])
    expect(list.map(nameOf)).toEqual(['Blue', 'Purple', 'Pink', 'Red', 'Orange', 'Green'])
    expect(list.every((r) => group.contains(r) && r.type === 'radio')).toBe(true)
    expect(list.find((r) => r.checked)?.value).toBe('blue')
    // Each swatch shows its own color token, so it follows the theme.
    expect(list.map((r) => r.closest('label')!.dataset.accent)).toEqual(list.map((r) => r.value))
    const css = [CaribouAccentPicker.styles].flat(Infinity).map(String).join('\n')
    for (const r of list) expect(css).toContain(`label[data-accent="${r.value}"] { --swatch: var(--accent-${r.value}); }`)
  })

  it('shows the stored color as checked', async () => {
    localStorage.setItem('caribou.accent', 'orange')
    const { picker } = await mount()
    expect(radios(picker).find((r) => r.checked)?.value).toBe('orange')
  })

  it('a pick applies at once, for this device only', async () => {
    const { picker } = await mount()
    pick(radios(picker)[2]!)
    await settle(picker)
    expect(localStorage.getItem('caribou.accent')).toBe('pink')
    expect(document.documentElement.getAttribute('data-accent')).toBe('pink')
    expect(radios(picker).find((r) => r.checked)?.value).toBe('pink')
    pick(radios(picker)[0]!)
    expect(localStorage.getItem('caribou.accent')).toBe('blue')
    expect(document.documentElement.hasAttribute('data-accent')).toBe(false)
  })

  it('follows a change made in another tab', async () => {
    const stop = startAccent(window, document)
    try {
      const { picker } = await mount()
      localStorage.setItem('caribou.accent', 'green')
      window.dispatchEvent(new StorageEvent('storage', { key: 'caribou.accent', newValue: 'green' }))
      await settle(picker)
      expect(radios(picker).find((r) => r.checked)?.value).toBe('green')
      expect(document.documentElement.getAttribute('data-accent')).toBe('green')
    } finally {
      stop()
    }
  })

  it('a refused save keeps the stored color and the section says so', async () => {
    localStorage.setItem('caribou.accent', 'purple')
    const { section, picker } = await mount()
    const status = section.shadowRoot!.querySelector('[role="status"]')!
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
    pick(radios(picker)[3]!)
    await settle(picker)
    await settle(section)
    expect(radios(picker).find((r) => r.checked)?.value).toBe('purple')
    expect(localStorage.getItem('caribou.accent')).toBe('purple')
    expect(document.documentElement.getAttribute('data-accent')).not.toBe('red')
    expect(status.textContent).toMatch(/not saved/i)

    // A later save that works clears the note.
    vi.restoreAllMocks()
    pick(radios(picker)[4]!)
    await settle(section)
    expect(status.textContent!.trim()).toBe('')
  })
})
