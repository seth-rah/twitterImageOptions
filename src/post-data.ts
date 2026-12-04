/**
 * Whole posts (every photo and its text) for places like the Media tab, where the page shows only
 * one photo per post. Twitter's own API responses already carry them (read through
 * `installResponseCapture`), so a post the page has loaded is known without a request. A post it
 * hasn't loaded falls back to the public embed API, which only serves public, non-sensitive posts.
 */
import type { Platform } from "./app";
import { type MediaRef, parseMediaUrl } from "./media";

export interface PostData {
  user: string;
  tweetId: string;
  text: string;
  photos: MediaRef[];
}

/** Reads a nested value from parsed JSON without trusting its shape. */
function pick(value: unknown, ...path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (typeof current !== "object" || current === null) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** Original photos only: video and GIF thumbnails live outside /media/, so they don't parse. */
function photosIn(media: unknown): MediaRef[] {
  if (!Array.isArray(media)) return [];
  return media
    .map((item) => parseMediaUrl(String(pick(item, "media_url_https"))))
    .filter((photo): photo is MediaRef => photo !== null);
}

/** Post text without the trailing t.co link Twitter appends for attached media. */
function postText(text: unknown): string {
  return typeof text === "string" ? text.replace(/\s*https:\/\/t\.co\/\w+$/, "").trim() : "";
}

function postData(tweetId: unknown, user: unknown, text: unknown, media: unknown): PostData | null {
  const photos = photosIn(media);
  if (typeof tweetId !== "string" || typeof user !== "string" || !photos.length) return null;
  return { user, tweetId, text: postText(text), photos };
}

/**
 * A post as Twitter's API describes it. The newer site uses `media_entities2` and `details`;
 * the older one `legacy.extended_entities` and `legacy.full_text`.
 */
function postFromApi(result: object): PostData | null {
  const author = pick(result, "core", "user_results", "result");
  return postData(
    pick(result, "rest_id"),
    pick(author, "core", "screen_name") ?? pick(author, "legacy", "screen_name"),
    pick(result, "note_tweet", "note_tweet_results", "result", "text") ??
      pick(result, "details", "full_text") ??
      pick(result, "legacy", "full_text"),
    pick(result, "media_entities2") ?? pick(result, "legacy", "extended_entities", "media"),
  );
}

/** Every post with photos anywhere in an API response, wherever the response nests it. */
function postsIn(json: unknown): PostData[] {
  const posts: PostData[] = [];
  const pending = [json];
  while (pending.length) {
    const value = pending.pop();
    if (typeof value !== "object" || value === null) continue;
    if (!Array.isArray(value)) {
      const post = postFromApi(value);
      if (post) posts.push(post);
    }
    pending.push(...Object.values(value));
  }
  return posts;
}

/**
 * The JSON in a response body. A page's first queries can come streamed (multipart/mixed): parts
 * separated by `--boundary` lines, each with its own headers and one JSON document.
 */
function jsonDocuments(body: string): unknown[] {
  try {
    return [JSON.parse(body)];
  } catch {
    return body.split(/^--.*$/m).flatMap((part) => {
      const start = part.indexOf("{");
      const end = part.lastIndexOf("}");
      if (start === -1 || end < start) return [];
      try {
        return [JSON.parse(part.slice(start, end + 1))];
      } catch {
        return [];
      }
    });
  }
}

/**
 * Posts seen in Twitter's API responses, by id.
 * ponytail: never evicts; a long session holds a few thousand small entries. Add an LRU cap if
 * memory ever shows up.
 */
export function createPostStore() {
  const posts = new Map<string, PostData>();
  return {
    /** Remembers the posts in one response body; returns how many it found. */
    addResponse(body: string): number {
      const found = jsonDocuments(body).flatMap(postsIn);
      for (const post of found) posts.set(post.tweetId, post);
      return found.length;
    },
    get: (tweetId: string): PostData | undefined => posts.get(tweetId),
  };
}

function embedToken(tweetId: string): string {
  return ((Number(tweetId) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

/** A post's photos and text: from what the page already loaded, else the public embed API. */
export async function loadPost(
  tweetId: string,
  platform: Pick<Platform, "knownPost" | "fetchCrossOrigin">,
): Promise<PostData> {
  const known = platform.knownPost(tweetId);
  if (known) return known;

  const body = await platform.fetchCrossOrigin(
    `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&lang=en&token=${embedToken(tweetId)}`,
  );
  const data: unknown = JSON.parse(body);
  const post = postData(
    pick(data, "id_str") ?? tweetId,
    pick(data, "user", "screen_name"),
    pick(data, "text"),
    pick(data, "mediaDetails"),
  );
  if (!post)
    throw new Error(`The embed API has no photos for post ${tweetId} (sensitive or not public)`);
  return post;
}
