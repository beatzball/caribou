import { defineEventHandler, setResponseHeader, setResponseStatus, getRequestURL } from 'h3';
import { createPageHandler } from '@beatzball/litro/runtime/create-page-handler.js';
import { routes, pageModules } from '#litro/page-manifest';
import { TOKENS_HEAD } from '../lib/tokens-head.js';
import { BASE_HEAD } from '../lib/base-head.js';
import { matchRoute } from '../lib/match-route.js';
import { withModulePreloads } from '../lib/module-preload.js';
import { BRAND_HEAD, ICONS_HEAD, PAGE_TITLE } from '../lib/brand-head.js';
import { resolveOrigin } from '../lib/public-origin.js';
import { ROOT_FORWARD_HEAD } from '../lib/root-forward-head.js';
import { READER_VEIL_HEAD } from '../lib/reader-veil-head.js';
import { THEME_HEAD } from '../lib/theme-head.js';
import { TEXT_SIZE_HEAD } from '../lib/text-size-head.js';
import { ACCENT_HEAD } from '../lib/accent-head.js';
import { PRESS_HEAD } from '../lib/press-head.js';
import { NETWORK_HEAD } from '../lib/network-head.js';
import { TIMELINE_SPLASH_HEAD } from '../lib/timeline-splash-head.js';
import { routeTitle } from '../../components/_route-title.js';
import { escapeTitle, hasPageData, withRouteTitle } from '../lib/route-title.js';
import { linkPreview, previewHead } from '../lib/link-preview.js';
import { setPagePolicy } from '../lib/security-headers.js';
import { SPLASH_TARGETS } from '../../components/_splash.js';

// The path is echoed into the page. A URL pathname is percent-encoded, but
// not every client encodes, so escape it rather than trust that.
const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export default defineEventHandler(async (event) => {
  const url = getRequestURL(event);
  const pathname = url.pathname;
  const result = matchRoute(routes, pathname);
  setPagePolicy(event);

  if (!result) {
    // A page that says 404 must also answer 404: a crawler, a link checker
    // or a fetch() reads the status, not the heading.
    setResponseStatus(event, 404);
    setResponseHeader(event, 'content-type', 'text/html; charset=utf-8');
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8" /><title>Not found · ${PAGE_TITLE}</title>${ICONS_HEAD}${TOKENS_HEAD}${THEME_HEAD}${TEXT_SIZE_HEAD}${ACCENT_HEAD}</head>
<body><h1>404 — Not Found</h1><p>No page matched <code>${escapeHtml(pathname)}</code>.</p></body>
</html>`;
  }

  const { route: matched, params } = result;

  // The page varies by cookie, so only the reader's own browser may keep it.
  setResponseHeader(event, 'cache-control', 'private, no-cache');

  // The Bluesky callback (spec 5.5): the code is in the fragment, but the
  // page must not be cached or send the URL on as a referrer.
  if (matched.path === '/signin/bluesky') {
    setResponseHeader(event, 'cache-control', 'no-store');
    setResponseHeader(event, 'referrer-policy', 'no-referrer');
  }

  // Populate route params (e.g. slug from /blog/:slug) on the event context
  // so pageData fetchers can access them via event.context.params.
  event.context.params = { ...event.context.params, ...params };

  const pageModule = pageModules[matched.filePath]!;
  const origin = resolveOrigin(event);

  const handler = createPageHandler({
    route: matched,
    pageModule: withModulePreloads(withRouteTitle(pageModule, url, origin), matched.filePath),
    // `routeMeta.head` is appended into every page's <head> by Litro's
    // shell builder. We inline two stylesheets here:
    //   • TOKENS_HEAD — design-token CSS variables (`var(--bg-0)` etc.).
    //     Custom properties inherit through shadow roots, so every
    //     component's `static styles` can use them.
    //   • BASE_HEAD   — document-level rules that no shadow root owns.
    // BRAND_HEAD adds the icons and the manifest. The link-preview tags come
    // with the page's data (`withRouteTitle`), or here for a page with none.
    // ROOT_FORWARD_HEAD (only on `/`) sends a signed-in reader to their
    // timeline before the sign-in form paints, behind a loading screen.
    // TIMELINE_SPLASH_HEAD (only on the timelines a forward can reach) goes
    // on with that screen. READER_VEIL_HEAD hides server-rendered posts from
    // a signed-in reader until their filters are known
    // (`server/lib/reader-veil-head.ts`). THEME_HEAD comes last, after the
    // theme-color meta it updates: it puts the reader's theme on <html>
    // before the first paint. On `/` it runs first as well: the forward ends `/` as hidden
    // text, and its screen must have the reader's colors. Running twice is
    // on purpose: the first run is before the theme-color meta exists, and
    // the last one (when `/` stays) sets that meta. TEXT_SIZE_HEAD follows
    // it: it puts the device's text size on <html> before the first paint
    // (`server/lib/text-size-head.ts`). On a `/` that forwards it never runs.
    // ACCENT_HEAD puts the device's accent color on <html> before the first
    // paint (`server/lib/accent-head.ts`). On `/` it also runs before the
    // forward, so the loading screen there is in the reader's accent.
    // PRESS_HEAD keeps the pointers that are down before the app runs, so
    // the router's page swap can wait for their release
    // (`server/lib/press-head.ts`).
    // NETWORK_HEAD puts the active account's network on <html> before the
    // first paint, for the nav's Home icon (`server/lib/network-head.ts`).
    routeMeta: {
      title: escapeTitle(routeTitle(url)),
      head: (matched.path === '/' ? THEME_HEAD + ACCENT_HEAD + ROOT_FORWARD_HEAD
        : (SPLASH_TARGETS as readonly string[]).includes(matched.path) ? TIMELINE_SPLASH_HEAD : '') + TOKENS_HEAD + BASE_HEAD + READER_VEIL_HEAD + BRAND_HEAD + (hasPageData(pageModule) ? '' : previewHead(origin, linkPreview(url))) + THEME_HEAD + TEXT_SIZE_HEAD + ACCENT_HEAD + PRESS_HEAD
        + NETWORK_HEAD,
    },
    skipLinks: [{ label: 'Skip to content', href: '#caribou-main' }],
  });
  return handler(event);
});
