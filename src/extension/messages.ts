export type ExtensionMessage =
  | { type: "open-tabs"; urls: string[] }
  | { type: "download-context-target" }
  | { type: "fetch-cross-origin"; url: string };

export type FetchReply = { ok: true; body: string } | { ok: false; error: string };

/** Share settings travel from the content script to the page-world script through this attribute. */
export const SHARE_SETTINGS_ATTRIBUTE = "data-tio-share";
