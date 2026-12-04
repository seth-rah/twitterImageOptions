export interface MediaRef {
  id: string;
  format: string;
}

const MEDIA_HOST = "pbs.twimg.com";
const TWITTER_EPOCH_MS = 1288834974657n;

/**
 * Accepts the current `/media/{id}?format=jpg&name=small` shape and the legacy
 * `/media/{id}.jpg` and `/media/{id}.jpg:large` shapes.
 */
export function parseMediaUrl(url: string): MediaRef | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname !== MEDIA_HOST) return null;

  const match = /^\/media\/([\w-]+)(?:\.(\w+))?(?::\w+)?$/.exec(parsed.pathname);
  if (!match?.[1]) return null;

  const format = match[2] ?? parsed.searchParams.get("format") ?? "jpg";
  // ponytail: webp is a delivery format chosen by X; originals are jpg or png.
  return { id: match[1], format: format === "webp" ? "jpg" : format };
}

export function originalUrl(media: MediaRef): string {
  return `https://${MEDIA_HOST}/media/${media.id}?format=${media.format}&name=orig`;
}

/** Post ids are snowflakes: the upper bits are milliseconds since the Twitter epoch. */
export function tweetDate(tweetId: string): Date {
  return new Date(Number((BigInt(tweetId) >> 22n) + TWITTER_EPOCH_MS));
}

export function archiveBaseName(user: string, tweetId: string): string {
  return `${user}-${tweetId}`;
}

export function imageFilename(photo: {
  user: string;
  tweetId: string;
  index: number;
  format: string;
}): string {
  return `${archiveBaseName(photo.user, photo.tweetId)}-img${photo.index}.${photo.format}`;
}
