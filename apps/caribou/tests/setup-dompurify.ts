import type DOMPurifyFactory from 'dompurify'
import { vi } from 'vitest'

// Unit tests run in happy-dom, which DOMPurify does not support. Newer
// versions (3.4.8 does, 3.4.5 does not) read a node's name through
// `Node.prototype`, where happy-dom answers ''. They then know no element, and
// let `<img onerror>` through. So tests get a DOMPurify on jsdom, the same
// pair as in `server/lib/sanitize.ts`. Browsers are not affected; the e2e
// tests use their own DOM.
vi.mock('dompurify', async (importOriginal) => {
  const { default: DOMPurify } = await importOriginal<{ default: typeof DOMPurifyFactory }>()
  const { JSDOM } = await import('jsdom')
  return { default: DOMPurify(new JSDOM('').window as unknown as Parameters<typeof DOMPurify>[0]) }
})
