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
  full size. **Open post** (`p`) goes to the post; Ctrl/⌘/middle-click opens it in a new tab.
- **Downloads** are named `{user}-{postId}-img{n}.{ext}`. The ZIP adds a `.url` shortcut to the post
  and a `.txt` with its link, author, time and text, all dated to the post's time.
- **Share links**: Share → Copy link (or Ctrl+C with nothing selected while a post or Media tab tile is
  focused or hovered, or its photos are open in the viewer) copies `https://fixupx.com/…` instead of
  `https://x.com/…?s=20`. The domain is configurable, with presets for fixupx.com, fxtwitter.com,
  vxtwitter.com and fixvx.com.
- **Profile Media tab** (on by default; "Work on profile Media tabs" switches it off): a tile
  shows only a post's first photo, but the data Twitter's page loaded the grid with holds the
  whole post (the first screen arrives inside the page, later ones as API responses), so one click
  opens all its photos without a request of its own. For a post the page
  hasn't loaded it asks the public embed API (cdn.syndication.twimg.com, hence that permission),
  which serves public, non-sensitive posts only. Tiles show original photos too ("Load originals in
  Media tab tiles", on by default; switch it off to save data).
- **Default Media tab view**: switching to a profile's Media tab can open Photos or Livestreams
  instead of x.com's Videos ("Media tab opens on"). On the tab, its own Videos link still works.
- Everything is shown and downloaded at the highest quality available (`name=orig`, in the photo's
  own format).
- Photos from quoted posts can be included or left out.
- Timeline photos load at original size (can be switched off to save data).
- Extensions only: right-click a photo → **Save original image**.

### Keyboard

| Where    | Key               | Action                                          |
| -------- | ----------------- | ----------------------------------------------- |
| Timeline | `v`               | Open the focused (j/k) or hovered post's photos |
| Viewer   | `←` `→` / `k` `j` | Jump to previous / next photo                   |
| Viewer   | `↑` `↓` / Space   | Scroll                                          |
| Viewer   | `f`               | Cycle fit: window → height → width → full size  |
| Viewer   | `b`               | Toggle dark / light backdrop                    |
| Viewer   | `d` / `z`         | Download photo / download ZIP                   |
| Viewer   | `p`               | Open the post                                   |
| Viewer   | `Ctrl+C`          | Copy the post's share link                      |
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
npm run build:debug  # dist/twitter-image-options.debug.user.js: installs beside the release, never updates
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
| `src/app.ts`                                              | Wires events to features; receives a `Platform` (storage, tabs, cross-origin fetches) |
| `src/toolbar.ts`, `src/viewer.ts`, `src/settings-form.ts` | UI, each in its own shadow root                                                       |
| `src/ui-host.ts`                                          | Shared design tokens, icons, element helper, toasts                                   |
| `src/download.ts`                                         | Fetching originals, saving files, building ZIPs                                       |
| `src/response-capture.ts`                                 | Reads Twitter's data as the page gets it: API responses and inline first-screen data  |
| `src/post-data.ts`                                        | Whole posts from those responses by id; public embed API as fallback                  |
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

The Media tab needs sign-in, so its fixture is captured signed in, grid only. Open
`https://x.com/NASA/media`, switch the dropdown from Videos to Photos, scroll until a multi-photo
tile shows, and run this in DevTools. Check the copied markup holds only that profile's tiles (no
handle, avatar or cookie of yours) before saving it to `test/fixtures/`:

```js
(() => {
  const tiles = [...document.querySelectorAll('a[href*="/status/"][href*="/photo/"]')].filter(
    (a) => !a.closest("article"),
  );
  let box = tiles[0];
  while (box && box.querySelectorAll('a[href*="/photo/"]').length < Math.min(6, tiles.length))
    box = box.parentElement;
  copy(box.outerHTML);
  return `${box.querySelectorAll('a[href*="/photo/"]').length} tiles copied`;
})();
```

`embed-{id}.json` is the public embed API's answer for a tile in that grid.

### Releasing

A repository ruleset lets a commit onto `main` only once the CI check (`verify`, run on every push
to a pull request) has passed on it, with the branch up to date with `main`.

Merging a pull request releases it. `.github/workflows/release.yml` takes the latest release's version
and raises it: the major version if the pull request has a `major` label, otherwise the minor one. It
sets that version in `package.json` for the build only (it flows into both manifests and the
userscript header; the copy in the repository isn't kept current), runs the full CI check, builds the
release files, has Mozilla sign the Firefox add-on, and publishes a GitHub release, tagged on the
merged commit, with the Chrome zip, the signed `.xpi`, the `updates.json` Firefox polls for updates,
and the userscript. A failing step publishes nothing. To release `main` without a pull request, run
the workflow by hand (Actions → Release → Run workflow) and pick the version part to raise.

Signing uses addons.mozilla.org API credentials stored as the repository secrets `AMO_JWT_ISSUER`
and `AMO_JWT_SECRET` ([create them here](https://addons.mozilla.org/developers/addon/api/key/)).
Mozilla signs each version number only once, so every release needs a new version. If Mozilla holds
a submission for manual review, the release job times out after 15 minutes; re-run it once it's
approved (the version stays the same until a release is published).

## Credits

- **twOpenOriginalImage** ("Twitter 原寸びゅー") by furyu (MIT), which this project reworks. The
  original repository is gone; [2meito/twOpenOriginalImage](https://github.com/2meito/twOpenOriginalImage)
  keeps a backup.
- **[auto-fxtwitter](https://github.com/rise0313/auto-fxtwitter)** by ItsRqtl (MIT), the idea
  behind share-link rewriting.

Both were the reference for features only. This code was written new and shares none of theirs.

## License

[MIT](LICENSE)
