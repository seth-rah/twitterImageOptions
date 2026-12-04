import type { Tweet, TweetPhoto } from "./dom";
import { saveArchive, savePhotos } from "./download";
import { originalUrl } from "./media";
import { FIT_LABELS, FIT_MODES, type FitMode } from "./settings";
import { createShadowHost, h, iconButton, isEditable, toast } from "./ui-host";

export interface ViewerOptions {
  tweet: Tweet;
  photos: readonly TweetPhoto[];
  startIndex: number;
  fit: FitMode;
  openTab(url: string): void;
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
.stage { position: absolute; inset: 0; display: flex; overflow: auto; overscroll-behavior: contain; }
.stage.full { cursor: grab; }
.stage.full.dragging { cursor: grabbing; }
.photo { margin: auto; flex: none; display: block; user-select: none; background: center / 100% 100% no-repeat; }
.fit-height .photo { height: 100vh; width: auto; }
.fit-window .photo { max-width: 100vw; max-height: 100vh; width: auto; height: auto; }
.fit-width .photo { width: 100vw; height: auto; }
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
.edge {
  position: fixed;
  top: 50%;
  transform: translateY(-50%);
  width: 48px;
  height: 48px;
}
.edge.prev { left: 16px; }
.edge.next { right: 16px; }
.edge svg { width: 26px; height: 26px; }
.filmstrip {
  position: fixed;
  left: 50%;
  bottom: 76px;
  transform: translateX(-50%);
  display: flex;
  gap: 6px;
  padding: 6px;
  border-radius: var(--tio-radius);
}
.thumb {
  width: 52px;
  height: 52px;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 8px;
  overflow: hidden;
  background: none;
  cursor: pointer;
  opacity: 0.6;
  transition: opacity 120ms ease, border-color 120ms ease;
}
.thumb:hover { opacity: 1; }
.thumb[aria-current="true"] { border-color: var(--tio-accent); opacity: 1; }
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.spinner {
  position: fixed;
  top: 50%;
  left: 50%;
  width: 36px;
  height: 36px;
  margin: -18px 0 0 -18px;
  border: 3px solid rgba(255, 255, 255, 0.25);
  border-top-color: #fff;
  border-radius: 50%;
  animation: tio-spin 800ms linear infinite;
  pointer-events: none;
}
.spinner[hidden] { display: none; }
.viewer .toast { bottom: 150px; }
@keyframes tio-spin { to { transform: rotate(360deg); } }
`;

/** A lightbox showing one original at a time. Returns a function that closes it. */
export function openViewer(options: ViewerOptions): () => void {
  const { tweet, photos, openTab } = options;
  const multiple = photos.length > 1;
  const state = {
    index: Math.min(Math.max(options.startIndex, 0), photos.length - 1),
    fit: options.fit,
  };

  const { host, root } = createShadowHost("viewer", VIEWER_CSS);
  const photo = h("img", { class: "photo", alt: "", draggable: "false" });
  const stage = h("div", { class: "stage" }, photo);
  const spinner = h("div", { class: "spinner", hidden: true });
  const counter = h("span", { class: "counter" });
  const fitButton = iconButton("fit", "Change fit (F)", () => cycleFit(), "");
  const thumbs = photos.map((item, index) =>
    h(
      "button",
      {
        type: "button",
        class: "thumb",
        "aria-label": `Photo ${index + 1}`,
        onclick: () => show(index),
      },
      h("img", { src: item.img.src, alt: "" }),
    ),
  );

  const backdropButton = iconButton("contrast", "Light background (B)", () => toggleBackdrop());
  backdropButton.setAttribute("aria-pressed", "false");
  function toggleBackdrop(): void {
    const light = viewer.classList.toggle("light");
    backdropButton.setAttribute("aria-pressed", String(light));
  }

  const download = () => run(savePhotos([current()]), "Downloading…");
  const archive = () => run(saveArchive(tweet, photos), "Preparing ZIP…");

  const bar = h(
    "div",
    { class: "bar glass chrome" },
    multiple && iconButton("chevron-left", "Previous (←)", () => show(state.index - 1)),
    multiple && counter,
    multiple && iconButton("chevron-right", "Next (→)", () => show(state.index + 1)),
    multiple && h("span", { class: "divider" }),
    fitButton,
    backdropButton,
    iconButton("download", "Download (D)", download),
    multiple && iconButton("archive", "Download ZIP (Z)", archive),
    iconButton("external", "Open original in new tab", () => openTab(originalUrl(current().media))),
    h("span", { class: "divider" }),
    iconButton("close", "Close (Esc)", () => close()),
  );

  const viewer = h(
    "div",
    {
      class: "tio viewer",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": `Photos from @${tweet.user}`,
      tabindex: "-1",
    },
    stage,
    spinner,
    multiple && edgeButton("prev"),
    multiple && edgeButton("next"),
    multiple && h("div", { class: "filmstrip glass chrome" }, ...thumbs),
    bar,
  );
  root.append(viewer);

  function edgeButton(direction: "prev" | "next"): HTMLButtonElement {
    const step = direction === "prev" ? -1 : 1;
    const button =
      direction === "prev"
        ? iconButton("chevron-left", "Previous", () => show(state.index + step))
        : iconButton("chevron-right", "Next", () => show(state.index + step));
    button.classList.add("glass", "edge", direction, "chrome");
    return button;
  }

  function current(): TweetPhoto {
    return photos[state.index] as TweetPhoto;
  }

  function run(task: Promise<void>, message: string): void {
    toast(viewer, message);
    task.catch((error: unknown) => {
      console.error(error);
      toast(viewer, "Download failed");
    });
  }

  photo.addEventListener("load", () => {
    spinner.hidden = true;
  });
  photo.addEventListener("error", () => {
    spinner.hidden = true;
  });

  function show(index: number): void {
    state.index = (index + photos.length) % photos.length;
    const item = current();
    // The timeline's already-loaded copy fills the frame until the original paints over it.
    photo.style.backgroundImage = `url("${item.img.currentSrc || item.img.src}")`;
    photo.alt = item.img.alt.trim() || `Photo ${state.index + 1} of ${photos.length}`;
    spinner.hidden = false;
    photo.src = originalUrl(item.media);

    counter.textContent = `${state.index + 1} / ${photos.length}`;
    thumbs.forEach((thumb, i) => {
      thumb.setAttribute("aria-current", String(i === state.index));
    });
    stage.scrollTo(0, 0);
  }

  function applyFit(): void {
    stage.className = `stage ${state.fit}`;
    const label = fitButton.querySelector("span");
    if (label) label.textContent = FIT_LABELS[state.fit];
  }

  function cycleFit(): void {
    state.fit = FIT_MODES[(FIT_MODES.indexOf(state.fit) + 1) % FIT_MODES.length] ?? "fit-height";
    applyFit();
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

  const keyActions: Record<string, () => void> = {
    Escape: () => close(),
    ArrowLeft: () => show(state.index - 1),
    k: () => show(state.index - 1),
    ArrowRight: () => show(state.index + 1),
    j: () => show(state.index + 1),
    f: cycleFit,
    b: toggleBackdrop,
    d: download,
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

  function close(): void {
    window.removeEventListener("keydown", onKeyDown, true);
    clearTimeout(idleTimer);
    document.documentElement.style.overflow = previousOverflow;
    host.remove();
  }

  applyFit();
  show(state.index);
  wake();
  viewer.focus();
  return close;
}
