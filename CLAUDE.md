# Working in this repo

- `npm run verify` must pass before any change is done. It is the same check the pre-commit hook and CI run.
- The module map, the testing approach and the x.com fixture workflow are in [README.md](README.md#contributing).

## Invariants

- x.com selectors live only in `src/dom.ts`, built on `<article>`, status/photo link hrefs and `pbs.twimg.com/media` image URLs. Never use class names, `data-testid` or aria-labels (they change or are translated).
- Never modify x.com's DOM. All UI lives in shadow roots created by `createShadowHost`. The one exception is the opt-in `swapTimelineImages` setting.
- Shared `src/*.ts` modules never touch `chrome.*` or `GM_*` (a Biome rule enforces it). Platform behaviour reaches them through `Platform` / `SettingsStore`.
- Copied-link rewriting must run in the page's JS world (`src/extension/main-world.ts`, `unsafeWindow` in the userscript), because x.com calls `navigator.clipboard.writeText` itself.
- Test fixtures come from logged-out public profiles only.
- Tests describe requirements and go through the user-facing seams in `test/support/`; never assert on internal modules. Verify downloads and ZIPs there (saved files are captured), not by triggering browser downloads.
