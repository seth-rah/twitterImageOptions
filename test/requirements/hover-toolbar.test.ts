import { describe, expect, it } from "vitest";
import { getByRole, queryByRole, within } from "../support/screen";
import { openTimeline, POSTS, post } from "../support/timeline";
import { click, hover, settle } from "../support/user";

function toolbarButtons(): string[] {
  const toolbar = getByRole("toolbar", "Image options");
  return ["Open original", "Download original", "Download all as ZIP"].filter((name) => {
    try {
      within(toolbar).getByRole("button", name);
      return true;
    } catch {
      return false;
    }
  });
}

describe("Hover toolbar", () => {
  it("offers open, download and ZIP while the pointer is over a post with several photos", async () => {
    await openTimeline();

    hover(post(POSTS.launch.id));

    expect(toolbarButtons()).toEqual(["Open original", "Download original", "Download all as ZIP"]);
  });

  it("offers no ZIP for a single photo", async () => {
    await openTimeline();

    hover(post(POSTS.galaxy.id));

    expect(toolbarButtons()).toEqual(["Open original", "Download original"]);
  });

  it("disappears over posts without photos and over the rest of the page", async () => {
    await openTimeline();
    hover(post(POSTS.launch.id));

    hover(post(POSTS.videoOnly.id));
    expect(queryByRole("toolbar")).toBeNull();

    hover(post(POSTS.launch.id));
    hover(document.body);
    expect(queryByRole("toolbar")).toBeNull();
  });

  it("stays put while the pointer moves onto it", async () => {
    await openTimeline();
    hover(post(POSTS.launch.id));
    const toolbar = getByRole("toolbar");

    hover(toolbar);

    expect(queryByRole("toolbar")).not.toBeNull();
  });

  it("opens the post's photos from the first one", async () => {
    await openTimeline();
    hover(post(POSTS.launch.id));

    click(getByRole("button", "Open original"));

    const dialog = getByRole("dialog");
    expect((within(dialog).getByRole("img", /.+/) as HTMLImageElement).src).toBe(
      POSTS.launch.originals[0],
    );
  });

  it("leaves out quoted photos when asked, so a quote of photos alone offers nothing", async () => {
    await openTimeline({ settings: { includeQuoted: false } });

    hover(post(POSTS.quoting.id));

    expect(queryByRole("toolbar")).toBeNull();
  });

  it("can be switched off, and follows that change without a reload", async () => {
    const { store } = await openTimeline();
    hover(post(POSTS.launch.id));

    await store.save({ showToolbar: false });
    await settle();
    expect(queryByRole("toolbar")).toBeNull();
    hover(post(POSTS.launch.id));
    expect(queryByRole("toolbar")).toBeNull();

    await store.save({ showToolbar: true });
    hover(post(POSTS.launch.id));
    expect(queryByRole("toolbar")).not.toBeNull();
  });
});
