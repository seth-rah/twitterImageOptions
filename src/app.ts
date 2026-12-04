import {
  findPost,
  findTweet,
  gridPhotoFrom,
  gridTileImages,
  isMediaTab,
  isPostPage,
  MEDIA_IMG,
  mediaTabLinkFrom,
  mediaTabViewPath,
  type Post,
  photoLinkFrom,
  photosToShow,
  type Tweet,
  type TweetPhoto,
  timelinePhotoImages,
  tweetText,
} from "./dom";
import { type ArchivePost, saveArchive, saveMedia, savePhotos } from "./download";
import { originalUrl, parseMediaUrl } from "./media";
import { loadPost, type PostData } from "./post-data";
import { type ClickAction, DEFAULT_SETTINGS, type Settings, type SettingsStore } from "./settings";
import { rewriteStatusUrl } from "./share-links";
import { createToolbar } from "./toolbar";
import { isEditable } from "./ui-host";
import { openViewer, type ViewerPhoto } from "./viewer";

export interface Platform {
  store: SettingsStore;
  openTabs(urls: string[]): void;
  /** GET a URL the page isn't allowed to read itself (cross-origin); resolves to the body text. */
  fetchCrossOrigin(url: string): Promise<string>;
  /** A post seen in Twitter's own API responses (see `installResponseCapture`), if any. */
  knownPost(tweetId: string): PostData | undefined;
}

export interface App {
  settings(): Settings;
  /** Saves the photo under the last right-click, for the browser's "Save original image" menu. */
  downloadContextTarget(): void;
  /** Removes every listener and element the app added to the page. */
  stop(): void;
}

function reportFailure(error: unknown): void {
  console.error("[twitter-image-options]", error);
}

function postOf(tweet: Tweet): ArchivePost {
  return { user: tweet.user, tweetId: tweet.tweetId, text: tweetText(tweet) };
}

/** A photo on the page, with its already-loaded copy and alt text for the viewer. */
function viewerPhoto(photo: TweetPhoto): ViewerPhoto {
  return { ...photo, preview: photo.img.currentSrc || photo.img.src, alt: photo.img.alt.trim() };
}

/**
 * Goes to an x.com path inside the page, as x.com's own links do: its router renders whatever URL
 * a popstate leaves, and the page the user was on stays in history for Back.
 */
function navigateInPage(path: string): void {
  history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
}

export async function start(platform: Platform): Promise<App> {
  let settings: Settings = { ...DEFAULT_SETTINGS };
  /** The element under the pointer, outside our own UI. */
  let hovered: Element | null = null;
  let contextTarget: Element | null = null;
  let closeViewer: (() => void) | null = null;
  /** The post whose photos the open viewer shows. */
  let viewerPost: ArchivePost | null = null;

  const toolbar = createToolbar({
    open: (tweet, photos) =>
      openPhotos(postOf(tweet), photos.map(viewerPhoto), 0, settings.clickAction),
    download: (_tweet, photos) => savePhotos(photos).catch(reportFailure),
    archive: (tweet, photos) => saveArchive(postOf(tweet), photos).catch(reportFailure),
  });

  function openPhotos(
    post: ArchivePost,
    photos: ViewerPhoto[],
    startIndex: number,
    action: ClickAction,
    notice?: string,
  ): void {
    if (action === "tabs") {
      platform.openTabs(photos.map((photo) => originalUrl(photo.media)));
      return;
    }
    toolbar.hide();
    closeViewer?.();
    viewerPost = post;
    closeViewer = openViewer({
      post,
      onClose: () => {
        viewerPost = null;
      },
      photos,
      startIndex,
      fit: settings.viewerFit,
      notice,
      openTab: (url) => platform.openTabs([url]),
      openPost: (newTab) => {
        const path = `/${post.user}/status/${post.tweetId}`;
        if (newTab) {
          platform.openTabs([`https://x.com${path}`]);
          return;
        }
        closeViewer?.();
        // A page load would put the author's profile under the post in history (x.com does that
        // on a fresh load), so Back would skip the page the user was on.
        navigateInPage(path);
      },
    });
  }

  /** A Media tab tile shows one photo; load the whole post and open all of it. */
  function openTile(tile: TweetPhoto, action: ClickAction): void {
    loadPost(tile.tweetId, platform).then(
      ({ user, tweetId, text, photos }) => {
        if (stopped) return;
        const all = photos.map((media, i) =>
          media.id === tile.media.id
            ? { ...viewerPhoto(tile), index: i + 1, media }
            : { user, tweetId, index: i + 1, media },
        );
        openPhotos({ user, tweetId, text }, all, tile.index - 1, action);
      },
      (error: unknown) => {
        reportFailure(error);
        if (stopped) return;
        const post = { user: tile.user, tweetId: tile.tweetId, text: "" };
        openPhotos(post, [viewerPhoto(tile)], 0, action, "Couldn't load the rest of this post");
      },
    );
  }

  /** The photos to show for a post; a clicked quoted photo brings its own post's photos. */
  function photosFor(tweet: Tweet, clicked?: TweetPhoto): TweetPhoto[] {
    const photos = photosToShow(tweet, settings.includeQuoted);
    if (!clicked || photos.includes(clicked)) return photos;
    return tweet.photos.filter((photo) => photo.tweetId === clicked.tweetId);
  }

  function onPointerOver(event: PointerEvent): void {
    if (event.composedPath().includes(toolbar.host)) return;
    hovered = event.target instanceof Element ? event.target : null;
    const tweet = settings.enabled && settings.showToolbar ? findTweet(hovered) : null;
    if (tweet) toolbar.showFor(tweet, photosFor(tweet));
    else toolbar.hide();
  }

  function onClick(event: MouseEvent): void {
    if (!settings.enabled || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;

    // Switching to a profile's Media tab opens the view picked in settings. On the tab itself its
    // own view links stay x.com's, so the default view is still a click away.
    const mediaTab =
      settings.mediaTabView !== "videos" && !event.altKey && !isMediaTab(location.pathname)
        ? mediaTabLinkFrom(event.target)
        : null;
    if (mediaTab) {
      event.preventDefault();
      event.stopImmediatePropagation();
      navigateInPage(mediaTabViewPath(mediaTab, settings.mediaTabView));
      return;
    }

    if (!settings.clickOpensViewer) return;
    const otherAction: ClickAction = settings.clickAction === "viewer" ? "tabs" : "viewer";
    const action = event.altKey ? otherAction : settings.clickAction;

    const tile =
      settings.mediaTabEnabled && isMediaTab(location.pathname)
        ? gridPhotoFrom(event.target)
        : null;
    if (tile) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openTile(tile, action);
      return;
    }

    const link = photoLinkFrom(event.target);
    const tweet = findTweet(link);
    const clicked = tweet?.photos.find((photo) => photo.link === link);
    if (!tweet || !clicked) return;

    // Capture phase on window runs before x.com's own handlers, so its photo modal never opens.
    event.preventDefault();
    event.stopImmediatePropagation();
    const photos = photosFor(tweet, clicked);
    openPhotos(postOf(tweet), photos.map(viewerPhoto), photos.indexOf(clicked), action);
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (!settings.enabled || event.key !== "v") return;
    if (event.ctrlKey || event.metaKey || event.altKey || isEditable(document.activeElement))
      return;
    const tweet = findTweet(document.activeElement) ?? findTweet(hovered);
    if (!tweet) return;
    event.preventDefault();
    openPhotos(postOf(tweet), photosFor(tweet).map(viewerPhoto), 0, settings.clickAction);
  }

  /** Ctrl+C with nothing selected copies the link of the viewed, focused or hovered post (or tile). */
  function onCopy(event: ClipboardEvent): void {
    if (!settings.shareEnabled || !event.clipboardData) return;
    if (isEditable(document.activeElement) || document.getSelection()?.toString()) return;

    // x.com keeps pointer events over a post's text from reaching the page, so the browser is
    // asked what's under the pointer now; the last hover event seen covers our own UI.
    const underPointer = [...document.querySelectorAll(":hover")].at(-1) ?? null;
    const postAt = (element: Element | null): Post | null =>
      findPost(element) ?? (isMediaTab(location.pathname) ? gridPhotoFrom(element) : null);
    const post =
      viewerPost ?? postAt(document.activeElement) ?? postAt(underPointer) ?? postAt(hovered);
    const url = post
      ? `https://x.com/${post.user}/status/${post.tweetId}`
      : isPostPage(location.pathname)
        ? location.href
        : null;
    if (!url) return;
    event.clipboardData.setData("text/plain", rewriteStatusUrl(url, settings));
    event.preventDefault();
  }

  function onContextMenu(event: MouseEvent): void {
    contextTarget = event.target instanceof Element ? event.target : null;
  }

  function downloadContextTarget(): void {
    const link = photoLinkFrom(contextTarget);
    const photo = findTweet(link)?.photos.find((candidate) => candidate.link === link);
    if (photo) {
      savePhotos([photo]).catch(reportFailure);
      return;
    }
    const media = contextTarget?.matches(MEDIA_IMG)
      ? parseMediaUrl((contextTarget as HTMLImageElement).src)
      : null;
    if (media) saveMedia(media, `${media.id}.${media.format}`).catch(reportFailure);
  }

  const originalsSwap = createOriginalsSwap();

  let stopped = false;
  function apply(next: Settings): void {
    if (stopped) return;
    settings = next;
    if (!settings.enabled || !settings.showToolbar) toolbar.hide();
    const timeline = settings.enabled && settings.swapTimelineImages;
    const tiles = settings.enabled && settings.mediaTabEnabled && settings.mediaTabOriginals;
    originalsSwap.toggle(
      timeline || tiles
        ? () => [
            ...(timeline ? timelinePhotoImages(document) : []),
            ...(tiles && isMediaTab(location.pathname) ? gridTileImages(document) : []),
          ]
        : null,
    );
  }

  document.addEventListener("pointerover", onPointerOver, { passive: true });
  window.addEventListener("click", onClick, true);
  window.addEventListener("keydown", onKeyDown);
  document.addEventListener("copy", onCopy, true);
  document.addEventListener("contextmenu", onContextMenu, true);

  platform.store.onChange(apply);
  apply(await platform.store.load());

  function stop(): void {
    stopped = true;
    document.removeEventListener("pointerover", onPointerOver);
    window.removeEventListener("click", onClick, true);
    window.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("copy", onCopy, true);
    document.removeEventListener("contextmenu", onContextMenu, true);
    originalsSwap.toggle(null);
    toolbar.host.remove();
    closeViewer?.();
  }

  return { settings: () => settings, downloadContextTarget, stop };
}

/**
 * Replaces the photos `toggle` is given (timeline posts, Media tab tiles) with their originals.
 * Re-checks on every DOM or src change, so it also undoes x.com swapping a smaller size back in.
 */
function createOriginalsSwap(): { toggle(images: (() => HTMLImageElement[]) | null): void } {
  let scheduled = false;
  let images: () => HTMLImageElement[] = () => [];
  const swapAll = () => {
    scheduled = false;
    for (const img of images()) {
      const media = parseMediaUrl(img.src);
      if (!media) continue;
      const url = originalUrl(media);
      if (img.src === url) continue;
      img.removeAttribute("srcset");
      img.removeAttribute("sizes");
      img.src = url;
    }
  };
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(swapAll);
  });

  return {
    toggle(next) {
      observer.disconnect();
      if (!next) return;
      images = next;
      observer.observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["src"],
      });
      swapAll();
    },
  };
}
