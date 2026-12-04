import { describe, expect, it } from "vitest";
import { openTimeline, POSTS, post } from "../support/timeline";
import { nextFrame } from "../support/user";

/** Page changes are noticed, then applied on the following frame. */
async function repainted(): Promise<void> {
  await nextFrame();
  await nextFrame();
}

function postPhotos(id: string): HTMLImageElement[] {
  return [...post(id).querySelectorAll<HTMLImageElement>('img[src*="/media/"]')];
}

function showsOriginals(id: string): boolean {
  return postPhotos(id).every((img) => img.src.endsWith("name=orig") && !img.srcset);
}

describe("Loading originals in the timeline", () => {
  it("leaves x.com's images alone when switched off", async () => {
    await openTimeline({ settings: { swapTimelineImages: false } });
    const before = postPhotos(POSTS.launch.id).map((img) => img.src);

    await repainted();

    expect(postPhotos(POSTS.launch.id).map((img) => img.src)).toEqual(before);
  });

  it("shows every post photo at original size by default", async () => {
    await openTimeline();

    await repainted();

    expect(postPhotos(POSTS.launch.id).map((img) => img.src)).toEqual(POSTS.launch.originals);
    expect(showsOriginals(POSTS.galaxy.id)).toBe(true);
    expect(showsOriginals(POSTS.quoting.id)).toBe(true);
  });

  it("also upgrades photos that load later, or that x.com shrinks again", async () => {
    await openTimeline({ settings: { swapTimelineImages: true } });
    await repainted();

    const [first] = postPhotos(POSTS.launch.id);
    first?.setAttribute("src", "https://pbs.twimg.com/media/HYXMDzwWkAAIg4Z?format=jpg&name=small");
    post(POSTS.galaxy.id).insertAdjacentHTML(
      "beforeend",
      '<img src="https://pbs.twimg.com/media/LATER?format=png&name=small">',
    );
    await repainted();

    expect(first?.src).toBe(POSTS.launch.originals[0]);
    expect(postPhotos(POSTS.galaxy.id).at(-1)?.src).toBe(
      "https://pbs.twimg.com/media/LATER?format=png&name=orig",
    );
  });

  it("can be switched on and off without a reload", async () => {
    const { store } = await openTimeline({ settings: { swapTimelineImages: false } });

    await store.save({ swapTimelineImages: true });
    await repainted();
    expect(showsOriginals(POSTS.launch.id)).toBe(true);

    await store.save({ swapTimelineImages: false });
    post(POSTS.galaxy.id).insertAdjacentHTML(
      "beforeend",
      '<img src="https://pbs.twimg.com/media/AFTEROFF?format=jpg&name=small">',
    );
    await repainted();
    expect(postPhotos(POSTS.galaxy.id).at(-1)?.src).toContain("name=small");
  });
});
