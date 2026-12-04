# Twitter Image Options

View, download and share original-size photos on x.com. Ships as a Chrome extension, a Firefox
extension and a userscript, all built from the same TypeScript source.

A from-scratch rework of [twOpenOriginalImage](https://github.com/2meito/twOpenOriginalImage) for
today's x.com, with the link rewriting of
[auto-fxtwitter](https://github.com/rise0313/auto-fxtwitter) built in.

## Features

- **Hover toolbar** on posts with photos: open originals, download them, or download a ZIP.
- **Click a photo** to open the post's originals in the viewer. Alt+click does the other action
  (viewer ↔ one background tab per photo).
- **Viewer**: every photo of the post in one scrolling column, opened at the one you clicked. Four
  fit modes (fit height is the default), dark/light backdrop for transparent PNGs, drag to pan at
  full size.
- **Downloads** are named `{user}-{postId}-img{n}.{ext}`. The ZIP adds a `.url` shortcut to the post
  and a `.txt` with its link, author, time and text, all dated to the post's time.
- **Share links**: Share → Copy link (or Ctrl+C with nothing selected while a post is focused or
  hovered) copies `https://fixupx.com/…` instead of `https://x.com/…?s=20`. The domain is configurable,
  with presets for fixupx.com, fxtwitter.com, vxtwitter.com and fixvx.com.
- Photos from quoted posts can be included or left out.
- Timeline photos load at original size (can be switched off to save data).
- Extensions only: right-click a photo → **Save original image**.

### Keyboard

| Where    | Key               | Action                                          |
| -------- | ----------------- | ----------------------------------------------- |
| Timeline | `v`               | Open the focused (j/k) or hovered post's photos |
| Viewer   | `←` `→` / `k` `j` | Jump to previous / next photo                   |
| Viewer   | `↑` `↓` / Space   | Scroll                                          |
| Viewer   | `f`               | Cycle fit: height → window → width → full size  |
| Viewer   | `b`               | Toggle dark / light backdrop                    |
| Viewer   | `d` / `z`         | Download photo / download ZIP                   |
| Viewer   | `Esc`             | Close                                           |

## Install

Download the files from the latest
[release](https://github.com/seth-rah/twitterImageOptions/releases), or build them yourself with
`npm install && npm run build` (outputs in `dist/`).

- **Chrome** (and Chromium browsers): unzip the Chrome zip (or use `dist/chrome`), then
  `chrome://extensions` → enable Developer mode → _Load unpacked_ → choose that folder.
- **Firefox** (142+): open the `.xpi` from the latest release in Firefox and confirm. It's signed by
  Mozilla and updates itself whenever a new release comes out. For a local build, use
  `about:debugging#/runtime/this-firefox` → _Load Temporary Add-on_ → `dist/firefox/manifest.json`.
- **Userscript**: with [Violentmonkey](https://violentmonkey.github.io/) (Firefox) or
  [Tampermonkey](https://www.tampermonkey.net/) (Chrome, where "Allow User Scripts" must be switched
  on for the extension) installed, open
  [the latest userscript](https://github.com/seth-rah/twitterImageOptions/releases/latest/download/twitter-image-options.user.js)
  and confirm. It updates itself whenever a new release comes out. Settings are under the userscript
  manager's menu → _Settings_.

## Contributing

```sh
npm install          # also installs the pre-commit hook
npm run dev          # rebuild all targets on change; reload the extension to pick them up
npm run playground   # saved x.com markup + the userscript at http://127.0.0.1:5174/playground/
npm run verify       # everything CI checks: lint, types, tests + coverage, build, Firefox lint
npm run fix          # apply formatting and safe lint fixes
npm run package      # release files in artifacts/: Chrome zip, Firefox zip, userscript
```

`npm run verify` must pass before a commit lands, and the pre-commit hook and CI both enforce it.
The playground is the quickest way to work on the toolbar, viewer and settings without signing in.

### How the code is laid out

| Module                                                    | Responsibility                                                                        |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `src/dom.ts`                                              | Everything known about x.com's markup (see below)                                     |
| `src/media.ts`                                            | Photo URLs, original-size URLs, filenames, post dates                                 |
| `src/share-links.ts`                                      | Rewriting copied post links                                                           |
| `src/settings.ts`                                         | Settings shape, defaults, validation, the storage interface                           |
| `src/app.ts`                                              | Wires events to features; receives a `Platform` (storage + tab opening)               |
| `src/toolbar.ts`, `src/viewer.ts`, `src/settings-form.ts` | UI, each in its own shadow root                                                       |
| `src/ui-host.ts`                                          | Shared design tokens, icons, element helper, toasts                                   |
| `src/download.ts`                                         | Fetching originals, saving files, building ZIPs                                       |
| `src/clipboard-hook.ts`                                   | Rewrites links that x.com writes to the clipboard                                     |
| `src/extension/`                                          | Manifest V3 entry points: content script, page-world script, background, options page |
| `src/userscript/`                                         | Userscript entry point and storage                                                    |

Only `src/extension/` and `src/userscript/` may use `chrome.*` or `GM_*`. Biome rules enforce this.

### Tests

Tests in `test/requirements/` each state one requirement a user relies on ("a copied post link uses
the preferred domain") and must keep passing through any refactor that keeps behaviour. They run the
real app on saved x.com markup in happy-dom and only touch what a user or browser would:

- **In:** `test/support/user.ts` dispatches clicks, keys, hovers and copies; the app is started
  through its `start(platform)` entry point.
- **Out:** `test/support/screen.ts` finds elements by role and accessible name (across shadow roots);
  `test/support/outside-world.ts` fakes the network, records saved files and stands in for the page
  clipboard.

Never import an internal module just to test it or mock one of the project's own modules. If a test
breaks after a behaviour-preserving refactor, fix the test.

### When x.com changes

All markup knowledge lives in `src/dom.ts`, which relies only on `<article>`, permalink and
`/photo/n` link hrefs, and `pbs.twimg.com/media` image URLs. It never uses class names, test ids or
aria-labels. If photos stop being detected:

1. In a logged-out browser, open a public profile with a multi-photo post, a video post and a
   quote post with photos.
2. Save those `<article>` elements' `outerHTML` (wrapped in `<ul>`) as a new file in
   `test/fixtures/`.
3. Point `test/support/timeline.ts` at it (or add the posts to `POSTS`), then adjust `src/dom.ts`
   until the requirement tests pass on both old and new fixtures.

### Releasing

1. Set the new version in `package.json` (it flows into both manifests and the userscript header)
   and commit it to `main`.
2. Tag that commit and push the tag: `git tag v0.2.0 && git push origin v0.2.0`.

`.github/workflows/release.yml` then runs the full CI check. Only if it passes does it build the
release files, have Mozilla sign the Firefox add-on, and publish a GitHub release with the Chrome zip,
the signed `.xpi`, the `updates.json` Firefox polls for updates, and the userscript. A failing check, a
tag that doesn't match the `package.json` version, or a failed signing publishes nothing.

Signing uses addons.mozilla.org API credentials stored as the repository secrets `AMO_JWT_ISSUER`
and `AMO_JWT_SECRET` ([create them here](https://addons.mozilla.org/developers/addon/api/key/)).
Mozilla signs each version number only once, so every release needs a new version. If Mozilla holds
a submission for manual review, the job times out after 15 minutes; re-run it once it's approved.

## Credits

- **twOpenOriginalImage** ("Twitter 原寸びゅー") by furyu (MIT), which this project reworks. The
  original repository is gone; [2meito/twOpenOriginalImage](https://github.com/2meito/twOpenOriginalImage)
  keeps a backup.
- **[auto-fxtwitter](https://github.com/rise0313/auto-fxtwitter)** by ItsRqtl (MIT), the idea
  behind share-link rewriting.

Both were the reference for features only. This code was written new and shares none of theirs.

## License

[MIT](LICENSE)
