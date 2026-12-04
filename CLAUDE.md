# Working in this repo

- `npm run verify` must pass before any change is done. It is the same check the pre-commit hook and CI run.
- The module map, the testing approach and the x.com fixture workflow are in [README.md](README.md#contributing).

## Invariants

- x.com selectors live only in `src/dom.ts`, built on `<article>`, status/photo link hrefs and `pbs.twimg.com/media` image URLs. Never use class names, `data-testid` or aria-labels (they change or are translated).
- Never modify x.com's DOM. All UI lives in shadow roots created by `createShadowHost`. The exceptions are the `swapTimelineImages` and `mediaTabOriginals` settings (both on by default), which swap photo `src`s to originals.
- Shared `src/*.ts` modules never touch `chrome.*` or `GM_*` (a Biome rule enforces it). Platform behaviour reaches them through `Platform` / `SettingsStore`.
- Copied-link rewriting and API-response reading must run in the page's JS world (`src/extension/main-world.ts`, `unsafeWindow` in the userscript), because they wrap x.com's own `navigator.clipboard.writeText`, `fetch` and `XMLHttpRequest`.
- Test fixtures come from public profiles only. The Media tab (sign-in only) is captured with the grid-only snippet in README → When x.com changes.
- Twitter's API is never called by this project: its data is read as the page receives it (`src/response-capture.ts`: API responses, plus the first screen's responses that the newer site sends inside the page in self-removing inline scripts) and parsed only in `src/post-data.ts`, which also owns the public embed API fallback.
- Every media view or download uses the highest quality available: photos via `originalUrl` (`name=orig`, own format).
- Tests describe requirements and go through the user-facing seams in `test/support/`; never assert on internal modules. Verify downloads and ZIPs there (saved files are captured), not by triggering browser downloads.
