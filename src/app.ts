import {
  findPost,
  findTweet,
  isPostPage,
  MEDIA_IMG,
  type Post,
  photoLinkFrom,
  photosToShow,
  type Tweet,
  type TweetPhoto,
} from "./dom";
import { saveArchive, saveMedia, savePhotos } from "./download";
import { originalUrl, parseMediaUrl } from "./media";
import { type ClickAction, DEFAULT_SETTINGS, type Settings, type SettingsStore } from "./settings";
import { rewriteStatusUrl } from "./share-links";
import { createToolbar } from "./toolbar";
import { isEditable } from "./ui-host";
import { openViewer } from "./viewer";

export interface Platform {
  store: SettingsStore;
  openTabs(urls: string[]): void;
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

export async function start(platform: Platform): Promise<App> {
  let settings: Settings = { ...DEFAULT_SETTINGS };
  let hoveredArticle: Element | null = null;
  let contextTarget: Element | null = null;
  let closeViewer: (() => void) | null = null;

  const toolbar = createToolbar({
    open: (tweet, photos) => openPhotos(tweet, photos, 0, settings.clickAction),
    download: (_tweet, photos) => savePhotos(photos).catch(reportFailure),
    archive: (tweet, photos) => saveArchive(tweet, photos).catch(reportFailure),
  });

  function openPhotos(
    tweet: Tweet,
    photos: TweetPhoto[],
    startIndex: number,
    action: ClickAction,
  ): void {
    if (action === "tabs") {
      platform.openTabs(photos.map((photo) => originalUrl(photo.media)));
      return;
    }
    toolbar.hide();
    closeViewer = openViewer({
      tweet,
      photos,
      startIndex,
      fit: settings.viewerFit,
      openTab: (url) => platform.openTabs([url]),
    });
  }

  /** The photos to show for a post; a clicked quoted photo brings its own post's photos. */
  function photosFor(tweet: Tweet, clicked?: TweetPhoto): TweetPhoto[] {
    const photos = photosToShow(tweet, settings.includeQuoted);
    if (!clicked || photos.includes(clicked)) return photos;
    return tweet.photos.filter((photo) => photo.tweetId === clicked.tweetId);
  }

  function onPointerOver(event: PointerEvent): void {
    if (event.composedPath().includes(toolbar.host)) return;
    hoveredArticle = event.target instanceof Element ? event.target.closest("article") : null;
    const tweet = settings.enabled && settings.showToolbar ? findTweet(hoveredArticle) : null;
    if (tweet) toolbar.showFor(tweet, photosFor(tweet));
    else toolbar.hide();
  }

  function onClick(event: MouseEvent): void {
    if (!settings.enabled || !settings.clickOpensViewer || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = photoLinkFrom(event.target);
    const tweet = findTweet(link);
    const clicked = tweet?.photos.find((photo) => photo.link === link);
    if (!tweet || !clicked) return;

    // Capture phase on window runs before x.com's own handlers, so its photo modal never opens.
    event.preventDefault();
    event.stopImmediatePropagation();
    const photos = photosFor(tweet, clicked);
    const otherAction: ClickAction = settings.clickAction === "viewer" ? "tabs" : "viewer";
    openPhotos(
      tweet,
      photos,
      photos.indexOf(clicked),
      event.altKey ? otherAction : settings.clickAction,
    );
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (!settings.enabled || event.key !== "v") return;
    if (event.ctrlKey || event.metaKey || event.altKey || isEditable(document.activeElement))
      return;
    const tweet = findTweet(document.activeElement) ?? findTweet(hoveredArticle);
    if (!tweet) return;
    event.preventDefault();
    openPhotos(tweet, photosFor(tweet), 0, settings.clickAction);
  }

  /** Ctrl+C with nothing selected copies the link of the focused or hovered post. */
  function onCopy(event: ClipboardEvent): void {
    if (!settings.shareEnabled || !event.clipboardData) return;
    if (isEditable(document.activeElement) || document.getSelection()?.toString()) return;

    const post: Post | null = findPost(document.activeElement) ?? findPost(hoveredArticle);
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

  const timelineSwap = createTimelineSwap();

  let stopped = false;
  function apply(next: Settings): void {
    if (stopped) return;
    settings = next;
    if (!settings.enabled || !settings.showToolbar) toolbar.hide();
    timelineSwap.toggle(settings.enabled && settings.swapTimelineImages);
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
    timelineSwap.toggle(false);
    toolbar.host.remove();
    closeViewer?.();
  }

  return { settings: () => settings, downloadContextTarget, stop };
}

/**
 * Replaces timeline photos with their originals. Re-checks on every DOM or src change, so it
 * also undoes x.com swapping a smaller size back in.
 */
function createTimelineSwap(): { toggle(on: boolean): void } {
  let scheduled = false;
  const swapAll = () => {
    scheduled = false;
    for (const img of document.querySelectorAll<HTMLImageElement>(`article ${MEDIA_IMG}`)) {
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
    toggle(on) {
      observer.disconnect();
      if (!on) return;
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
