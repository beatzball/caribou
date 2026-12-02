// An inline script for the head of each app page. From the first paint, it
// keeps the ids of the pointers that are down in `window.__caribouPresses`.
//
// The app reads that list once, when it starts (`components/_first-swap.ts`).
// A reader can press a link on the server's page before the app's modules
// have run, and the router's first swap can come before the release. The
// swap must wait for that release too, or the click is lost (#270).
//
// - Listeners use capture, so a handler that stops the event cannot hide it.
// - `pointercancel` ends a press as `pointerup` does: the browser took the
//   touch for a scroll, and no click follows.
// - It changes nothing in the page, so it does not touch hydration.
//
// Plain ES5 in one string: it runs before the app's modules, in any browser.
const SCRIPT = `(function(){var d=window.__caribouPresses=[];
function up(e){var i=d.indexOf(e.pointerId);if(i>=0)d.splice(i,1);}
addEventListener('pointerdown',function(e){if(d.indexOf(e.pointerId)<0)d.push(e.pointerId);},true);
addEventListener('pointerup',up,true);addEventListener('pointercancel',up,true);
})();`

/** The script's text, for a test that runs it. */
export const PRESS_SCRIPT = SCRIPT.replace(/\n/g, '')

export const PRESS_HEAD = `<script>${PRESS_SCRIPT}</script>`
