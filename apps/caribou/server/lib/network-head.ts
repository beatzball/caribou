// An inline style and script for the head of the app's pages: the script
// puts the active account's network on `<html>` (`data-network`) before the
// first paint, and the style turns it into custom properties, which inherit
// through shadow roots. The nav's Home item renders the house, the Mastodon
// icon and the Bluesky icon, and shows one by them, so the right one is there
// from the first frame. `components/_network.ts` keeps it in step after
// that; the tests run this script and `loadFromStorage` on the same cases.
//
// - Like `loadFromStorage`, it trusts the active key only when that account
//   is in `caribou.users`. When the key is there twice, the last entry wins,
//   as in the client's map. A damaged entry is skipped on both sides.
// - No account, blocked storage or bad JSON set no attribute: the house.
// - Without JavaScript nothing runs, and the Home item shows the house.
// - The account plate at the top of the nav shows by the same attribute, so
//   its room is there, or not, from the first frame.
// - It changes only `<html>`, which is outside every Lit template, so it does
//   not touch hydration.
//
// Plain ES5 in one string: it runs before the app's modules, in any browser.
/** The attribute on `<html>`: `mastodon`, `bluesky`, or absent. */
export const NETWORK_ATTR = 'data-network'

const SCRIPT = `(function(){var n=null;
try{var k=JSON.parse(localStorage.getItem('caribou.activeUserKey')||'null');
var u=JSON.parse(localStorage.getItem('caribou.users')||'[]');
if(typeof k==='string'&&Array.isArray(u)){var p=k.split('@');
if(p.length===2&&p[0]&&p[1])for(var i=0;i<u.length;i++){var s=Array.isArray(u[i])&&u[i][0]===k?u[i][1]:null;
if(s&&typeof s==='object')n=s.network==='bluesky'?'bluesky':'mastodon';}}
}catch(e){n=null;}
var h=document.documentElement;
if(n)h.setAttribute('${NETWORK_ATTR}',n);else h.removeAttribute('${NETWORK_ATTR}');
})();`

// Each icon's `display`, for `components/caribou-nav-rail.ts`. Unset, the
// house shows and the two brand icons do not.
const STYLE = `html[${NETWORK_ATTR}="mastodon"]{--caribou-net-none:none;--caribou-net-mastodon:inline-flex;--caribou-plate:flex}`
  + `html[${NETWORK_ATTR}="bluesky"]{--caribou-net-none:none;--caribou-net-bluesky:inline-flex;--caribou-plate:flex;--caribou-plate-avatar:50%}`
  // Signed out, for the side bar's session line. Only where the script above
  // ran: without it the server's own line stays.
  + `@media (scripting:enabled){html:not([${NETWORK_ATTR}]){--caribou-session-in:none;--caribou-session-out:block}}`

export const NETWORK_HEAD = `<style>${STYLE}</style><script>${SCRIPT.replace(/\n/g, '')}</script>`
