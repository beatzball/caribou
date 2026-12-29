import { defineConfig } from 'nitro';
import type { Nitro } from 'nitro/types';
import { resolve } from 'node:path';
import { ssrPreset, ssgPreset } from '@beatzball/litro/config';
import pagesPlugin from '@beatzball/litro/plugins';
import ssgPlugin from '@beatzball/litro/plugins/ssg';

// LITRO_MODE controls the deployment target at build time:
//   LITRO_MODE=server  litro build     (default — Node.js server)
//   LITRO_MODE=static  litro generate  (SSG — static HTML for CDN)
const mode = process.env.LITRO_MODE ?? 'server';

export default defineConfig({
  ...(mode === 'static' ? ssgPreset() : ssrPreset()),

  serverDir: 'server',

  publicAssets: [
    { dir: 'dist/client', baseURL: '/_litro/' },
    { dir: 'public',      baseURL: '/', maxAge: 0 },
  ],

  // Write a .br and a .gz next to each text asset at build. Nitro's static
  // handler picks one by Accept-Encoding, brotli first, and sets
  // Content-Encoding and Vary; a proxy leaves an encoded response as it is.
  compressPublicAssets: { brotli: true, gzip: true },

  // Must be bundled for edge runtimes (Cloudflare Workers, Vercel Edge).
  noExternals: ['@lit-labs/ssr', '@lit-labs/ssr-client'],

  // jsdom looks for files next to its own (`xhr-sync-worker.js`), so it does
  // not work inside a bundle. The build copies it, with what it needs, to
  // `dist/server/server/node_modules`.
  traceDeps: ['jsdom'],

  ignore: ['**/middleware/vite-dev.ts'],
  handlers: [
    {
      route: '/**',
      middleware: true,
      handler: resolve('./server/middleware/vite-dev.ts'),
      env: 'dev',
    },
  ],

  hooks: {
    'build:before': async (nitro: Nitro) => {
      await pagesPlugin(nitro);
      await ssgPlugin(nitro);
    },
  },

  builder: 'rolldown',

  compatibilityDate: '2025-01-01',

  // Everything Vite writes under assets/ has a content hash in its name, so
  // it can be cached for good. The entry, app.js, does not: it must be
  // revalidated (ETag, a 304 when unchanged) or a browser keeps an old app
  // after a deploy. The query string of the versioned URL does not take part
  // in the match. The rule is not for all of `/_litro/`: Nitro would send it
  // with the "not found" page of `/_litro` too.
  routeRules: {
    '/_litro/assets/**': {
      headers: { 'cache-control': 'public, max-age=31536000, immutable' },
    },
    '/_litro/app.js': {
      headers: { 'cache-control': 'no-cache' },
    },
  },
});
