import { strToU8, type Zippable, zipSync } from "fflate";
import { type Tweet, type TweetPhoto, tweetText } from "./dom";
import { archiveBaseName, imageFilename, type MediaRef, originalUrl, tweetDate } from "./media";

const BLOB_URL_LIFETIME_MS = 30_000;

async function fetchOriginal(media: MediaRef): Promise<Blob> {
  const url = originalUrl(media);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${url} (HTTP ${response.status})`);
  return response.blob();
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.documentElement.append(link);
  link.click();
  link.remove();
  // Revoking immediately cancels the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), BLOB_URL_LIFETIME_MS);
}

export async function saveMedia(media: MediaRef, filename: string): Promise<void> {
  saveBlob(await fetchOriginal(media), filename);
}

export function photoFilename(photo: TweetPhoto): string {
  return imageFilename({ ...photo, format: photo.media.format });
}

export async function savePhotos(photos: readonly TweetPhoto[]): Promise<void> {
  await Promise.all(photos.map((photo) => saveMedia(photo.media, photoFilename(photo))));
}

export interface ArchivePost {
  user: string;
  tweetId: string;
  text: string;
}

/** Zips the photos with a link to the post and its text, all dated to the post's time. */
export function buildArchive(
  post: ArchivePost,
  images: readonly (readonly [filename: string, bytes: Uint8Array])[],
): ReturnType<typeof zipSync> {
  const base = archiveBaseName(post.user, post.tweetId);
  const postUrl = `https://x.com/${post.user}/status/${post.tweetId}`;
  const mtime = tweetDate(post.tweetId);

  const files: Zippable = {
    [`${base}.url`]: [
      strToU8(["[InternetShortcut]", `URL=${postUrl}`, ""].join("\r\n")),
      { mtime },
    ],
    [`${base}.txt`]: [
      strToU8([postUrl, `@${post.user}`, mtime.toISOString(), "", post.text, ""].join("\n")),
      { mtime },
    ],
  };
  for (const [name, bytes] of images) files[name] = [bytes, { mtime }];

  // Photos are already compressed; storing them is as small and much faster.
  return zipSync(files, { level: 0 });
}

export async function saveArchive(tweet: Tweet, photos: readonly TweetPhoto[]): Promise<void> {
  const images = await Promise.all(
    photos.map(async (photo) => {
      const bytes = new Uint8Array(await (await fetchOriginal(photo.media)).arrayBuffer());
      return [photoFilename(photo), bytes] as const;
    }),
  );
  const zipped = buildArchive({ ...tweet, text: tweetText(tweet) }, images);
  saveBlob(
    new Blob([zipped], { type: "application/zip" }),
    `${archiveBaseName(tweet.user, tweet.tweetId)}.zip`,
  );
}
