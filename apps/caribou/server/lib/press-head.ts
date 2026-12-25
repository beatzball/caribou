// An inline script for the head of each app page. From the first paint, it
// keeps the ids of the pointers that are down in `window.__caribouPresses`.
//
// The app reads that list once, when it starts (`components/_swap-hold.ts`).
// A reader can press a link on the server's page before the app's modules
// have run, and the router's first swap can come before the release. The
// swap must wait for that release too, or the click is lost (#270).
//
// - Listeners use capture, so a handler that stops the event cannot hide it.
// - `pointercancel` ends a press as `pointerup` does: the browser took the
//   touch for a scroll, and no click follows.
// - Space is a press too: a button clicks when the key comes up (#333).
// - It changes nothing in the page, so it does not touch hydration.
//
// Plain ES5 in one string: it runs before the app's modules, in any browser.
const SCRIPT = `(function(){var d=window.__caribouPresses=[];
function add(x){if(d.indexOf(x)<0)d.push(x);}
function cut(x){var i=d.indexOf(x);if(i>=0)d.splice(i,1);}
function up(e){cut(e.pointerId);}
addEventListener('pointerdown',function(e){add(e.pointerId);},true);
addEventListener('pointerup',up,true);addEventListener('pointercancel',up,true);
addEventListener('keydown',function(e){if(e.code==='Space')add(e.code);},true);
addEventListener('keyup',function(e){if(e.code==='Space')cut(e.code);},true);
})();`

/** The script's text, for a test that runs it. */
export const PRESS_SCRIPT = SCRIPT.replace(/\n/g, '')

export const PRESS_HEAD = `<script>${PRESS_SCRIPT}</script>`
