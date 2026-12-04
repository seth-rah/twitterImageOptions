type ExportFunction = <T extends (...args: never[]) => unknown>(fn: T, target: object) => T;

/** Twitter's own API calls: the grid, timelines and post pages all load through GraphQL. */
const API_PATH = "/graphql/";

/**
 * Hands every Twitter API response the page receives to `onResponse`, without changing it.
 * A Media tab tile shows one photo, but the grid's own response already holds the whole post,
 * so reading it here means a click needs no request of our own. Runs in the page's JS world;
 * Firefox userscripts need `exportFunction` to hand functions to the page.
 */
export function installResponseCapture(
  page: Window & typeof globalThis,
  onResponse: (body: string, url: string) => void,
  exportFunction?: ExportFunction,
): void {
  const expose = <T extends (...args: never[]) => unknown>(fn: T): T =>
    exportFunction ? exportFunction(fn, page) : fn;

  const pageFetch = page.fetch;
  if (pageFetch) {
    page.fetch = expose((...args: Parameters<typeof fetch>) => {
      const pending = pageFetch.apply(page, args);
      const input = args[0];
      const url = typeof input === "object" && "url" in input ? input.url : String(input);
      if (url.includes(API_PATH)) {
        pending.then(
          (response) =>
            response
              .clone()
              .text()
              .then((body) => onResponse(body, url)),
          () => {},
        );
      }
      return pending;
    });
  }

  const xhr = page.XMLHttpRequest?.prototype;
  const send = xhr?.send;
  if (xhr && send) {
    xhr.send = expose(function (this: XMLHttpRequest, ...args: Parameters<typeof send>) {
      this.addEventListener("load", () => {
        if (!this.responseURL.includes(API_PATH)) return;
        if (this.responseType === "" || this.responseType === "text")
          onResponse(this.responseText, this.responseURL);
      });
      return send.apply(this, args);
    });
  }
}

/** Where `captureInlineData` reports its finds come from. */
export const INLINE_DATA_SOURCE = "inline-page-data";

/**
 * JSON documents written as double-quoted JS string literals in a script's text. Twitter's newer
 * site streams its first screen's API responses into the page that way.
 */
function embeddedJson(script: string): string[] {
  const found: string[] = [];
  for (const [, literal = ""] of script.matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
    if (!literal.startsWith("{") || !literal.includes("rest_id")) continue;
    try {
      // JS-only escapes (\x41, \') have no JSON equivalent; rewrite them before parsing.
      const json = literal.replace(/\\x([\da-fA-F]{2})/g, "\\u00$1").replace(/\\'/g, "'");
      found.push(JSON.parse(`"${json}"`));
    } catch {
      // Not a JSON string after all.
    }
  }
  return found;
}

/**
 * The first screen of a freshly loaded page isn't an API call: Twitter's newer site sends those
 * responses inside the page, in inline scripts that run once and remove themselves. This keeps
 * every inline script added while the page loads and reads the responses in them once parsing
 * is done. Started after loading, it reads the inline scripts already in the page.
 */
export function captureInlineData(
  root: Document,
  onResponse: (body: string, url: string) => void,
): void {
  const scripts: Element[] = [];
  const readAll = () => {
    for (const script of scripts.splice(0)) {
      for (const body of embeddedJson(script.textContent ?? ""))
        onResponse(body, INLINE_DATA_SOURCE);
    }
  };
  // nodeType, not instanceof: Firefox userscripts see page nodes from another JS world.
  const keep = (node: Node | null) => {
    if (node?.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    if (element.nodeName === "SCRIPT" && !element.hasAttribute("src")) scripts.push(element);
    scripts.push(...element.querySelectorAll("script:not([src])"));
  };

  if (root.readyState !== "loading") {
    keep(root.documentElement);
    readAll();
    return;
  }
  const observer = new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) keep(node);
  });
  observer.observe(root, { childList: true, subtree: true });
  root.addEventListener(
    "DOMContentLoaded",
    () => {
      for (const record of observer.takeRecords()) for (const node of record.addedNodes) keep(node);
      observer.disconnect();
      readAll();
    },
    { once: true },
  );
}
