import { createHash } from 'node:crypto'
import { ICONS_HEAD, PAGE_TITLE } from './brand-head.js'
import { THEME_SCRIPT } from './theme-head.js'
import { TEXT_SIZE_SCRIPT } from './text-size-head.js'
import { TEXT_SIZE_CSS } from '../../components/_text-size.js'
import { ACCENT_SCRIPT } from './accent-head.js'
import { accentRules } from '../../components/_accent.js'

// The page that ends a sign-in. Only `/api/signin/callback` serves it, and
// only after the callback checked this browser's `caribou.signin` cookie and
// exchanged the code: the session rides in the response, never in a URL.
// (An earlier `/signin/done#token=…` page took the session from the URL
// fragment, so anyone could send a reader a link that signed them in to the
// sender's account. That route now only shows the fallback.)

export interface CompletedSession {
  token: string
  server: string
  userKey: string
  vapidKey: string
  /** The registration that issued the token (its public id), for "Sign out on all devices". */
  clientId?: string
}

// The page has no design tokens, so it names the two themes' colours
// (`--fg-0`, `--bg-0` in tokens.css), takes the text size steps' rules from
// `TEXT_SIZE_CSS` and the link colour of each accent from `accentRules`.
// THEME_SCRIPT, TEXT_SIZE_SCRIPT and ACCENT_SCRIPT in the head set
// `data-theme`, `data-text-size` and `data-accent` before the first paint,
// as on the app's pages.
const STYLE = `
    body { font-family: system-ui, sans-serif; padding: 2rem; color: #e4e4e7; background: #0d0d12; }
    html[data-theme="light"] { color-scheme: light; }
    html[data-theme="light"] body { color: #18181b; background: #fafafa; }
    ${TEXT_SIZE_CSS.replace(/\n/g, '\n    ')}
    ${accentRules('a', 'color')}
  `

// Reads the session from the JSON block, stores it next to the accounts
// already there, makes it active, and goes on to the account's default
// timeline. `replaceState`
// takes the callback URL (with its `code`) out of history first.
const SCRIPT = `
    (function () {
      function showFallback() {
        document.getElementById('status').hidden = true;
        document.getElementById('fallback').hidden = false;
      }
      // The account's default timeline (issue 49), when it was signed in
      // here before and chose one on /settings; else /feed, which is /home.
      function timeline(key) {
        try {
          var p = JSON.parse(localStorage.getItem('caribou.prefs.' + key) || 'null');
          var t = p && typeof p === 'object' && !Array.isArray(p) ? p.defaultTimeline : null;
          if (t === 'local' || t === 'public') return '/' + t;
        } catch (e) { /* bad prefs: the default */ }
        return '/feed';
      }
      // A new id for this sign-in (session rule 1, packages/state/README.md):
      // 128 random bits as hex, as newGeneration() makes it.
      function generation() {
        var bytes = crypto.getRandomValues(new Uint8Array(16)), hex = '';
        for (var i = 0; i < bytes.length; i++) hex += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
        return hex;
      }
      try {
        var s = JSON.parse(document.getElementById('session').textContent);
        if (!s || !s.token || !s.server || !s.userKey) return showFallback();
        // A new entry: it replaces any stored one, expired included.
        var session = {
          userKey: s.userKey, server: s.server, token: s.token, vapidKey: s.vapidKey || '', clientId: s.clientId,
          generation: generation(), account: null, createdAt: Date.now(),
        };
        var users = new Map();
        try {
          var existing = JSON.parse(localStorage.getItem('caribou.users') || '[]');
          for (var i = 0; i < existing.length; i++) users.set(existing[i][0], existing[i][1]);
        } catch (e) { /* start fresh */ }
        users.set(s.userKey, session);
        localStorage.setItem('caribou.users', JSON.stringify(Array.from(users.entries())));
        localStorage.setItem('caribou.activeUserKey', JSON.stringify(s.userKey));
        history.replaceState(null, '', '/');
        location.replace(timeline(s.userKey));
      } catch (e) {
        showFallback();
      }
    })();
  `

const sha256 = (text: string): string => `'sha256-${createHash('sha256').update(text).digest('base64')}'`

/**
 * Only the page's own script, the theme, text size and accent scripts and
 * the style may run. The JSON block is data, not a script, so CSP does not apply to it.
 */
export const COMPLETE_PAGE_CSP = [
  "default-src 'none'",
  `script-src ${sha256(SCRIPT)} ${sha256(THEME_SCRIPT)} ${sha256(TEXT_SIZE_SCRIPT)} ${sha256(ACCENT_SCRIPT)}`,
  `style-src ${sha256(STYLE)}`,
  "img-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

/**
 * JSON for a `<script type="application/json">` block. `<` stops a `</script>`
 * in a value from ending the block; `>`, `&`, U+2028 and U+2029 are escaped
 * too, so the text is safe in any script context.
 */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function page(body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Signing in · ${PAGE_TITLE}</title>
  ${ICONS_HEAD}
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${STYLE}</style>
  <script>${THEME_SCRIPT}</script>
  <script>${TEXT_SIZE_SCRIPT}</script>
  <script>${ACCENT_SCRIPT}</script>
</head>
<body>
${body}
</body>
</html>`
}

const FALLBACK = `  <p id="fallback"%HIDDEN%>
    Something went wrong completing sign-in. <a href="/">Return to start</a>.
  </p>`

/** The callback's success response: stores `session` and goes to the app. */
export function completeSigninPage(session: CompletedSession): string {
  const data: CompletedSession = {
    token: session.token, server: session.server, userKey: session.userKey, vapidKey: session.vapidKey,
    clientId: session.clientId,
  }
  return page(`  <p id="status">Signing in…</p>
${FALLBACK.replace('%HIDDEN%', ' hidden')}
  <script type="application/json" id="session">${jsonForScript(data)}</script>
  <script>${SCRIPT}</script>`)
}

/** `/signin/done`: kept for old links, signs nobody in. */
export const SIGNIN_FALLBACK_PAGE = page(FALLBACK.replace('%HIDDEN%', ''))
