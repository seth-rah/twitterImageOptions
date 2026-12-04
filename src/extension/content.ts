import { start } from "../app";
import { createPostStore } from "../post-data";
import { captureInlineData, onRelayedResponse } from "../response-capture";
import type { Settings } from "../settings";
import { type ExtensionMessage, type FetchReply, SHARE_SETTINGS_ATTRIBUTE } from "./messages";
import { extensionStore } from "./storage";

function publishShareSettings({ shareEnabled, shareDomain, shareRemoveParams }: Settings): void {
  document.documentElement.setAttribute(
    SHARE_SETTINGS_ATTRIBUTE,
    JSON.stringify({ shareEnabled, shareDomain, shareRemoveParams }),
  );
}

// Filled from the page-world script, which sees Twitter's API responses, and from the first
// screen's data that Twitter sends inside the page.
const posts = createPostStore();
onRelayedResponse(document, posts.addResponse);
const readInlineData = captureInlineData(document, posts.addResponse);

start({
  store: extensionStore,
  openTabs: (urls) => {
    const message: ExtensionMessage = { type: "open-tabs", urls };
    chrome.runtime.sendMessage(message).catch(console.error);
  },
  async fetchCrossOrigin(url) {
    const message: ExtensionMessage = { type: "fetch-cross-origin", url };
    const reply: FetchReply = await chrome.runtime.sendMessage(message);
    if (!reply.ok) throw new Error(reply.error);
    return reply.body;
  },
  knownPost: (tweetId) => {
    // Before the page has finished loading, the first screen's data may not be read yet.
    if (!posts.get(tweetId)) readInlineData();
    return posts.get(tweetId);
  },
}).then((app) => {
  publishShareSettings(app.settings());
  extensionStore.onChange(publishShareSettings);
  chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
    if (message.type === "download-context-target") app.downloadContextTarget();
  });
}, console.error);
