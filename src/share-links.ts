import type { ShareSettings } from "./settings";

const POST_HOSTS = new Set([
  "x.com",
  "www.x.com",
  "mobile.x.com",
  "twitter.com",
  "www.twitter.com",
  "mobile.twitter.com",
]);
const POST_PATH = /^\/[^/]+\/status\/\d+/;

/** Rewrites a copied post link to the preferred embed-friendly domain; anything else passes through. */
export function rewriteStatusUrl(text: string, share: ShareSettings): string {
  const domain = share.shareDomain
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
  if (!share.shareEnabled || !domain) return text;

  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return text;
  }
  if (!POST_HOSTS.has(url.hostname) || !POST_PATH.test(url.pathname)) return text;

  url.host = domain;
  if (share.shareRemoveParams) {
    url.search = "";
    url.hash = "";
  }
  return url.toString();
}
