import { installClipboardRewrite } from "../clipboard-hook";
import { installResponseCapture } from "../response-capture";
import { DEFAULT_SETTINGS, type ShareSettings, withDefaults } from "../settings";
import { API_RESPONSE_EVENT, SHARE_SETTINGS_ATTRIBUTE } from "./messages";

function currentShareSettings(): ShareSettings {
  try {
    const published = document.documentElement.getAttribute(SHARE_SETTINGS_ATTRIBUTE);
    return published ? withDefaults(JSON.parse(published)) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

installClipboardRewrite(window, currentShareSettings);
installResponseCapture(window, (body) =>
  document.dispatchEvent(new CustomEvent(API_RESPONSE_EVENT, { detail: body })),
);
