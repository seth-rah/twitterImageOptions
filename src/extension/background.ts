import type { ExtensionMessage, FetchReply } from "./messages";

const SAVE_ORIGINAL_MENU_ID = "save-original";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: SAVE_ORIGINAL_MENU_ID,
    title: "Save original image",
    contexts: ["image", "link"],
    documentUrlPatterns: ["https://x.com/*", "https://twitter.com/*"],
    targetUrlPatterns: [
      "https://pbs.twimg.com/media/*",
      "https://x.com/*/status/*/photo/*",
      "https://twitter.com/*/status/*/photo/*",
    ],
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== SAVE_ORIGINAL_MENU_ID || tab?.id === undefined) return;
  const message: ExtensionMessage = { type: "download-context-target" };
  chrome.tabs.sendMessage(tab.id, message).catch(console.error);
});

// The page can't read these responses itself (CORS); the extension's host permissions can.
chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message.type !== "fetch-cross-origin") return;
  fetch(message.url)
    .then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${message.url}`);
      return response.text();
    })
    .then(
      (body) => sendResponse({ ok: true, body } satisfies FetchReply),
      (error: unknown) => sendResponse({ ok: false, error: String(error) } satisfies FetchReply),
    );
  return true;
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender) => {
  if (message.type !== "open-tabs") return;
  const opener = sender.tab;
  message.urls.forEach((url, i) => {
    chrome.tabs
      .create({
        url,
        active: false,
        ...(opener ? { index: opener.index + 1 + i, openerTabId: opener.id } : {}),
      })
      .catch(console.error);
  });
});
