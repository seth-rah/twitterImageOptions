/** Fakes for everything outside the project: the network, saved files and the page clipboard. */
import { vi } from "vitest";

export interface SavedFile {
  name: string;
  blob: Blob;
}

/** Image bytes that identify which URL they were fetched from. */
export function imageBytes(url: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`image:${url}`);
}

export function fakeNetwork() {
  const requests: string[] = [];
  const failing: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    requests.push(url);
    if (failing.some((fragment) => url.includes(fragment)))
      return new Response(null, { status: 404 });
    return new Response(imageBytes(url), { status: 200 });
  });
  return {
    requests,
    failRequestsContaining(fragment: string) {
      failing.push(fragment);
    },
  };
}

/** Records files the page asks the browser to save. */
export function captureSavedFiles(): SavedFile[] {
  const saved: SavedFile[] = [];
  const blobs = new Map<string, Blob>();
  const createObjectURL = URL.createObjectURL;
  vi.spyOn(URL, "createObjectURL").mockImplementation((object: Blob | MediaSource) => {
    const url = createObjectURL.call(URL, object);
    if (object instanceof Blob) blobs.set(url, object);
    return url;
  });
  document.addEventListener("click", (event) => {
    const link = event.target;
    if (!(link instanceof HTMLAnchorElement) || !link.hasAttribute("download")) return;
    event.preventDefault();
    const blob = blobs.get(link.href);
    if (blob) saved.push({ name: link.download, blob });
  });
  return saved;
}

export async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Twitter's page as page-world scripts see it: it receives its API responses through `fetch` or
 * `XMLHttpRequest`, and `receive` plays one such response through whichever is asked for.
 */
export function fakeTwitterPage() {
  const served = new Map<string, string>();
  class XMLHttpRequest extends EventTarget {
    responseURL = "";
    responseType = "";
    responseText = "";
    open(_method: string, url: string): void {
      this.responseURL = url;
    }
    send(): void {
      this.responseText = served.get(this.responseURL) ?? "";
      queueMicrotask(() => this.dispatchEvent(new Event("load")));
    }
  }
  const page = {
    fetch: async (input: string) => new Response(served.get(input) ?? ""),
    XMLHttpRequest,
  } as unknown as Window & typeof globalThis;

  return {
    page,
    async receive(url: string, body: string, via: "fetch" | "xhr" = "fetch"): Promise<void> {
      served.set(url, body);
      if (via === "fetch") {
        await (await page.fetch(url)).text();
      } else {
        const request = new page.XMLHttpRequest();
        request.open("GET", url);
        request.send();
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

/** A stand-in for the browser window as page scripts see it, recording what reaches the clipboard. */
export function fakePageWindow({ canShare = true } = {}) {
  const written: string[] = [];
  const shared: ShareData[] = [];
  class Clipboard {
    async writeText(text: string): Promise<void> {
      written.push(text);
    }
  }
  const navigator = {
    clipboard: new Clipboard(),
    ...(canShare
      ? {
          async share(data?: ShareData): Promise<void> {
            if (data) shared.push(data);
          },
        }
      : {}),
  };
  const page = { Clipboard, navigator } as unknown as Window & typeof globalThis;
  return { page, written, shared, navigator: navigator as unknown as Navigator };
}
