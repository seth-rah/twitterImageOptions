export type ExtensionMessage =
  | { type: "open-tabs"; urls: string[] }
  | { type: "download-context-target" };

/** Share settings travel from the content script to the page-world script through this attribute. */
export const SHARE_SETTINGS_ATTRIBUTE = "data-tio-share";
