import { type ArchivePost, type SavablePhoto, saveArchive, savePhotos } from "./download";
import { originalUrl } from "./media";
import { FIT_LABELS, FIT_MODES, type FitMode } from "./settings";
import { createShadowHost, h, iconButton, isEditable, toast } from "./ui-host";

export interface ViewerPhoto extends SavablePhoto {
  /** An already-loaded smaller copy shown until the original paints. */
  preview?: string;
  alt?: string;
}

export interface ViewerOptions {
  post: ArchivePost;
  photos: readonly ViewerPhoto[];
  startIndex: number;
  fit: FitMode;
  /** A status message shown when the viewer opens. */
  notice?: string | undefined;
  openTab(url: string): void;
  /** Opens the post itself, in this tab or a new background one. */
  openPost(newTab: boolean): void;
  /** Called once the viewer has closed, however it was closed. */
  onClose(): void;
}

const IDLE_AFTER_MS = 2000;

const VIEWER_CSS = `
.viewer {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(0, 0, 0, 0.88);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  animation: tio-fade-in 160ms ease;
  outline: none;
}
.viewer.light { background: rgba(245, 247, 248, 0.94); }
@keyframes tio-fade-in { from { opacity: 0; } }
.stage {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  /* safe: photos wider than the window overflow to the right, where they can be scrolled to. */
  align-items: safe center;
  gap: 8px;
  overflow: auto;
  overscroll-behavior: contain;
}
.stage.full { align-items: flex-start; cursor: grab; }
.stage.full.dragging { cursor: grabbing; }
.photo { flex: none; display: block; user-select: none; background: center / 100% 100% no-repeat; }
.full .photo { margin: 0 auto; }
.fit-height .photo { height: 100vh; width: auto; max-width: none; }
.fit-window .photo { max-width: 100%; max-height: 100vh; width: auto; height: auto; }
.fit-width .photo { width: 100%; height: auto; }
.full .photo { width: auto; height: auto; max-width: none; }
.chrome { transition: opacity 200ms ease; }
.viewer.idle .chrome { opacity: 0; pointer-events: none; }
.viewer.idle { cursor: none; }
.bar {
  position: fixed;
  left: 50%;
  bottom: 20px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  border-radius: 999px;
  white-space: nowrap;
}
.counter { padding: 0 10px; font-variant-numeric: tabular-nums; opacity: 0.85; }
.divider { width: 1px; height: 20px; margin: 0 4px; background: var(--tio-glass-border); }
.viewer .toast { bottom: 80px; }
`;

/** A scrolling overlay with every photo of a post at original size. Returns a function that closes it. */
export function openViewer(options: ViewerOptions): () => void {
  const { post, photos, openTab, openPost } = options;
  const multiple = photos.length > 1;
  const state = {
    index: Math.min(Math.max(options.startIndex, 0), photos.length - 1),
    fit: options.fit,
  };

  const { host, root } = createShadowHost("viewer", VIEWER_CSS);
  const images = photos.map((item, index) =>
    h("img", {
      class: "photo",
      src: originalUrl(item.media),
      alt: item.alt || `Photo ${index + 1} of ${photos.length}`,
      draggable: "false",
      // The page's already-loaded copy fills the frame until the original paints over it.
      style: item.preview ? `background-image: url("${item.preview}")` : false,
    }),
  );
  const stage = h("div", { class: "stage", tabindex: "-1" }, ...images);
  const counter = h("span", { class: "counter" });
  const fitButton = iconButton("fit", "Change fit (F)", () => cycleFit(), "");
  const backdropButton = iconButton("contrast", "Light background (B)", () => toggleBackdrop());
  backdropButton.setAttribute("aria-pressed", "false");

  const download = () => run(savePhotos([photos[state.index] as ViewerPhoto]), "Downloading…");
  const archive = () => run(saveArchive(post, photos), "Preparing ZIP…");
  const postButton = iconButton("post", "Open post (P)", (event) =>
    openPost(event.ctrlKey || event.metaKey),
  );
  // Middle-click opens a new tab. Firefox starts autoscroll on a middle press and then never
  // sends auxclick, so the press is claimed on mousedown and acted on at mouseup.
  let middlePressed = false;
  postButton.addEventListener("mousedown", (event) => {
    if (event.button !== 1) return;
    event.preventDefault();
    middlePressed = true;
  });
  postButton.addEventListener("mouseup", (event) => {
    if (event.button !== 1 || !middlePressed) return;
    middlePressed = false;
    openPost(true);
  });
  postButton.addEventListener("mouseleave", () => {
    middlePressed = false;
  });

  const bar = h(
    "div",
    { class: "bar glass chrome" },
    multiple && counter,
    multiple && h("span", { class: "divider" }),
    fitButton,
    backdropButton,
    iconButton("download", "Download (D)", download),
    multiple && iconButton("archive", "Download ZIP (Z)", archive),
    postButton,
    iconButton("external", "Open original in new tab", () =>
      openTab(originalUrl((photos[state.index] as ViewerPhoto).media)),
    ),
    h("span", { class: "divider" }),
    iconButton("close", "Close (Esc)", () => close()),
  );

  const viewer = h(
    "div",
    {
      class: "tio viewer",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": `Photos from @${post.user}`,
      tabindex: "-1",
    },
    stage,
    bar,
  );
  root.append(viewer);

  function run(task: Promise<void>, message: string): void {
    toast(viewer, message);
    task.catch((error: unknown) => {
      console.error(error);
      toast(viewer, "Download failed");
    });
  }

  function markCurrent(index: number): void {
    state.index = index;
    counter.textContent = `${index + 1} / ${photos.length}`;
    images.forEach((image, i) => {
      if (i === index) image.setAttribute("aria-current", "true");
      else image.removeAttribute("aria-current");
    });
  }

  function jumpTo(index: number): void {
    markCurrent(Math.min(Math.max(index, 0), photos.length - 1));
    images[state.index]?.scrollIntoView({ block: "start", inline: "nearest" });
  }

  /** The photo covering the middle of the screen is the one Download and Open act on. */
  stage.addEventListener(
    "scroll",
    () => {
      const middle = window.innerHeight / 2;
      const index = images.findIndex((image) => image.getBoundingClientRect().bottom > middle);
      if (index !== -1 && index !== state.index) markCurrent(index);
    },
    { passive: true },
  );

  function applyFit(): void {
    stage.className = `stage ${state.fit}`;
    const label = fitButton.querySelector("span");
    if (label) label.textContent = FIT_LABELS[state.fit];
    images[state.index]?.scrollIntoView({ block: "start", inline: "nearest" });
  }

  function cycleFit(): void {
    state.fit = FIT_MODES[(FIT_MODES.indexOf(state.fit) + 1) % FIT_MODES.length] ?? "fit-window";
    applyFit();
  }

  function toggleBackdrop(): void {
    const light = viewer.classList.toggle("light");
    backdropButton.setAttribute("aria-pressed", String(light));
  }

  let idleTimer = 0;
  function wake(): void {
    viewer.classList.remove("idle");
    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => viewer.classList.add("idle"), IDLE_AFTER_MS);
  }

  let drag: { x: number; y: number } | null = null;
  stage.addEventListener("pointerdown", (event) => {
    if (state.fit !== "full" || event.button !== 0) return;
    drag = { x: event.clientX, y: event.clientY };
    stage.classList.add("dragging");
    stage.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  stage.addEventListener("pointermove", (event) => {
    if (!drag) return;
    stage.scrollBy(drag.x - event.clientX, drag.y - event.clientY);
    drag = { x: event.clientX, y: event.clientY };
  });
  const endDrag = () => {
    drag = null;
    stage.classList.remove("dragging");
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  stage.addEventListener("click", (event) => {
    if (event.target === stage) close();
  });
  viewer.addEventListener("pointermove", wake);

  // Up/Down, Space and Page keys keep scrolling natively; these jump a whole photo.
  const keyActions: Record<string, () => void> = {
    Escape: () => close(),
    ArrowLeft: () => jumpTo(state.index - 1),
    k: () => jumpTo(state.index - 1),
    ArrowRight: () => jumpTo(state.index + 1),
    j: () => jumpTo(state.index + 1),
    f: cycleFit,
    b: toggleBackdrop,
    d: download,
    p: () => openPost(false),
    ...(multiple ? { z: archive } : {}),
  };
  function onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || isEditable(event.target)) return;
    const action = keyActions[event.key];
    if (!action) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    action();
  }

  const previousOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = "hidden";
  window.addEventListener("keydown", onKeyDown, true);

  let closed = false;
  function close(): void {
    // The app closes any open viewer before opening another or navigating, so this runs twice.
    if (closed) return;
    closed = true;
    window.removeEventListener("keydown", onKeyDown, true);
    clearTimeout(idleTimer);
    document.documentElement.style.overflow = previousOverflow;
    host.remove();
    options.onClose();
  }

  markCurrent(state.index);
  applyFit();
  wake();
  stage.focus();
  if (options.notice) toast(viewer, options.notice);
  return close;
}
