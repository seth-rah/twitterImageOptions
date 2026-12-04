import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  bytesOf,
  captureSavedFiles,
  fakeNetwork,
  imageBytes,
  type SavedFile,
} from "../support/outside-world";
import { getByRole, queryAllByRole } from "../support/screen";
import { openTimeline, POSTS, photo, post } from "../support/timeline";
import { click, hover, press, rightClick } from "../support/user";

let network: ReturnType<typeof fakeNetwork>;
let saved: SavedFile[];

beforeEach(() => {
  network = fakeNetwork();
  saved = captureSavedFiles();
});

async function savedFiles(count: number): Promise<SavedFile[]> {
  await vi.waitFor(() => expect(saved).toHaveLength(count));
  return saved;
}

async function zipEntries(file: SavedFile): Promise<Record<string, Uint8Array>> {
  return unzipSync(await bytesOf(file.blob));
}

/** Modification times of every entry, read from the ZIP's local file headers (PKZIP APPNOTE 4.3.7). */
function zipEntryDates(bytes: Uint8Array): Date[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dates: Date[] = [];
  let offset = 0;
  while (view.getUint32(offset, true) === 0x04034b50) {
    const time = view.getUint16(offset + 10, true);
    const date = view.getUint16(offset + 12, true);
    dates.push(
      new Date(
        (date >> 9) + 1980,
        ((date >> 5) & 15) - 1,
        date & 31,
        time >> 11,
        (time >> 5) & 63,
        (time & 31) * 2,
      ),
    );
    const size = view.getUint32(offset + 18, true);
    offset += 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true) + size;
  }
  return dates;
}

describe("Downloading photos", () => {
  it("saves the original of the photo on screen, named after the post", async () => {
    await openTimeline();
    click(photo(POSTS.launch.id, 2));

    press("d");

    const [file] = await savedFiles(1);
    expect(file?.name).toBe(`SpaceX-${POSTS.launch.id}-img2.jpg`);
    expect(await bytesOf(file?.blob ?? new Blob())).toEqual(imageBytes(POSTS.launch.originals[1]));
  });

  it("keeps each photo's original format", async () => {
    await openTimeline();
    click(photo(POSTS.quoted.id, 3));

    click(getByRole("button", /^Download \(D\)/));

    const [file] = await savedFiles(1);
    expect(file?.name).toBe(`bradj_TX-${POSTS.quoted.id}-img3.png`);
    expect(network.requests).toEqual([POSTS.quoted.originals[2]]);
  });

  it("saves every original of a post from the toolbar", async () => {
    await openTimeline();
    hover(post(POSTS.launch.id));

    click(getByRole("button", "Download original"));

    const files = await savedFiles(3);
    expect(files.map((file) => file.name).sort()).toEqual([
      `SpaceX-${POSTS.launch.id}-img1.jpg`,
      `SpaceX-${POSTS.launch.id}-img2.jpg`,
      `SpaceX-${POSTS.launch.id}-img3.jpg`,
    ]);
  });

  it("bundles a post's originals into a ZIP with a link to the post and its text", async () => {
    await openTimeline();
    hover(post(POSTS.launch.id));

    click(getByRole("button", "Download all as ZIP"));

    const [archive] = await savedFiles(1);
    expect(archive?.name).toBe(`SpaceX-${POSTS.launch.id}.zip`);
    const entries = await zipEntries(archive as SavedFile);
    const base = `SpaceX-${POSTS.launch.id}`;
    expect(Object.keys(entries).sort()).toEqual([
      `${base}-img1.jpg`,
      `${base}-img2.jpg`,
      `${base}-img3.jpg`,
      `${base}.txt`,
      `${base}.url`,
    ]);
    expect(entries[`${base}-img3.jpg`]).toEqual(imageBytes(POSTS.launch.originals[2]));
    const postUrl = `https://x.com/SpaceX/status/${POSTS.launch.id}`;
    expect(strFromU8(entries[`${base}.url`] ?? new Uint8Array())).toContain(`URL=${postUrl}`);
    const about = strFromU8(entries[`${base}.txt`] ?? new Uint8Array());
    expect(about).toContain(postUrl);
    expect(about).toContain("@SpaceX");
    expect(about).toContain("2026-11-30T09:17:42.220Z");
    expect(about).toContain(POSTS.launch.text);
  });

  it("dates everything in the ZIP to when the post was published", async () => {
    await openTimeline();
    click(photo(POSTS.launch.id, 1));

    press("z");

    const [archive] = await savedFiles(1);
    const published = new Date("2026-11-30T09:17:42.220Z");
    const dates = zipEntryDates(await bytesOf(archive?.blob ?? new Blob()));
    expect(dates).toHaveLength(5);
    for (const date of dates) {
      expect(Math.abs(date.getTime() - published.getTime())).toBeLessThan(2000);
    }
  });

  it("has no ZIP for a single photo", async () => {
    await openTimeline();
    click(photo(POSTS.galaxy.id, 1));

    press("z");

    expect(queryAllByRole("button", /ZIP/)).toHaveLength(0);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(saved).toHaveLength(0);
  });

  it("tells the user when a download fails", async () => {
    await openTimeline();
    network.failRequestsContaining("HYkFs7FXIAA3AU5");
    vi.spyOn(console, "error").mockImplementation(() => {});
    click(photo(POSTS.galaxy.id, 1));

    press("d");

    await vi.waitFor(() => expect(getByRole("status", "Download failed")).toBeTruthy());
    expect(saved).toHaveLength(0);
  });

  it("saves the original of a right-clicked photo when the browser menu asks for it", async () => {
    const { app } = await openTimeline();

    rightClick(photo(POSTS.launch.id, 3));
    app.downloadContextTarget();

    const [file] = await savedFiles(1);
    expect(file?.name).toBe(`SpaceX-${POSTS.launch.id}-img3.jpg`);
  });

  it("saves a right-clicked x.com image that isn't part of a post under its own name", async () => {
    const { app } = await openTimeline();
    const image = document.createElement("img");
    image.src = "https://pbs.twimg.com/media/LOOSEIMAGE?format=png&name=small";
    document.body.append(image);

    rightClick(image);
    app.downloadContextTarget();

    const [file] = await savedFiles(1);
    expect(file?.name).toBe("LOOSEIMAGE.png");
    expect(network.requests).toEqual([
      "https://pbs.twimg.com/media/LOOSEIMAGE?format=png&name=orig",
    ]);
  });

  it("understands x.com's older image addresses too", async () => {
    const { app } = await openTimeline();
    const image = document.createElement("img");
    image.src = "https://pbs.twimg.com/media/OLDSTYLE.png:large";
    document.body.append(image);

    rightClick(image);
    app.downloadContextTarget();

    const [file] = await savedFiles(1);
    expect(file?.name).toBe("OLDSTYLE.png");
    expect(network.requests).toEqual(["https://pbs.twimg.com/media/OLDSTYLE?format=png&name=orig"]);
  });

  it("ignores the save request when the right-click wasn't on a photo", async () => {
    const { app } = await openTimeline();

    rightClick(post(POSTS.videoOnly.id));
    app.downloadContextTarget();

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(network.requests).toHaveLength(0);
  });
});
