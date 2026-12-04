import type { ShareSettings } from "./settings";
import { rewriteStatusUrl } from "./share-links";

type ExportFunction = <T extends (...args: never[]) => unknown>(fn: T, target: object) => T;

/**
 * x.com's "Copy link" calls navigator.clipboard.writeText from its own scripts and fires no
 * copy event, so the link can only be rewritten by wrapping writeText in the page's JS world.
 * Firefox userscripts need `exportFunction` to hand a function to the page.
 */
export function installClipboardRewrite(
  page: Window & typeof globalThis,
  share: () => ShareSettings,
  exportFunction?: ExportFunction,
): void {
  const expose = <T extends (...args: never[]) => unknown>(fn: T): T =>
    exportFunction ? exportFunction(fn, page) : fn;

  const clipboard = page.Clipboard?.prototype;
  const writeText = clipboard?.writeText;
  if (clipboard && writeText) {
    clipboard.writeText = expose(function (this: Clipboard, text: string) {
      return writeText.call(this, rewriteStatusUrl(String(text), share()));
    });
  }

  const nativeShare = page.navigator.share;
  if (nativeShare) {
    page.navigator.share = expose(function (this: Navigator, data?: ShareData) {
      const url = data?.url && rewriteStatusUrl(data.url, share());
      return nativeShare.call(this, url ? { ...data, url } : data);
    });
  }
}
