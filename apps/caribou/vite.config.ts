import { defineConfig } from 'vite';
import { litroEntryPlugin } from '@beatzball/litro/vite';

export default defineConfig({
  base: '/_litro/',
  // Nitro serves public/ at the site root (`publicAssets` in nitro.config.ts).
  // Vite would also copy it into dist/client, which Nitro serves again under
  // /_litro/: a second copy of every icon in the image.
  publicDir: false,
  // litroEntryPlugin keeps app.js free of code that other chunks import. The
  // page loads the entry as `app.js?v=<hash>`, and Litro leaves the `?v=` out
  // when a chunk imports `app.js` by name.
  plugins: [litroEntryPlugin()],
  resolve: {
    conditions: ['browser', 'module', 'import', 'default'],
  },
  build: {
    outDir: 'dist/client',
    rollupOptions: {
      input: 'app.ts',
      output: {
        entryFileNames: '[name].js',
        codeSplitting: {
          groups: [
            // The atproto libraries, in their own lazy chunk (Bluesky spec
            // 12.2). Without this group, rolldown puts its runtime helpers
            // inside the atproto chunk, app-main imports that chunk
            // statically for them, and every Mastodon page downloads 182 KB.
            // `tests/e2e/bluesky-chunk.spec.ts` fails without it.
            { name: 'bsky', test: /[\\/]node_modules[\\/]\.pnpm[\\/]@atproto/ },
          ],
        },
      },
    },
  },
});
