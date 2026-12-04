import { start } from "../app";
import type { Settings } from "../settings";
import { type ExtensionMessage, SHARE_SETTINGS_ATTRIBUTE } from "./messages";
import { extensionStore } from "./storage";

function publishShareSettings({ shareEnabled, shareDomain, shareRemoveParams }: Settings): void {
  document.documentElement.setAttribute(
    SHARE_SETTINGS_ATTRIBUTE,
    JSON.stringify({ shareEnabled, shareDomain, shareRemoveParams }),
  );
}

start({
  store: extensionStore,
  openTabs: (urls) => {
    const message: ExtensionMessage = { type: "open-tabs", urls };
    chrome.runtime.sendMessage(message).catch(console.error);
  },
}).then((app) => {
  publishShareSettings(app.settings());
  extensionStore.onChange(publishShareSettings);
  chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
    if (message.type === "download-context-target") app.downloadContextTarget();
  });
}, console.error);
