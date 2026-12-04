import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { bytesOf, captureSavedFiles, fakeNetwork } from "../support/outside-world";
import { getByRole, queryAllByRole, queryByRole } from "../support/screen";
import {
  ENTRY_POINTS,
  openMediaTab,
  openTimeline,
  photo,
  TILES,
  watchXcom,
  watchXcomRouter,
} from "../support/timeline";
import { click, copy, hover, nextFrame } from "../support/user";

const GRID_REQUEST =
  "https://x.com/i/api/graphql/J4G_BfVy6LhnVaGEhbFVEw/UserPhotoTimeline?variables=%7B%7D";
const POST_REQUEST = "https://x.com/i/api/graphql/xyz/TweetDetail?variables=%7B%7D";

const HEART_PHOTOS = TILES.heart.originals.map((url) => `${url.slice(0, url.indexOf("?"))}.jpg`);

interface ApiPost {
  id: string;
  text: string;
  media: readonly string[];
}

/** The newer Twitter site's answer when its Media tab grid loads (shape captured 2026-12). */
function photoTimeline(posts: readonly ApiPost[]): string {
  return JSON.stringify({
    data: {
      user_result_by_screen_name: {
        id: "VXNlcjoxMTM0ODI4Mg==",
        result: {
          __typename: "User",
          profile_user_photo_timeline: {
            timeline: {
              instructions: [
                {
                  __typename: "TimelineAddToModule",
                  module_items: posts.map((post) => ({
                    entry_id: `tweet-${post.id}`,
                    item: {
                      content: {
                        __typename: "TimelineTweet",
                        tweet_results: {
                          rest_id: post.id,
                          result: {
                            __typename: "Tweet",
                            rest_id: post.id,
                            core: {
                              user_results: {
                                result: { rest_id: "11348282", core: { screen_name: "NASA" } },
                              },
                            },
                            details: { full_text: `${post.text} https://t.co/AbC123` },
                            legacy: {},
                            media_entities2: post.media.map((url) => ({
                              id_str: "1",
                              media_url_https: url,
                              original_info: { width: 1, height: 1 },
                            })),
                          },
                        },
                      },
                    },
                  })),
                },
              ],
            },
          },
        },
      },
    },
  });
}

/** The older Twitter site's answer for a post page. */
function olderPostDetail(post: ApiPost): string {
  return JSON.stringify({
    data: {
      threaded_conversation_with_injections_v2: {
        instructions: [
          {
            entries: [
              {
                content: {
                  itemContent: {
                    tweet_results: {
                      result: {
                        __typename: "TweetWithVisibilityResults",
                        tweet: {
                          rest_id: post.id,
                          core: { user_results: { result: { legacy: { screen_name: "NASA" } } } },
                          legacy: {
                            full_text: post.text,
                            extended_entities: {
                              media: post.media.map((url) => ({ media_url_https: url })),
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            ],
          },
        ],
      },
    },
  });
}

const HEART: ApiPost = { id: TILES.heart.id, text: "MAX POWER recap", media: HEART_PHOTOS };

function tile(id: string): HTMLImageElement {
  return photo(id, 1).querySelector("img") as HTMLImageElement;
}

function viewerPhotos(): string[] {
  const dialog = queryByRole("dialog");
  return queryAllByRole("img")
    .filter((image) => dialog?.contains(image))
    .map((image) => (image as HTMLImageElement).src);
}

describe("Profile Media tab", () => {
  it("leaves tile clicks to x.com when Media tab support is switched off", async () => {
    const { twitter } = await openMediaTab({ settings: { mediaTabEnabled: false } });
    await twitter.receive(GRID_REQUEST, photoTimeline([HEART]));
    const xcom = watchXcom();

    click(tile(TILES.heart.id));

    expect(xcom.clicks).toBe(1);
    expect(queryByRole("dialog")).toBeNull();
  });

  it.each(ENTRY_POINTS)(
    "one click on a tile opens every photo of its post, from what the grid already loaded (%s)",
    async (entryPoint) => {
      const { twitter, requests } = await openMediaTab({ entryPoint });
      await twitter.receive(GRID_REQUEST, photoTimeline([HEART]));
      const xcom = watchXcom();

      click(tile(TILES.heart.id));

      await vi.waitFor(() => expect(viewerPhotos()).toEqual(TILES.heart.originals));
      expect(getByRole("dialog", "Photos from @NASA")).toBeTruthy();
      expect(xcom.clicks).toBe(0);
      expect(requests).toEqual([]);
    },
  );

  it.each(ENTRY_POINTS)(
    "also picks up posts the page loads with XMLHttpRequest (%s)",
    async (entryPoint) => {
      const { twitter } = await openMediaTab({ entryPoint });
      await twitter.receive(GRID_REQUEST, photoTimeline([HEART]), "xhr");

      click(tile(TILES.heart.id));

      await vi.waitFor(() => expect(viewerPhotos()).toEqual(TILES.heart.originals));
    },
  );

  it("a tile on the first screen of a freshly loaded page opens every photo too", async () => {
    // Twitter sends the first screen's response inside the page: a quoted JSON string in an
    // inline script that runs once and removes itself, with "<" written as \x3C.
    const response = photoTimeline([{ ...HEART, text: "Launch day <3" }]);
    const literal = JSON.stringify(response).replaceAll("<", "\\x3C");
    await openMediaTab({
      pageScript: `($R=>$R[0]={kind:1,requestId:6,key:"J4G_BfVy6LhnVaGEhbFVEw",value:${literal}})([]);document.currentScript?.remove();`,
    });

    click(tile(TILES.heart.id));

    await vi.waitFor(() => expect(viewerPhotos()).toEqual(TILES.heart.originals));
  });

  it("a first-screen tile clicked before the page has finished loading opens every photo too", async () => {
    const literal = JSON.stringify(photoTimeline([HEART]));
    const { requests } = await openMediaTab({
      pageScript: `($R=>$R[0]={value:${literal}})([]);`,
      stillLoading: true,
    });

    click(tile(TILES.heart.id));

    await vi.waitFor(() => expect(viewerPhotos()).toEqual(TILES.heart.originals));
    expect(requests).toEqual([]);
  });

  it("finds the first screen's data even after a stray quote earlier in the page script", async () => {
    const literal = JSON.stringify(photoTimeline([HEART]));
    await openMediaTab({
      pageScript: `var q = /"/;($R=>$R[0]={value:${literal}})([]);`,
    });

    click(tile(TILES.heart.id));

    await vi.waitFor(() => expect(viewerPhotos()).toEqual(TILES.heart.originals));
  });

  it("also reads the first grid batch, which Twitter streams in parts", async () => {
    const { twitter } = await openMediaTab();
    const streamed = [
      "",
      "--graphql",
      "content-type: application/json",
      "",
      photoTimeline([HEART]),
      "--graphql",
      "content-type: application/json",
      "",
      '{"hasNext":false}',
      "--graphql--",
      "",
    ].join("\r\n");
    await twitter.receive(GRID_REQUEST, streamed);

    click(tile(TILES.heart.id));

    await vi.waitFor(() => expect(viewerPhotos()).toEqual(TILES.heart.originals));
  });

  it("also understands the older Twitter site's responses", async () => {
    const { twitter } = await openMediaTab();
    await twitter.receive(POST_REQUEST, olderPostDetail(HEART));

    click(tile(TILES.heart.id));

    await vi.waitFor(() => expect(viewerPhotos()).toEqual(TILES.heart.originals));
  });

  it("leaves a post's videos out of the photo viewer", async () => {
    const { twitter } = await openMediaTab();
    const video = "https://pbs.twimg.com/amplify_video_thumb/1234567890/img/Thumb.jpg";
    await twitter.receive(
      GRID_REQUEST,
      photoTimeline([{ ...HEART, media: [HEART_PHOTOS[0] as string, video] }]),
    );

    click(tile(TILES.heart.id));

    await vi.waitFor(() => expect(viewerPhotos()).toEqual([TILES.heart.originals[0]]));
  });

  it("downloads a tile's photos in their own format at the highest quality, with the post's text", async () => {
    const network = fakeNetwork();
    const saved = captureSavedFiles();
    const { twitter } = await openMediaTab();
    const media = [
      "https://pbs.twimg.com/media/PngOne.png",
      "https://pbs.twimg.com/media/JpgTwo.jpg",
    ];
    await twitter.receive(GRID_REQUEST, photoTimeline([{ ...HEART, text: "Two formats", media }]));

    click(tile(TILES.heart.id));
    await vi.waitFor(() => expect(viewerPhotos()).toHaveLength(2));
    click(getByRole("button", "Download ZIP (Z)"));

    await vi.waitFor(() => expect(saved).toHaveLength(1));
    expect(network.requests).toEqual([
      "https://pbs.twimg.com/media/PngOne?format=png&name=orig",
      "https://pbs.twimg.com/media/JpgTwo?format=jpg&name=orig",
    ]);
    const entries = unzipSync(await bytesOf((saved[0] as { blob: Blob }).blob));
    const text = strFromU8(entries[`NASA-${TILES.heart.id}.txt`] ?? new Uint8Array());
    expect(text).toContain("Two formats");
    expect(text).not.toContain("t.co");
  });

  it("falls back to the public embed API for a post the page hasn't loaded", async () => {
    const { requests } = await openMediaTab({
      responses: { "cdn.syndication.twimg.com/tweet-result": TILES.heart.embed },
    });

    click(tile(TILES.heart.id));

    await vi.waitFor(() => expect(viewerPhotos()).toEqual(TILES.heart.originals));
    expect(requests).toHaveLength(1);
  });

  it("still shows the tile's photo, and says so, when the rest of the post can't be loaded", async () => {
    await openMediaTab({
      responses: { "cdn.syndication.twimg.com/tweet-result": '{"__typename":"TweetTombstone"}' },
    });

    click(tile(TILES.heart.id));

    await vi.waitFor(() => expect(viewerPhotos()).toEqual([TILES.heart.originals[0]]));
    expect(getByRole("status", "Couldn't load the rest of this post")).toBeTruthy();
  });

  it("Ctrl+C with nothing selected copies the share link of the tile under the pointer", async () => {
    await openMediaTab();

    hover(tile(TILES.heart.id));

    expect(copy()).toBe(`https://fixupx.com/NASA/status/${TILES.heart.id}`);
  });

  it("leaves ctrl-clicks on tiles to x.com", async () => {
    const { twitter } = await openMediaTab();
    await twitter.receive(GRID_REQUEST, photoTimeline([HEART]));
    const xcom = watchXcom();

    click(tile(TILES.heart.id), { ctrlKey: true });

    expect(xcom.clicks).toBe(1);
  });
});

/** A profile's tab bar, as both frontends link it. */
const PROFILE_TABS = '<nav><a href="/NASA">Posts</a><a href="/NASA/media">Media</a></nav>';

function mediaTabLink(): HTMLElement {
  return getByRole("link", "Media");
}

describe("Default Media tab view", () => {
  it.each([
    ["photos", "/NASA/media?filter=photo"],
    ["live", "/NASA/media?filter=live"],
  ] as const)(
    "switching to a profile's Media tab opens the view picked in settings (%s)",
    async (mediaTabView, expected) => {
      await openTimeline({ markup: PROFILE_TABS, path: "/NASA", settings: { mediaTabView } });
      const router = watchXcomRouter();
      const xcom = watchXcom();

      click(mediaTabLink());

      expect(router.rendered).toEqual([expected]);
      expect(router.pageLoads).toEqual([]);
      expect(xcom.clicks).toBe(0);
    },
  );

  it("leaves the Media tab to x.com, which opens on videos, by default", async () => {
    await openTimeline({ markup: PROFILE_TABS, path: "/NASA" });
    const router = watchXcomRouter();
    const xcom = watchXcom();

    click(mediaTabLink());

    expect(router.rendered).toEqual([]);
    expect(xcom.clicks).toBe(1);
  });

  it("on the Media tab itself, its Videos view is still a click away", async () => {
    await openTimeline({
      markup:
        '<nav><a href="/NASA/media">Videos</a><a href="/NASA/media?filter=photo">Photos</a></nav>',
      path: "/NASA/media",
      settings: { mediaTabView: "photos" },
    });
    const router = watchXcomRouter();
    const xcom = watchXcom();

    click(getByRole("link", "Videos"));

    expect(router.rendered).toEqual([]);
    expect(xcom.clicks).toBe(1);
  });

  it("leaves ctrl-clicks on the Media tab to the browser", async () => {
    await openTimeline({
      markup: PROFILE_TABS,
      path: "/NASA",
      settings: { mediaTabView: "photos" },
    });
    const router = watchXcomRouter();
    const xcom = watchXcom();

    click(mediaTabLink(), { ctrlKey: true });

    expect(router.rendered).toEqual([]);
    expect(xcom.clicks).toBe(1);
  });
});

/** Page changes are noticed, then applied on the following frame. */
async function repainted(): Promise<void> {
  await nextFrame();
  await nextFrame();
}

describe("Media tab tile originals", () => {
  it("tiles show original photos by default", async () => {
    await openMediaTab();

    await repainted();

    expect(tile(TILES.heart.id).src).toBe(TILES.heart.originals[0]);
    expect(tile(TILES.heart.id).srcset).toBe("");
  });

  it("tiles keep x.com's previews when Media tab originals are switched off", async () => {
    await openMediaTab({ settings: { mediaTabOriginals: false } });
    const before = tile(TILES.heart.id).src;

    await repainted();

    expect(tile(TILES.heart.id).src).toBe(before);
    expect(before).not.toBe(TILES.heart.originals[0]);
  });

  it("tile originals follow their own switch, not the timeline's", async () => {
    await openMediaTab({ settings: { swapTimelineImages: false } });

    await repainted();

    expect(tile(TILES.heart.id).src).toBe(TILES.heart.originals[0]);
  });
});
