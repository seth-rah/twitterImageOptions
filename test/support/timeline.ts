/** An x.com timeline (saved markup from public profiles) with the app running on it. */
import { readFileSync } from "node:fs";
import { afterEach } from "vitest";
import { type App, start } from "../../src/app";
import { DEFAULT_SETTINGS, type Settings, type SettingsStore } from "../../src/settings";

const TIMELINE = readFileSync("test/fixtures/x-timeline-2026-12.html", "utf8");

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

let running: App | null = null;

afterEach(() => {
  running?.stop();
  running = null;
});

export async function openTimeline(
  options: { settings?: Partial<Settings>; markup?: string; path?: string } = {},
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
  running = await start({ store, openTabs: (urls) => openedTabs.push(...urls) });
  return { app: running, store, openedTabs };
}
