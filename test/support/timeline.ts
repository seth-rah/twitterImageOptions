/** An x.com timeline or Media tab (saved markup from public profiles) with the app running on it. */
import { readFileSync } from "node:fs";
import { afterEach, vi } from "vitest";
import { type App, start } from "../../src/app";
import { createPostStore, type PostData } from "../../src/post-data";
import {
  captureInlineData,
  installResponseCapture,
  onRelayedResponse,
  relayResponses,
} from "../../src/response-capture";
import { DEFAULT_SETTINGS, type Settings, type SettingsStore } from "../../src/settings";
import { fakeTwitterPage } from "./outside-world";

const TIMELINE = readFileSync("test/fixtures/x-timeline-2026-12.html", "utf8");
const MEDIA_GRID = readFileSync("test/fixtures/x-media-grid-2026-12.html", "utf8");

/** Posts in the saved timeline, with the original-size URLs of their photos. */
export const POSTS = {
  galaxy: {
    user: "NASA",
    id: "2128238571848884457",
    originals: ["https://pbs.twimg.com/media/HYkFs7FXIAA3AU5?format=jpg&name=orig"],
    text: /Hubble telescope is gazing into the universe/,
  },
  videoOnly: { user: "NASA", id: "2128596701346767117" },
  launch: {
    user: "SpaceX",
    id: "2127331223408132364",
    originals: [
      "https://pbs.twimg.com/media/HYXMDzwWkAAIg4Z?format=jpg&name=orig",
      "https://pbs.twimg.com/media/HYXMEjOXUAICkAO?format=jpg&name=orig",
      "https://pbs.twimg.com/media/HYXMF2pXYAIr8Dy?format=jpg&name=orig",
    ],
    text: "Falcon 9 launches USSF-380 to orbit from pad 4E in California",
  },
  quoting: { user: "SpaceX", id: "2128634286739747013" },
  quoted: {
    user: "bradj_TX",
    id: "2128628664288047298",
    originals: [
      "https://pbs.twimg.com/media/HYpmxMgWAAAo7W6?format=jpg&name=orig",
      "https://pbs.twimg.com/media/HYpm9WjWgAAkyEi?format=png&name=orig",
      "https://pbs.twimg.com/media/HYpngTCXAAAWkJM?format=png&name=orig",
    ],
  },
} as const;

export function post(id: string): HTMLElement {
  const article = document.querySelector(`a[href$="/status/${id}"]`)?.closest("article");
  if (!article) throw new Error(`Post ${id} is not on the page`);
  return article;
}

export function photo(postId: string, number: number): HTMLElement {
  const link = document.querySelector<HTMLElement>(`a[href$="/status/${postId}/photo/${number}"]`);
  if (!link) throw new Error(`Photo ${number} of post ${postId} is not on the page`);
  return link;
}

export function memoryStore(
  initial: Partial<Settings> = {},
): SettingsStore & { current: Settings } {
  const listeners: ((settings: Settings) => void)[] = [];
  const store = {
    current: { ...DEFAULT_SETTINGS, ...initial },
    async load() {
      return store.current;
    },
    async save(patch: Partial<Settings>) {
      store.current = { ...store.current, ...patch };
      for (const listener of listeners) listener(store.current);
    },
    onChange(listener: (settings: Settings) => void) {
      listeners.push(listener);
    },
  };
  return store;
}

/** Counts events that reach x.com's own handlers (which listen on the document). */
export function watchXcom() {
  const reactions = { clicks: 0, keys: 0 };
  document.addEventListener("click", () => reactions.clicks++);
  document.addEventListener("keydown", () => reactions.keys++);
  return reactions;
}

/**
 * x.com's router: on popstate it renders whatever URL the page is at, as it does for its own
 * links. Records the paths it rendered, and every page load (a navigation the router never sees).
 */
export function watchXcomRouter() {
  const router = { rendered: [] as string[], pageLoads: [] as unknown[][] };
  window.addEventListener("popstate", () =>
    router.rendered.push(location.pathname + location.search),
  );
  vi.spyOn(window, "open").mockImplementation((...args) => {
    router.pageLoads.push(args);
    return null;
  });
  return router;
}

/** Cross-origin response bodies (or HTTP error statuses) keyed by a fragment of their URL. */
export type Responses = Record<string, string | number>;

let running: App | null = null;

afterEach(() => {
  running?.stop();
  running = null;
  Reflect.deleteProperty(document, "readyState");
});

export async function openTimeline(
  options: {
    settings?: Partial<Settings>;
    markup?: string;
    path?: string;
    responses?: Responses;
    knownPost?: (tweetId: string) => PostData | undefined;
  } = {},
) {
  running?.stop();
  document.getSelection()?.removeAllRanges();
  document.documentElement.style.overflow = "";
  for (const element of [...document.documentElement.children]) {
    if (element !== document.head && element !== document.body) element.remove();
  }
  document.body.innerHTML = options.markup ?? TIMELINE;
  history.replaceState(null, "", options.path ?? "/home");

  const store = memoryStore(options.settings);
  const openedTabs: string[] = [];
  const requests: string[] = [];
  const responses = options.responses ?? {};
  running = await start({
    store,
    openTabs: (urls) => openedTabs.push(...urls),
    async fetchCrossOrigin(url) {
      requests.push(url);
      const answer = Object.entries(responses).find(([fragment]) => url.includes(fragment))?.[1];
      if (typeof answer === "string") return answer;
      throw new Error(`HTTP ${answer ?? 404} for ${url}`);
    },
    knownPost: options.knownPost ?? (() => undefined),
  });
  return { app: running, store, openedTabs, requests };
}

/** The two builds, which differ in how Twitter's API responses reach the app. */
export const ENTRY_POINTS = ["userscript", "extension"] as const;

/**
 * NASA's Media tab (photos view), wired the way the entry points wire it: Twitter's API responses
 * reach the app through the page-world response capture (`twitter.receive` plays one in), directly
 * in the userscript and through the page-world bridge in the extension; the first screen's data
 * comes from inline scripts in the page as it loads (`pageScript`). With `stillLoading` the
 * page hasn't finished loading when the test goes on.
 */
export async function openMediaTab(
  options: {
    settings?: Partial<Settings>;
    responses?: Responses;
    pageScript?: string;
    stillLoading?: boolean;
    entryPoint?: (typeof ENTRY_POINTS)[number];
  } = {},
) {
  const posts = createPostStore();
  const twitter = fakeTwitterPage();
  if (options.entryPoint === "extension") {
    installResponseCapture(twitter.page, relayResponses(document));
    onRelayedResponse(document, posts.addResponse);
  } else {
    installResponseCapture(twitter.page, posts.addResponse);
  }
  if (options.pageScript) {
    // The page is still loading when the app starts, as it is at document-start.
    Object.defineProperty(document, "readyState", { configurable: true, get: () => "loading" });
  }
  const readInlineData = captureInlineData(document, posts.addResponse);
  const opened = await openTimeline({
    markup: options.pageScript ? `${MEDIA_GRID}<script>${options.pageScript}</script>` : MEDIA_GRID,
    path: "/NASA/media",
    settings: options.settings ?? {},
    responses: options.responses ?? {},
    knownPost: (tweetId) => {
      // Before the page has finished loading, the first screen's data may not be read yet.
      if (!posts.get(tweetId)) readInlineData();
      return posts.get(tweetId);
    },
  });
  if (options.pageScript && !options.stillLoading) {
    Reflect.deleteProperty(document, "readyState");
    document.dispatchEvent(new Event("DOMContentLoaded"));
  }
  return { ...opened, twitter };
}

/** A tile of the saved Media tab grid. */
export const TILES = {
  /** Shows the first of four photos. */
  heart: {
    id: "2119846862286930036",
    originals: [
      "https://pbs.twimg.com/media/HWs1ch3WUAAyaeo?format=jpg&name=orig",
      "https://pbs.twimg.com/media/HWs1dCeWsAAl3Fo?format=jpg&name=orig",
      "https://pbs.twimg.com/media/HWs1dyhWoAAgNlr?format=jpg&name=orig",
      "https://pbs.twimg.com/media/HWs1e44XsAAZhkB?format=jpg&name=orig",
    ],
    embed: readFileSync("test/fixtures/embed-2119846862286930036.json", "utf8"),
  },
} as const;
