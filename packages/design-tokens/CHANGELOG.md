# @beatzball/caribou-design-tokens

## 0.4.1

### Patch Changes

- [#460](https://github.com/beatzball/caribou/pull/460) [`0c887c5`](https://github.com/beatzball/caribou/commit/0c887c5cd882e61f5155fa8d0ad99bc9be142d47) Thanks [@beatzball](https://github.com/beatzball)! - The red of error text in the light theme is a little darker, so it reaches 4.5:1 on every surface.

## 0.4.0

### Minor Changes

- [#336](https://github.com/beatzball/caribou/pull/336) [`723082b`](https://github.com/beatzball/caribou/commit/723082b9d8bb1a2408c720ea87871c0b89af7066) Thanks [@beatzball](https://github.com/beatzball)! - `tokens.css` sets the root font size for every text size step, the default too. A plain `html` is now 106.25% (17px at a 16px browser size), and `data-text-size` on `<html>` gives `xs` 81.25%, `sm` 93.75%, `lg` 131.25% and `xl` 156.25%.

## 0.3.0

### Minor Changes

- [#338](https://github.com/beatzball/caribou/pull/338) [`624b65c`](https://github.com/beatzball/caribou/commit/624b65c84bd099a4cd1555eac3010c7ac78bfbde) Thanks [@beatzball](https://github.com/beatzball)! - Add six accent colors: `--accent-blue`, `--accent-purple`, `--accent-pink`, `--accent-red`, `--accent-orange` and `--accent-green`, each with a dark and a light value. `--accent` is `var(--accent-blue)`, and `data-accent` on `<html>` maps it to another color. Every accent stays clearly apart from `--danger`, `--success` and the other accents. The light blue is now `#1d5bd6` (was `#2563eb`), so links on `--bg-2` reach 4.5:1.

## 0.2.0

### Minor Changes

- [#311](https://github.com/beatzball/caribou/pull/311) [`f1c7417`](https://github.com/beatzball/caribou/commit/f1c7417b4558483f46b91c6fd21f6e712153f107) Thanks [@beatzball](https://github.com/beatzball)! - `tokens.css` maps `data-text-size` on `<html>` to a percentage root font size: `xs` 87.5%, `sm` 93.75%, `lg` 112.5% and `xl` 125%. Without the attribute the root keeps the browser's own size.

## 0.1.3

### Patch Changes

- [#295](https://github.com/beatzball/caribou/pull/295) [`5075d96`](https://github.com/beatzball/caribou/commit/5075d9667c9d53dd03ce6acd0c1f8b75bce2e3c9) Thanks [@beatzball](https://github.com/beatzball)! - Give muted text and success counts readable colors in both themes. Add separate field boundary and opaque media overlay tokens.

## 0.1.2

### Patch Changes

- [#144](https://github.com/beatzball/caribou/pull/144) [`d0bcc11`](https://github.com/beatzball/caribou/commit/d0bcc1141c48f3e600ad5986b251f8bd75e3d947) Thanks [@beatzball](https://github.com/beatzball)! - Fix the light theme's `color-scheme` rule. It now matches `html[data-theme="light"]`, so native controls and scroll bars are light too.

## 0.1.1

### Patch Changes

- [#38](https://github.com/beatzball/caribou/pull/38) [`23d7908`](https://github.com/beatzball/caribou/commit/23d7908bd1a7c62015f33c4e2047185fb2ed4b08) Thanks [@beatzball](https://github.com/beatzball)! - Remove the `presetCaribou` UnoCSS preset, its `./uno-preset` export and the `unocss` dev dependency. The Lit app has no utility classes; every element styles itself with `static styles` against the token variables, so the package now ships `tokens.css` alone.

## 0.1.0

### Minor Changes

- [#17](https://github.com/beatzball/caribou/pull/17) [`b371f8d`](https://github.com/beatzball/caribou/commit/b371f8d14fab3d956a884fa36d469fe6bbd79478) Thanks [@beatzball](https://github.com/beatzball)! - Add `presetCaribou()` UnoCSS preset. Maps Caribou's design-token CSS
  variables (`--bg-0/1/2`, `--fg-0/1/muted`, `--accent`, `--accent-fg`,
  `--border`, `--danger`, `--success`, `--radius-sm/md/lg`, `--space-1..6`)
  to atomic utility classes consumable by app shells via
  `presetUno() + presetCaribou()`.

### Patch Changes

- [`fcf5578`](https://github.com/beatzball/caribou/commit/fcf55789c822188b79d31f20da1ca26ba66cd01d) Thanks [@beatzball](https://github.com/beatzball)! - Drop the `.status-content` wrap and adjacent-link rules from `tokens.css`.

  These selectors only ever needed to reach inside `caribou-status-card`'s rendered post HTML. Now that the card uses shadow DOM (see `caribou-elena` patch), global CSS no longer crosses into its rendered tree — keeping the rules in the global tokens stylesheet would silently apply to nothing. The card adopts its own copy of the rules onto its shadow root via Elena's `static styles`.

- [`8b4d3e1`](https://github.com/beatzball/caribou/commit/8b4d3e100088c798ab6a94bf36421c4b2d06197c) Thanks [@beatzball](https://github.com/beatzball)! - Add `.status-content` rules to `tokens.css` so sanitized post HTML wraps and adjacent links separate visually.
  - `overflow-wrap: anywhere; word-break: break-word; min-width: 0` on `.status-content`, `.status-content > p`, and `.status-content a`. Long unbreakable runs (stacks of hashtag/mention `<a>` links, raw URLs) were pushing the timeline off-screen on narrow viewports; `overflow-wrap` on the parent alone wasn't enough because the actual line boxes live on the `<p>`/`<a>` descendants emitted by Mastodon.
  - `margin-inline-start: 0.25em` on `.status-content a + a`. Mastodon emits author-typed `#AI#Tech` (no source whitespace) as `<a>#AI</a><a>#Tech</a>` with no whitespace text node between them, so the rendered tokens visually merged into one underlined run. Margins live outside the link's content area, so the underline ends with each link instead of extending across an injected space.

## 0.0.1

### Patch Changes

- [#3](https://github.com/beatzball/caribou/pull/3) [`becf5d0`](https://github.com/beatzball/caribou/commit/becf5d0c55b79af4915e00f022d7a6073f950bdf) Thanks [@beatzball](https://github.com/beatzball)! - Initial dark-default tokens.css.
