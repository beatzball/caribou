// The app's name and icons, for every page's <head>. The link-preview tags
// of each page are in `link-preview.ts`.
//
// The files named here live in `public/` and are made from
// `assets-src/caribou-logo.png` by `scripts/build-icons.mjs`.

export const APP_NAME = 'Caribou'

// The page background, `--bg-0` in packages/design-tokens/tokens.css. Dark
// is the default theme, so the server sends its colour;
// `public/site.webmanifest` repeats it, and a test checks that all three
// agree. A reader who chose light gets LIGHT_THEME_COLOR from the theme head
// script (`theme-head.ts`) before the first paint.
export const THEME_COLOR = '#0d0d12'
export const LIGHT_THEME_COLOR = '#fafafa'

// Base brand name; route-title.ts resolves each document title.
export const PAGE_TITLE = APP_NAME

export const escapeAttr = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

// For every HTML response, including the 404 page and sign-in's done page.
export const ICONS_HEAD = [
  '<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />',
  '<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png" />',
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
  `<meta name="theme-color" content="${THEME_COLOR}" />`,
].join('')

// For the app's pages: what is the same on each one.
export const BRAND_HEAD = ICONS_HEAD + [
  '<link rel="manifest" href="/site.webmanifest" />',
  `<meta name="application-name" content="${APP_NAME}" />`,
  `<meta name="apple-mobile-web-app-title" content="${APP_NAME}" />`,
  '<meta property="og:type" content="website" />',
  `<meta property="og:site_name" content="${APP_NAME}" />`,
].join('')
