/**
 * Everything this project knows about x.com's markup lives here.
 *
 * x.com ships two frontends: the older react-native-web one (data-testid attributes) and a
 * newer Tailwind one with no test ids, no <time> elements and utility-only class names. Both
 * keep these anchors, so they are the only ones used:
 *   - one <article> per post
 *   - a permalink <a href="/{user}/status/{id}">
 *   - one <a href="/{user}/status/{id}/photo/{n}"> per photo. In the new frontend it is an
 *     overlay sibling of the image; in the old one it wraps the image.
 *   - <img src="https://pbs.twimg.com/media/..."> for the photo itself
 * Videos have no /photo/ link, and quoted posts' photos carry the quoted post's id.
 * A profile's Media tab is a grid of the same /photo/{n} links (one tile per post, showing its
 * first photo) outside any <article>; the post's other photos aren't in the page. The newer
 * frontend sends the first screen's data in self-removing inline <script>s.
 * Class names, test ids and aria-labels are deliberately never used: they change often and
 * aria-labels are translated.
 */
import { type MediaRef, parseMediaUrl } from "./media";
import type { MediaTabView } from "./settings";

const STATUS_PATH = /^\/([^/]+)\/status\/(\d+)$/;
const PHOTO_PATH = /^\/([^/]+)\/status\/(\d+)\/photo\/(\d+)$/;
const MEDIA_TAB_PATH = /^\/[^/]+\/media$/;
export const MEDIA_IMG = 'img[src^="https://pbs.twimg.com/media/"]';
const IMAGE_SEARCH_DEPTH = 4;

export interface Post {
  user: string;
  tweetId: string;
}

export interface TweetPhoto {
  user: string;
  tweetId: string;
  index: number;
  link: HTMLAnchorElement;
  img: HTMLImageElement;
  media: MediaRef;
}

export interface Tweet extends Post {
  article: HTMLElement;
  photos: TweetPhoto[];
}

function linkPath(link: Element): string {
  try {
    return new URL(link.getAttribute("href") ?? "", "https://x.com").pathname;
  } catch {
    return "";
  }
}

export function parsePostPath(path: string): Post | null {
  const match = STATUS_PATH.exec(path);
  return match?.[1] && match[2] ? { user: match[1], tweetId: match[2] } : null;
}

export function mediaImageFor(link: Element): HTMLImageElement | null {
  let node: Element | null = link;
  for (let depth = 0; node && depth <= IMAGE_SEARCH_DEPTH; depth++, node = node.parentElement) {
    const img = node.querySelector<HTMLImageElement>(MEDIA_IMG);
    if (img) return img;
  }
  return null;
}

function readPhoto(link: HTMLAnchorElement): TweetPhoto | null {
  const match = PHOTO_PATH.exec(linkPath(link));
  const img = mediaImageFor(link);
  const media = img && parseMediaUrl(img.src);
  if (!match?.[1] || !match[2] || !match[3] || !img || !media) return null;
  return { user: match[1], tweetId: match[2], index: Number(match[3]), link, img, media };
}

/** The post containing `element`, with or without photos. */
export function findPost(element: Element | null): Post | null {
  const article = element?.closest("article");
  if (!article) return null;
  for (const link of article.querySelectorAll("a[href]")) {
    const post = parsePostPath(linkPath(link));
    if (post) return post;
  }
  return null;
}

/** The post containing `element`, or null when it is not inside a post with photos. */
export function findTweet(element: Element | null): Tweet | null {
  const article = element?.closest("article");
  const permalink = findPost(article ?? null);
  if (!article || !permalink) return null;

  const links = [...article.querySelectorAll<HTMLAnchorElement>("a[href]")];
  const seen = new Set<string>();
  const photos: TweetPhoto[] = [];
  for (const link of links) {
    const photo = readPhoto(link);
    const key = photo && `${photo.tweetId}/${photo.index}`;
    if (!photo || !key || seen.has(key)) continue;
    seen.add(key);
    photos.push(photo);
  }
  return photos.length ? { article, ...permalink, photos } : null;
}

export function photosToShow(tweet: Tweet, includeQuoted: boolean): TweetPhoto[] {
  return includeQuoted ? tweet.photos : tweet.photos.filter((p) => p.tweetId === tweet.tweetId);
}

export function tweetText(tweet: Tweet): string {
  return tweet.article.querySelector("[lang]")?.textContent?.trim() ?? "";
}

export function photoLinkFrom(target: EventTarget | null): HTMLAnchorElement | null {
  if (!(target instanceof Element)) return null;
  const link = target.closest<HTMLAnchorElement>('a[href*="/photo/"]');
  return link && PHOTO_PATH.test(linkPath(link)) ? link : null;
}

export function isPostPage(path: string): boolean {
  return STATUS_PATH.test(path);
}

export function isMediaTab(path: string): boolean {
  return MEDIA_TAB_PATH.test(path);
}

/** The query x.com uses for each view of a profile's Media tab. */
const MEDIA_TAB_QUERIES: Record<MediaTabView, string> = {
  videos: "",
  photos: "?filter=photo",
  live: "?filter=live",
};

/** The path of a Media tab link under `target` that opens the tab's own default view. */
export function mediaTabLinkFrom(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const href = target.closest("a[href]")?.getAttribute("href");
  if (!href) return null;
  const url = new URL(href, "https://x.com");
  return url.origin === "https://x.com" && !url.search && isMediaTab(url.pathname)
    ? url.pathname
    : null;
}

export function mediaTabViewPath(mediaTabPath: string, view: MediaTabView): string {
  return mediaTabPath + MEDIA_TAB_QUERIES[view];
}

/** A Media tab tile under `target`: a photo link that isn't part of a rendered post. */
export function gridPhotoFrom(target: EventTarget | null): TweetPhoto | null {
  const link = photoLinkFrom(target);
  return link && !link.closest("article") ? readPhoto(link) : null;
}

/**
 * Inline scripts at or under `node`: where the newer frontend puts the first screen's data.
 * Checks nodeType, not instanceof: Firefox userscripts see page nodes from another JS world.
 */
export function inlineScriptsIn(node: Node): Element[] {
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const element = node as Element;
  const own = element.nodeName === "SCRIPT" && !element.hasAttribute("src") ? [element] : [];
  return [...own, ...element.querySelectorAll("script:not([src])")];
}

/** Photos shown in posts (timelines and post pages). */
export function timelinePhotoImages(root: ParentNode): HTMLImageElement[] {
  return [...root.querySelectorAll<HTMLImageElement>(`article ${MEDIA_IMG}`)];
}

/** Photos shown in Media tab tiles: inside a photo link that isn't part of a rendered post. */
export function gridTileImages(root: ParentNode): HTMLImageElement[] {
  return [...root.querySelectorAll<HTMLImageElement>(MEDIA_IMG)].filter((img) => {
    const link = img.closest('a[href*="/photo/"]');
    return link !== null && PHOTO_PATH.test(linkPath(link)) && !link.closest("article");
  });
}
