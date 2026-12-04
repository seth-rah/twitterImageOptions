/** Shared building blocks for everything this project draws on top of x.com. */

export const BASE_CSS = `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
.tio {
  --tio-radius: 12px;
  --tio-space: 8px;
  --tio-accent: #1d9bf0;
  --tio-glass: rgba(18, 20, 24, 0.72);
  --tio-glass-hover: rgba(255, 255, 255, 0.14);
  --tio-glass-border: rgba(255, 255, 255, 0.14);
  --tio-glass-text: #f5f7f8;
  --tio-surface: #ffffff;
  --tio-surface-2: #f3f5f7;
  --tio-text: #0f1419;
  --tio-muted: #5b6b78;
  --tio-border: rgba(15, 20, 25, 0.1);
  font: 500 13px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: var(--tio-text);
  color-scheme: light dark;
}
@media (prefers-color-scheme: dark) {
  .tio {
    --tio-surface: #16181c;
    --tio-surface-2: #202327;
    --tio-text: #e7e9ea;
    --tio-muted: #8b98a5;
    --tio-border: rgba(255, 255, 255, 0.12);
  }
}
.glass {
  background: var(--tio-glass);
  color: var(--tio-glass-text);
  border: 1px solid var(--tio-glass-border);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
  -webkit-backdrop-filter: blur(12px) saturate(1.4);
  backdrop-filter: blur(12px) saturate(1.4);
}
.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 34px;
  height: 34px;
  padding: 0 8px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  transition: background 120ms ease, transform 120ms ease;
}
.icon-btn[hidden] { display: none; }
.icon-btn:hover { background: var(--tio-glass-hover); }
.icon-btn:active { transform: scale(0.94); }
.icon-btn:focus-visible { outline: 2px solid var(--tio-accent); outline-offset: 2px; }
.icon-btn svg { width: 18px; height: 18px; flex: none; }
.toast {
  position: fixed;
  left: 50%;
  bottom: 96px;
  transform: translateX(-50%);
  padding: 8px 14px;
  border-radius: 999px;
  pointer-events: none;
  animation: tio-toast 1.8s ease forwards;
}
@keyframes tio-toast {
  0% { opacity: 0; transform: translate(-50%, 6px); }
  12%, 80% { opacity: 1; transform: translate(-50%, 0); }
  100% { opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition: none !important; animation-duration: 1ms !important; }
}
`;

const ICON_PATHS = {
  expand: "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7",
  download: "M12 3v12M7 10l5 5 5-5M5 21h14",
  archive: "M3 8h18v12H3zM5 4h14l2 4H3zM10 12h4",
  close: "M6 6l12 12M18 6L6 18",
  "chevron-left": "M15 5l-7 7 7 7",
  "chevron-right": "M9 5l7 7-7 7",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  contrast: "M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18",
  post: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z",
} as const;

export type IconName = keyof typeof ICON_PATHS;

const SVG_NS = "http://www.w3.org/2000/svg";

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", ICON_PATHS[name]);
  svg.append(path);
  return svg;
}

type Child = Node | string | null | undefined | false;
type Attributes = Record<string, string | number | boolean | EventListener | undefined>;

/** Creates an element: string/number/boolean attributes are set, `on*` functions are listeners. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === "function") element.addEventListener(name.slice(2), value);
    else if (value === true) element.setAttribute(name, "");
    else if (value !== false && value !== undefined) element.setAttribute(name, String(value));
  }
  element.append(...children.filter((child): child is Node | string => Boolean(child)));
  return element;
}

export function iconButton(
  name: IconName,
  label: string,
  onClick: (event: MouseEvent) => void,
  text?: string,
): HTMLButtonElement {
  return h(
    "button",
    {
      type: "button",
      class: "icon-btn",
      title: label,
      "aria-label": label,
      onclick: (event: Event) => {
        event.stopPropagation();
        onClick(event as MouseEvent);
      },
    },
    icon(name),
    text !== undefined && h("span", {}, text),
  );
}

export interface ShadowHost {
  host: HTMLElement;
  root: ShadowRoot;
}

/** A custom element with its own shadow root, so x.com's styles can't leak in or out. */
export function createShadowHost(name: string, css: string): ShadowHost {
  const host = document.createElement(`tio-${name}`);
  const root = host.attachShadow({ mode: "open" });
  root.append(h("style", {}, BASE_CSS + css));
  document.documentElement.append(host);
  return { host, root };
}

export function toast(container: HTMLElement | ShadowRoot, text: string): void {
  const message = h("div", { class: "toast glass", role: "status" }, text);
  container.append(message);
  message.addEventListener("animationend", () => message.remove());
}

export function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}
