import { describe, expect, it } from "vitest";
import { installClipboardRewrite } from "../../src/clipboard-hook";
import { DEFAULT_SETTINGS, type ShareSettings } from "../../src/settings";
import { fakePageWindow } from "../support/outside-world";
import { openTimeline, POSTS, photo, post } from "../support/timeline";
import { click, copy, hover, press, restPointerOn, select } from "../support/user";

/** x.com's own "Copy link" and native share, as they behave with the rewrite installed. */
function xcomShareMenu(preferences: Partial<ShareSettings> = {}) {
  const share: ShareSettings = { ...DEFAULT_SETTINGS, ...preferences };
  const { page, written, shared, navigator } = fakePageWindow();
  installClipboardRewrite(page, () => share);
  return {
    share,
    async copyLink(link: string) {
      await navigator.clipboard.writeText(link);
      return written.at(-1);
    },
    async shareLink(link: string) {
      await navigator.share({ title: "A post", url: link });
      return shared.at(-1);
    },
  };
}

describe("Copied post links use the preferred domain", () => {
  it("Copy link gives a fixupx.com link without tracking parameters by default", async () => {
    const menu = xcomShareMenu();

    expect(await menu.copyLink("https://x.com/NASA/status/2128238571848884457?s=20")).toBe(
      "https://fixupx.com/NASA/status/2128238571848884457",
    );
  });

  it("rewrites links from every x.com and twitter.com host", async () => {
    const menu = xcomShareMenu();

    for (const host of ["twitter.com", "www.x.com", "mobile.twitter.com"]) {
      expect(await menu.copyLink(`https://${host}/NASA/status/1?s=20`)).toBe(
        "https://fixupx.com/NASA/status/1",
      );
    }
  });

  it("keeps a link to a specific photo of the post", async () => {
    const menu = xcomShareMenu();

    expect(await menu.copyLink("https://x.com/NASA/status/1/photo/2")).toBe(
      "https://fixupx.com/NASA/status/1/photo/2",
    );
  });

  it("uses the chosen domain, however it was typed", async () => {
    const menu = xcomShareMenu({ shareDomain: " https://fxtwitter.com/ " });

    expect(await menu.copyLink("https://x.com/NASA/status/1")).toBe(
      "https://fxtwitter.com/NASA/status/1",
    );
  });

  it("follows a domain change without a reload", async () => {
    const menu = xcomShareMenu();

    menu.share.shareDomain = "vxtwitter.com";

    expect(await menu.copyLink("https://x.com/NASA/status/1")).toBe(
      "https://vxtwitter.com/NASA/status/1",
    );
  });

  it("keeps the link's parameters when asked to", async () => {
    const menu = xcomShareMenu({ shareRemoveParams: false });

    expect(await menu.copyLink("https://x.com/NASA/status/1?s=20")).toBe(
      "https://fixupx.com/NASA/status/1?s=20",
    );
  });

  it("leaves everything that isn't a single post link as it was", async () => {
    const menu = xcomShareMenu();

    for (const text of [
      "https://box.com/a/status/1",
      "https://x.com/home",
      "https://x.com/NASA",
      "look at https://x.com/NASA/status/1",
      "just some copied words",
    ]) {
      expect(await menu.copyLink(text)).toBe(text);
    }
  });

  it("leaves links untouched when rewriting is switched off or no domain is set", async () => {
    for (const preferences of [{ shareEnabled: false }, { shareDomain: "  " }]) {
      const menu = xcomShareMenu(preferences);

      expect(await menu.copyLink("https://x.com/NASA/status/1?s=20")).toBe(
        "https://x.com/NASA/status/1?s=20",
      );
    }
  });

  it("rewrites the link handed to the system share sheet", async () => {
    const menu = xcomShareMenu();

    expect(await menu.shareLink("https://x.com/NASA/status/1?s=20")).toEqual({
      title: "A post",
      url: "https://fixupx.com/NASA/status/1",
    });
  });

  it("still works in browsers without a share sheet", async () => {
    const { page, written, navigator } = fakePageWindow({ canShare: false });
    installClipboardRewrite(page, () => DEFAULT_SETTINGS);

    await navigator.clipboard.writeText("https://x.com/NASA/status/1");

    expect(written).toEqual(["https://fixupx.com/NASA/status/1"]);
  });
});

describe("Ctrl+C with nothing selected copies the post's link", () => {
  it("copies the rewritten link of the post under the pointer", async () => {
    await openTimeline();
    hover(post(POSTS.launch.id));

    expect(copy()).toBe(`https://fixupx.com/SpaceX/status/${POSTS.launch.id}`);
  });

  it("copies the link of the post whose text is under the pointer, though x.com hides that hover from the page", async () => {
    await openTimeline();
    hover(post(POSTS.galaxy.id));

    restPointerOn(post(POSTS.launch.id).querySelector("[lang]") as Element);

    expect(copy()).toBe(`https://fixupx.com/SpaceX/status/${POSTS.launch.id}`);
  });

  it("copies the link of the post focused with j/k", async () => {
    await openTimeline();
    const focused = post(POSTS.galaxy.id);
    focused.tabIndex = 0;
    focused.focus();

    expect(copy(focused)).toBe(`https://fixupx.com/NASA/status/${POSTS.galaxy.id}`);
  });

  it("copies the open post's link on a post page", async () => {
    await openTimeline({ path: "/NASA/status/2128238571848884457?s=20" });

    expect(copy()).toBe("https://fixupx.com/NASA/status/2128238571848884457");
  });

  it("copies the viewed post's link while its photos are open in the viewer", async () => {
    await openTimeline();
    hover(post(POSTS.galaxy.id));
    click(photo(POSTS.launch.id, 1));

    expect(copy()).toBe(`https://fixupx.com/SpaceX/status/${POSTS.launch.id}`);
  });

  it("stops copying the viewed post's link once the viewer is closed", async () => {
    await openTimeline();
    click(photo(POSTS.launch.id, 1));
    press("Escape");

    expect(copy()).toBeNull();
  });

  it("copies selected text as usual", async () => {
    await openTimeline();
    hover(post(POSTS.launch.id));
    select(post(POSTS.launch.id));

    expect(copy()).toBeNull();
  });

  it("copies from text fields as usual", async () => {
    await openTimeline();
    hover(post(POSTS.launch.id));
    const field = document.createElement("textarea");
    document.body.append(field);
    field.focus();

    expect(copy(field)).toBeNull();
  });

  it("copies nothing special away from posts or when rewriting is switched off", async () => {
    await openTimeline();
    expect(copy()).toBeNull();

    await openTimeline({ settings: { shareEnabled: false } });
    hover(post(POSTS.launch.id));
    expect(copy()).toBeNull();
  });
});
