// The popovers that are open now: a menu, an ALT text. A popover's events do
// not leave its shadow root, so each component that has one reports its own.
// Asking costs the same on a long page: no walk, no layout. (`scanPage` in
// `_shortcuts.ts` walks the page, once for a key press.)
//
// A dialog is not here. Each one is modal, so no press reaches the page.

// Every popover that opened. `popoverShows` drops the ones that closed.
const opened = new Set<Element>()

export function notePopover(el: Element): void {
  opened.add(el)
}

// `beforetoggle`, not `toggle`: that one comes a moment after the popover shows.
const onToggle = (e: Event) => {
  if ((e as ToggleEvent).newState === 'open') notePopover(e.target as Element)
}

/** Reports every popover in `root`. Call it once the component has rendered. */
export function watchPopovers(root: HTMLElement | DocumentFragment): void {
  root.addEventListener('beforetoggle', onToggle, true)
}

/** Whether a popover shows on the page. */
export function popoverShows(): boolean {
  for (const el of opened) {
    const open = el.isConnected && (el.hasAttribute('data-open') || el.matches(':popover-open'))
    if (!open) opened.delete(el)
    else if (el.checkVisibility?.() ?? true) return true
  }
  return false
}
