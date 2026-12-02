// An inline script for the head of each HTML page that has the theme script
// (`theme-head.ts`): the app's pages, the 404 page and the sign-in pages
// (`signin-complete-page.ts`). It puts the device's accent color on `<html>`
// before the first paint, so a page never shows blue first. The rules are
// `accentFromStorage` and `applyAccent` in `components/_accent.ts`; the
// tests run both on the same cases.
//
// On `/` it also runs before the forward script (`root-forward-head.ts`),
// as the theme script does: the loading screen there is in the reader's
// accent (`accentRules` in `components/_accent.ts`), and the
// forward ends the document before the rest of the head.
//
// - The color is per device: it reads `caribou.accent` and nothing about
//   the accounts.
// - The default color sets no attribute.
// - Everything is in try/catch: blocked storage leaves the default.
// - Without JavaScript nothing runs, and the page is blue.
// - It changes only `<html>`, which is outside every Lit template, so it does
//   not touch hydration.
//
// Plain ES5 in one string: it runs before the app's modules, in any browser.
// The sign-in completion page allows it by its hash.
import { ACCENTS, DEFAULT_ACCENT, ACCENT_ATTR, ACCENT_KEY } from '../../components/_accent.js'

// The colors that set the attribute: every one but the default.
const COLORS = JSON.stringify(ACCENTS.filter((a) => a !== DEFAULT_ACCENT))

const SCRIPT = `(function(){var s=null,a=${COLORS},f=false;
try{s=localStorage.getItem('${ACCENT_KEY}');}catch(e){s=null;}
for(var i=0;i<a.length;i++){if(a[i]===s)f=true;}
var h=document.documentElement;
if(f)h.setAttribute('${ACCENT_ATTR}',s);else h.removeAttribute('${ACCENT_ATTR}');
})();`

/** The script's text, for a page whose CSP allows scripts by hash. */
export const ACCENT_SCRIPT = SCRIPT.replace(/\n/g, '')

export const ACCENT_HEAD = `<script>${ACCENT_SCRIPT}</script>`
