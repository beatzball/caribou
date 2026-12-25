// An inline script for the head of every HTML page — the app's pages, the
// 404 page and the sign-in pages (`signin-complete-page.ts`): it puts the
// theme on `<html>` before the first paint, so a light page never flashes
// dark first (issue 49). That is the active account's theme, dark when it
// never chose one. With nobody signed in it is the last one chosen on this
// device (`caribou.theme`), else the system's (issue 519). The rules are
// `themeFromStorage` and `resolveTheme` in `components/_theme.ts`; the tests
// run both on the same cases.
//
// - Like `loadFromStorage`, it trusts the active key only when that account
//   is in `caribou.users`; otherwise the app would flip the theme after load.
// - It sits after the brand tags, so the theme-color meta is already parsed
//   and can follow the theme.
// - Every read is in try/catch: blocked storage or a broken list of accounts
//   means nobody is signed in, and a bad device value means no choice.
// - Without `matchMedia`, "system" is dark.
// - Without JavaScript nothing runs, and the page is dark.
// - It changes only `<html>`, which is outside every Lit template, so it does
//   not touch hydration.
//
// Plain ES5 in one string: it runs before the app's modules, in any browser.
// The page policy allows it by hash (`security-headers.ts`).
import { LIGHT_THEME_COLOR, THEME_COLOR } from './brand-head.js'

const SCRIPT = `(function(){var t='system',f=false,k;
try{k=JSON.parse(localStorage.getItem('caribou.activeUserKey')||'null');
var u=JSON.parse(localStorage.getItem('caribou.users')||'[]');
if(typeof k==='string'&&Array.isArray(u)){var p=k.split('@');
if(p.length===2&&p[0]&&p[1])for(var i=0;i<u.length;i++){if(Array.isArray(u[i])&&u[i][0]===k&&u[i][1]&&typeof u[i][1]==='object')f=true;}}
}catch(e){}
try{if(f){t='dark';var s=JSON.parse(localStorage.getItem('caribou.prefs.'+k)||'null');
if(s&&typeof s==='object'&&!Array.isArray(s)&&(s.theme==='light'||s.theme==='system'))t=s.theme;}
else{var d=localStorage.getItem('caribou.theme');if(d==='dark'||d==='light')t=d;}
}catch(e){}
if(t==='system')t=(window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches)?'light':'dark';
document.documentElement.setAttribute('data-theme',t);
var m=document.querySelector('meta[name="theme-color"]');
if(m)m.setAttribute('content',t==='light'?'${LIGHT_THEME_COLOR}':'${THEME_COLOR}');
})();`

/** The script's text, for a page whose CSP allows scripts by hash. */
export const THEME_SCRIPT = SCRIPT.replace(/\n/g, '')

export const THEME_HEAD = `<script>${THEME_SCRIPT}</script>`
