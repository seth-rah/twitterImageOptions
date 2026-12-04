import { type App, start } from "../app";
import { installClipboardRewrite } from "../clipboard-hook";
import { createPostStore } from "../post-data";
import { captureInlineData, installResponseCapture } from "../response-capture";
import { DEFAULT_SETTINGS } from "../settings";
import { renderSettingsForm } from "../settings-form";
import { createShadowHost, h, iconButton } from "../ui-host";
import { userscriptStore } from "./storage";

const DIALOG_CSS = `
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  display: grid;
  place-items: center;
  background: rgba(0, 0, 0, 0.45);
}
.dialog {
  position: relative;
  width: min(440px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  overflow: auto;
  border-radius: 16px;
  background: var(--tio-surface);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.4);
}
.dialog > .icon-btn { position: absolute; top: 12px; right: 12px; color: var(--tio-muted); }
`;

function openSettingsDialog(): void {
  const { host, root } = createShadowHost("settings", DIALOG_CSS);
  const close = () => host.remove();
  const dialog = h("div", { class: "dialog", role: "dialog", "aria-modal": "true" });
  const backdrop = h("div", { class: "tio backdrop" }, dialog);
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) close();
  });
  backdrop.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  root.append(backdrop);
  renderSettingsForm(dialog, userscriptStore);
  dialog.append(iconButton("close", "Close", close));
}

let app: App | undefined;

// Installed synchronously at document-start, before x.com's scripts can keep a reference.
installClipboardRewrite(
  unsafeWindow,
  () => app?.settings() ?? DEFAULT_SETTINGS,
  typeof exportFunction === "function" ? exportFunction : undefined,
);

const posts = createPostStore();
installResponseCapture(
  unsafeWindow,
  posts.addResponse,
  typeof exportFunction === "function" ? exportFunction : undefined,
);
const readInlineData = captureInlineData(document, posts.addResponse);

start({
  store: userscriptStore,
  openTabs: (urls) => {
    for (const url of urls) GM_openInTab(url, { active: false, insert: true });
  },
  fetchCrossOrigin: (url) =>
    new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        url,
        onload: ({ status, responseText }) =>
          status >= 200 && status < 300
            ? resolve(responseText)
            : reject(new Error(`HTTP ${status} for ${url}`)),
        onerror: reject,
      });
    }),
  knownPost: (tweetId) => {
    // Before the page has finished loading, the first screen's data may not be read yet.
    if (!posts.get(tweetId)) readInlineData();
    return posts.get(tweetId);
  },
}).then((started) => {
  app = started;
}, console.error);

GM_registerMenuCommand("Settings", openSettingsDialog);
