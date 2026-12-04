import { describe, expect, it } from "vitest";
import { getByRole, queryAllByRole, queryByRole, within } from "../support/screen";
import { openTimeline, POSTS, photo, post, watchXcom, watchXcomRouter } from "../support/timeline";
import { click, hover, middleClick, press } from "../support/user";

/** Every photo in the viewer, top to bottom. */
function viewerPhotos(): HTMLImageElement[] {
  const dialog = getByRole("dialog");
  return queryAllByRole("img").filter(
    (image) => dialog.shadowRoot?.contains(image) || dialog.contains(image),
  ) as HTMLImageElement[];
}

/** The photo the viewer has scrolled to, which Download and Open act on. */
function viewerPhoto(): HTMLImageElement {
  const current = viewerPhotos().find((image) => image.getAttribute("aria-current") === "true");
  if (!current) throw new Error("No photo is marked as the one on screen");
  return current;
}

describe("Opening photos at original size", () => {
  it("clicking a photo shows that exact photo at original size instead of x.com's own viewer", async () => {
    await openTimeline();
    const xcom = watchXcom();

    click(photo(POSTS.launch.id, 2));

    expect(viewerPhoto().src).toBe(POSTS.launch.originals[1]);
    expect(getByRole("dialog", `Photos from @${POSTS.launch.user}`)).toBeTruthy();
    expect(xcom.clicks).toBe(0);
  });

  it("shows all of the post's photos at original size in one scrolling column", async () => {
    await openTimeline();

    click(photo(POSTS.launch.id, 2));

    expect(viewerPhotos().map((image) => image.src)).toEqual(POSTS.launch.originals);
  });

  it("shows which photo of the post is on screen", async () => {
    await openTimeline();

    click(photo(POSTS.launch.id, 2));

    expect(within(getByRole("dialog")).text()).toContain("2 / 3");
  });

  it("jumps a whole photo at a time with the left/right arrow keys and j/k, stopping at the ends", async () => {
    await openTimeline();
    click(photo(POSTS.launch.id, 1));

    press("ArrowRight");
    expect(viewerPhoto().src).toBe(POSTS.launch.originals[1]);
    press("j");
    expect(viewerPhoto().src).toBe(POSTS.launch.originals[2]);
    press("j");
    expect(viewerPhoto().src).toBe(POSTS.launch.originals[2]);
    press("k");
    expect(viewerPhoto().src).toBe(POSTS.launch.originals[1]);
    press("ArrowLeft");
    press("ArrowLeft");
    expect(viewerPhoto().src).toBe(POSTS.launch.originals[0]);
    expect(within(getByRole("dialog")).text()).toContain("1 / 3");
  });

  it("leaves Up, Down, Space and Page keys to scroll the column normally", async () => {
    await openTimeline();
    click(photo(POSTS.launch.id, 1));

    for (const key of ["ArrowDown", "ArrowUp", " ", "PageDown", "PageUp"]) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
  });

  it("has no counter or ZIP for a single photo", async () => {
    await openTimeline();

    click(photo(POSTS.galaxy.id, 1));

    const dialog = within(getByRole("dialog"));
    expect(dialog.text()).not.toContain("1 / 1");
    expect(dialog.queryByRole("button", /ZIP/)).toBeNull();
  });

  it("switches to a light background for transparent photos with b or its button", async () => {
    await openTimeline();
    click(photo(POSTS.galaxy.id, 1));
    const lightBackground = () => getByRole("button", /^Light background/);

    expect(lightBackground().getAttribute("aria-pressed")).toBe("false");
    press("b");
    expect(lightBackground().getAttribute("aria-pressed")).toBe("true");
    click(lightBackground());
    expect(lightBackground().getAttribute("aria-pressed")).toBe("false");
  });

  it("keeps keys pressed in the viewer away from x.com's shortcuts", async () => {
    await openTimeline();
    click(photo(POSTS.launch.id, 1));
    const xcom = watchXcom();

    for (const key of ["j", "k", "f", "b", "ArrowRight", "ArrowLeft"]) press(key);

    expect(xcom.keys).toBe(0);
  });

  it("closes with Escape or the close button and gives page scrolling back", async () => {
    await openTimeline();

    click(photo(POSTS.galaxy.id, 1));
    expect(document.documentElement.style.overflow).toBe("hidden");
    press("Escape");
    expect(queryByRole("dialog")).toBeNull();
    expect(document.documentElement.style.overflow).toBe("");

    click(photo(POSTS.galaxy.id, 1));
    click(getByRole("button", /^Close/));
    expect(queryByRole("dialog")).toBeNull();
  });

  it("opens fitted to the window height by default, and the fit can be changed", async () => {
    await openTimeline();
    click(photo(POSTS.galaxy.id, 1));
    const dialog = within(getByRole("dialog"));

    expect(dialog.text()).toContain("Fit height");
    press("f");
    expect(dialog.text()).toContain("Fit window");
    click(getByRole("button", /^Change fit/));
    expect(dialog.text()).toContain("Fit width");
    press("f");
    expect(dialog.text()).toContain("Full size");
    press("f");
    expect(dialog.text()).toContain("Fit height");
  });

  it("opens in the preferred fit when one is set", async () => {
    await openTimeline({ settings: { viewerFit: "full" } });

    click(photo(POSTS.galaxy.id, 1));

    expect(within(getByRole("dialog")).text()).toContain("Full size");
  });

  it("describes the photo with the post's own alt text", async () => {
    await openTimeline();

    click(photo(POSTS.galaxy.id, 1));

    expect(viewerPhoto().alt).toMatch(/^A bright, swirling galaxy/);
  });

  it("alt+click opens every original of the post in new tabs instead", async () => {
    const { openedTabs } = await openTimeline();

    click(photo(POSTS.launch.id, 2), { altKey: true });

    expect(openedTabs).toEqual(POSTS.launch.originals);
    expect(queryByRole("dialog")).toBeNull();
  });

  it("can prefer new tabs, with alt+click opening the viewer", async () => {
    const { openedTabs } = await openTimeline({ settings: { clickAction: "tabs" } });

    click(photo(POSTS.galaxy.id, 1));
    expect(openedTabs).toEqual(POSTS.galaxy.originals);

    click(photo(POSTS.galaxy.id, 1), { altKey: true });
    expect(viewerPhoto().src).toBe(POSTS.galaxy.originals[0]);
  });

  it("opens the photo shown in the viewer in a new tab on request", async () => {
    const { openedTabs } = await openTimeline();
    click(photo(POSTS.launch.id, 3));

    click(getByRole("button", "Open original in new tab"));

    expect(openedTabs).toEqual([POSTS.launch.originals[2]]);
  });

  it("Open post goes to the post in this tab the way x.com's links do, so Back returns here", async () => {
    await openTimeline();
    const router = watchXcomRouter();
    const before = history.length;
    click(photo(POSTS.launch.id, 2));

    click(getByRole("button", "Open post (P)"));

    expect(router.rendered).toEqual([`/SpaceX/status/${POSTS.launch.id}`]);
    expect(router.pageLoads).toEqual([]);
    expect(history.length).toBe(before + 1);
    expect(queryByRole("dialog")).toBeNull();
  });

  it("p opens the post in this tab", async () => {
    await openTimeline();
    const router = watchXcomRouter();
    click(photo(POSTS.galaxy.id, 1));

    press("p");

    expect(router.rendered).toEqual([`/NASA/status/${POSTS.galaxy.id}`]);
  });

  it("ctrl-, cmd- or middle-clicking Open post opens it in a new tab and keeps the viewer", async () => {
    const { openedTabs } = await openTimeline();
    const router = watchXcomRouter();
    click(photo(POSTS.galaxy.id, 1));
    const button = getByRole("button", "Open post (P)");

    click(button, { ctrlKey: true });
    click(button, { metaKey: true });
    middleClick(button);

    const url = `https://x.com/NASA/status/${POSTS.galaxy.id}`;
    expect(openedTabs).toEqual([url, url, url]);
    expect(router.rendered).toEqual([]);
    expect(router.pageLoads).toEqual([]);
    expect(getByRole("dialog")).toBeTruthy();
  });

  it("leaves ctrl-, shift- and cmd-clicks to x.com", async () => {
    await openTimeline();
    const xcom = watchXcom();

    for (const modifier of ["ctrlKey", "shiftKey", "metaKey"] as const) {
      click(photo(POSTS.galaxy.id, 1), { [modifier]: true });
    }

    expect(queryByRole("dialog")).toBeNull();
    expect(xcom.clicks).toBe(3);
  });

  it("leaves photo clicks to x.com when click-to-open is switched off", async () => {
    await openTimeline({ settings: { clickOpensViewer: false } });
    const xcom = watchXcom();

    click(photo(POSTS.galaxy.id, 1));

    expect(queryByRole("dialog")).toBeNull();
    expect(xcom.clicks).toBe(1);
  });

  it("does nothing on x.com when the image tools are switched off", async () => {
    await openTimeline({ settings: { enabled: false } });

    click(photo(POSTS.galaxy.id, 1));
    hover(post(POSTS.galaxy.id));
    press("v");

    expect(queryByRole("dialog")).toBeNull();
    expect(queryByRole("toolbar")).toBeNull();
  });

  it("v opens the photos of the post under the pointer", async () => {
    await openTimeline();
    hover(post(POSTS.launch.id));

    press("v");

    expect(viewerPhoto().src).toBe(POSTS.launch.originals[0]);
  });

  it("v opens the photos of the post focused with j/k", async () => {
    await openTimeline();
    const focused = post(POSTS.galaxy.id);
    focused.tabIndex = 0;
    focused.focus();

    press("v", focused);

    expect(viewerPhoto().src).toBe(POSTS.galaxy.originals[0]);
  });

  it("v types normally in text fields", async () => {
    await openTimeline();
    hover(post(POSTS.launch.id));
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();

    press("v", field);

    expect(queryByRole("dialog")).toBeNull();
  });

  it("includes photos from a quoted post by default", async () => {
    await openTimeline();
    hover(post(POSTS.quoting.id));

    press("v");

    expect(viewerPhoto().src).toBe(POSTS.quoted.originals[0]);
    expect(within(getByRole("dialog")).text()).toContain("1 / 3");
  });

  it("a clicked quoted photo still opens when quoted photos are excluded", async () => {
    await openTimeline({ settings: { includeQuoted: false } });

    click(photo(POSTS.quoted.id, 2));

    expect(viewerPhoto().src).toBe(POSTS.quoted.originals[1]);
  });

  it("works on x.com's older page layout, where the photo sits inside its link", async () => {
    await openTimeline({
      markup: `
        <article>
          <a href="/someone/status/42">2h</a>
          <a href="/someone/status/42/photo/1">
            <div><img alt="" src="https://pbs.twimg.com/media/OLDLAYOUT?format=png&name=small"></div>
          </a>
        </article>`,
    });

    click(photo("42", 1));

    expect(viewerPhoto().src).toBe("https://pbs.twimg.com/media/OLDLAYOUT?format=png&name=orig");
  });
});
