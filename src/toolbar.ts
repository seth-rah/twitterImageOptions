import type { Tweet, TweetPhoto } from "./dom";
import { createShadowHost, h, iconButton } from "./ui-host";

export interface ToolbarActions {
  open(tweet: Tweet, photos: TweetPhoto[]): void;
  download(tweet: Tweet, photos: TweetPhoto[]): void;
  archive(tweet: Tweet, photos: TweetPhoto[]): void;
}

export interface Toolbar {
  host: HTMLElement;
  showFor(tweet: Tweet, photos: TweetPhoto[]): void;
  hide(): void;
}

const INSET_PX = 8;

const TOOLBAR_CSS = `
.toolbar {
  position: absolute;
  z-index: 2147483000;
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  opacity: 0;
  transform: scale(0.92);
  transform-origin: top right;
  pointer-events: none;
  transition: opacity 120ms ease, transform 120ms ease;
}
.toolbar:not([aria-hidden="true"]) { opacity: 1; transform: none; pointer-events: auto; }
`;

/** Floating buttons over a post's photos. Lives outside x.com's DOM so re-renders can't remove it. */
export function createToolbar(actions: ToolbarActions): Toolbar {
  const { host, root } = createShadowHost("toolbar", TOOLBAR_CSS);
  let target: { tweet: Tweet; photos: TweetPhoto[] } | null = null;
  const act = (action: keyof ToolbarActions) => () => {
    if (target) actions[action](target.tweet, target.photos);
  };

  const archiveButton = iconButton("archive", "Download all as ZIP", act("archive"));
  const bar = h(
    "div",
    {
      class: "tio toolbar glass",
      role: "toolbar",
      "aria-label": "Image options",
      "aria-hidden": "true",
      inert: true,
    },
    iconButton("expand", "Open original", act("open")),
    iconButton("download", "Download original", act("download")),
    archiveButton,
  );
  root.append(bar);

  return {
    host,
    showFor(tweet, photos) {
      if (!photos.length) return this.hide();
      target = { tweet, photos };
      const rects = photos.map((photo) => photo.link.getBoundingClientRect());
      const top = Math.min(...rects.map((rect) => rect.top));
      const right = Math.max(...rects.map((rect) => rect.right));
      archiveButton.hidden = photos.length < 2;
      bar.style.top = `${top + window.scrollY + INSET_PX}px`;
      bar.style.left = `${right + window.scrollX - INSET_PX}px`;
      bar.style.translate = "-100% 0";
      bar.removeAttribute("aria-hidden");
      bar.inert = false;
    },
    hide() {
      target = null;
      bar.setAttribute("aria-hidden", "true");
      bar.inert = true;
    },
  };
}
