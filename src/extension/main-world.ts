import { installClipboardRewrite } from "../clipboard-hook";
import { installResponseCapture, relayResponses } from "../response-capture";
import { DEFAULT_SETTINGS, type ShareSettings, withDefaults } from "../settings";
import { SHARE_SETTINGS_ATTRIBUTE } from "./messages";

function currentShareSettings(): ShareSettings {
  try {
    const published = document.documentElement.getAttribute(SHARE_SETTINGS_ATTRIBUTE);
    return published ? withDefaults(JSON.parse(published)) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

installClipboardRewrite(window, currentShareSettings);
installResponseCapture(window, relayResponses(document));
