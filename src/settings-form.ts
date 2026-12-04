import {
  CLICK_ACTIONS,
  type ClickAction,
  FIT_LABELS,
  FIT_MODES,
  MEDIA_TAB_VIEWS,
  type MediaTabView,
  type Settings,
  type SettingsStore,
  SHARE_DOMAIN_PRESETS,
} from "./settings";
import { rewriteStatusUrl } from "./share-links";
import { BASE_CSS, h, toast } from "./ui-host";

const CLICK_ACTION_LABELS: Record<ClickAction, string> = { viewer: "Viewer", tabs: "New tabs" };
const MEDIA_TAB_VIEW_LABELS: Record<MediaTabView, string> = {
  videos: "Videos",
  photos: "Photos",
  live: "Livestreams",
};

export type SettingsSection = "Images" | "Share links";

interface FieldBase {
  key: keyof Settings;
  label: string;
  hint?: string;
  section: SettingsSection;
  /** The switch this is a sub-option of: indented, and disabled while that switch is off. */
  under?: keyof Settings;
}

export type SettingsField =
  | (FieldBase & { kind: "switch" })
  | (FieldBase & { kind: "segmented"; options: readonly { value: string; label: string }[] })
  | (FieldBase & { kind: "domain"; options: readonly string[] });

export const SETTINGS_FIELDS: readonly SettingsField[] = [
  { key: "enabled", label: "Enable image tools", section: "Images", kind: "switch" },
  {
    key: "showToolbar",
    label: "Show toolbar on hover",
    hint: "Open, download and ZIP buttons over a post's photos.",
    section: "Images",
    kind: "switch",
  },
  {
    key: "clickOpensViewer",
    label: "Clicking a photo opens the original",
    hint: "Alt+click does the other action.",
    section: "Images",
    kind: "switch",
  },
  {
    key: "clickAction",
    label: "Open originals in",
    section: "Images",
    kind: "segmented",
    options: CLICK_ACTIONS.map((value) => ({ value, label: CLICK_ACTION_LABELS[value] })),
  },
  {
    key: "viewerFit",
    label: "Viewer fit",
    section: "Images",
    kind: "segmented",
    options: FIT_MODES.map((value) => ({ value, label: FIT_LABELS[value] })),
  },
  {
    key: "includeQuoted",
    label: "Include photos from quoted posts",
    section: "Images",
    kind: "switch",
  },
  {
    key: "swapTimelineImages",
    label: "Load originals in the timeline",
    hint: "Sharper, but uses much more data.",
    section: "Images",
    kind: "switch",
  },
  {
    key: "mediaTabEnabled",
    label: "Work on profile Media tabs",
    hint: "Clicking a tile opens every photo of its post.",
    section: "Images",
    kind: "switch",
  },
  {
    key: "mediaTabOriginals",
    label: "Load originals in Media tab tiles",
    hint: "Sharper, but uses much more data.",
    section: "Images",
    kind: "switch",
    under: "mediaTabEnabled",
  },
  {
    key: "mediaTabView",
    label: "Media tab opens on",
    hint: "When you switch to a profile's Media tab.",
    section: "Images",
    kind: "segmented",
    options: MEDIA_TAB_VIEWS.map((value) => ({ value, label: MEDIA_TAB_VIEW_LABELS[value] })),
  },
  {
    key: "shareEnabled",
    label: "Rewrite copied post links",
    hint: "Share → Copy link, or Ctrl+C with nothing selected.",
    section: "Share links",
    kind: "switch",
  },
  {
    key: "shareDomain",
    label: "Domain",
    section: "Share links",
    kind: "domain",
    options: SHARE_DOMAIN_PRESETS,
  },
  {
    key: "shareRemoveParams",
    label: "Remove tracking parameters",
    section: "Share links",
    kind: "switch",
  },
];

const SAMPLE_POST_URL = "https://x.com/user/status/123?s=20";
const DOMAIN_SAVE_DELAY_MS = 300;

const FORM_CSS = `
.settings { display: grid; gap: 14px; padding: 18px; background: var(--tio-surface); }
.settings h1 { margin: 0; font-size: 17px; font-weight: 700; }
.card { border: 1px solid var(--tio-border); border-radius: var(--tio-radius); padding: 4px 14px; }
.card h2 {
  margin: 10px 0 2px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--tio-muted);
}
.row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 0; }
.row + .row { border-top: 1px solid var(--tio-border); }
.row.stacked { flex-direction: column; align-items: stretch; gap: 8px; }
.row.sub { padding-left: 20px; }
.switch:disabled { opacity: 0.45; cursor: default; }
.text { display: grid; gap: 2px; }
.hint { color: var(--tio-muted); font-weight: 400; font-size: 12px; }
.switch {
  appearance: none;
  flex: none;
  width: 40px;
  height: 24px;
  margin: 0;
  border-radius: 999px;
  background: var(--tio-surface-2);
  border: 1px solid var(--tio-border);
  position: relative;
  cursor: pointer;
  transition: background 150ms ease;
}
.switch::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
  transition: transform 150ms ease;
}
.switch:checked { background: var(--tio-accent); border-color: transparent; }
.switch:checked::after { transform: translateX(16px); }
.switch:focus-visible, .segmented input:focus-visible + span, .domain:focus-visible, .chip:focus-visible {
  outline: 2px solid var(--tio-accent);
  outline-offset: 2px;
}
.segmented { display: flex; flex-wrap: wrap; gap: 2px; padding: 3px; margin: 0; border: 0; border-radius: 10px; background: var(--tio-surface-2); }
.segmented label { flex: 1; }
.segmented input { position: absolute; opacity: 0; pointer-events: none; }
.segmented span {
  display: block;
  padding: 6px 10px;
  border-radius: 8px;
  text-align: center;
  white-space: nowrap;
  color: var(--tio-muted);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.segmented input:checked + span { background: var(--tio-surface); color: var(--tio-text); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15); }
.domain {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--tio-border);
  border-radius: 10px;
  background: var(--tio-surface-2);
  color: var(--tio-text);
  font: inherit;
}
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip {
  padding: 4px 10px;
  border: 1px solid var(--tio-border);
  border-radius: 999px;
  background: none;
  color: var(--tio-text);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.chip[aria-pressed="true"] { background: var(--tio-accent); border-color: transparent; color: #fff; }
.preview { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; color: var(--tio-muted); word-break: break-all; }
.toast { background: var(--tio-text); color: var(--tio-surface); bottom: 20px; }
`;

type Refresh = (settings: Settings) => void;

function labelText(field: SettingsField, id: string): HTMLElement {
  return h(
    "span",
    { class: "text" },
    h("label", { for: id }, field.label),
    field.hint && h("span", { class: "hint" }, field.hint),
  );
}

/** Renders every setting, saving each change immediately and following changes made elsewhere. */
export function renderSettingsForm(
  container: HTMLElement | ShadowRoot,
  store: SettingsStore,
): void {
  const refreshers: Refresh[] = [];
  const panel = h("div", { class: "tio settings" }, h("h1", {}, "Twitter Image Options"));
  container.append(h("style", {}, BASE_CSS + FORM_CSS), panel);

  function save(patch: Partial<Settings>): void {
    store.save(patch).then(() => toast(panel, "Saved"), console.error);
  }

  function switchRow(field: SettingsField): HTMLElement {
    const id = `tio-${field.key}`;
    const input = h("input", { type: "checkbox", role: "switch", class: "switch", id });
    input.addEventListener("change", () => save({ [field.key]: input.checked }));
    const { under } = field;
    refreshers.push((settings) => {
      input.checked = settings[field.key] === true;
      input.disabled = under !== undefined && settings[under] !== true;
    });
    return h("div", { class: under ? "row sub" : "row" }, labelText(field, id), input);
  }

  function segmentedRow(field: Extract<SettingsField, { kind: "segmented" }>): HTMLElement {
    const inputs = field.options.map(({ value }) => {
      const input = h("input", { type: "radio", name: `tio-${field.key}`, value });
      input.addEventListener("change", () => save({ [field.key]: value }));
      return input;
    });
    refreshers.push((settings) => {
      for (const input of inputs) input.checked = input.value === settings[field.key];
    });
    return h(
      "div",
      { class: "row stacked" },
      h(
        "span",
        { class: "text" },
        field.label,
        field.hint && h("span", { class: "hint" }, field.hint),
      ),
      h(
        "fieldset",
        { class: "segmented", "aria-label": field.label },
        ...field.options.map(({ label }, i) => h("label", {}, inputs[i], h("span", {}, label))),
      ),
    );
  }

  function domainRow(field: Extract<SettingsField, { kind: "domain" }>): HTMLElement {
    const id = `tio-${field.key}`;
    const input = h("input", {
      type: "text",
      class: "domain",
      id,
      spellcheck: "false",
      autocomplete: "off",
    });
    const preview = h("div", { class: "preview", "aria-live": "polite" });
    const chips = field.options.map((domain) =>
      h("button", { type: "button", class: "chip", onclick: () => choose(domain) }, domain),
    );
    let current: Settings | null = null;
    let saveTimer = 0;

    function showPreview(): void {
      if (!current) return;
      const result = rewriteStatusUrl(SAMPLE_POST_URL, { ...current, shareDomain: input.value });
      preview.textContent = `${SAMPLE_POST_URL} → ${result}`;
      for (const chip of chips) {
        chip.setAttribute("aria-pressed", String(chip.textContent === input.value.trim()));
      }
    }
    function choose(domain: string): void {
      clearTimeout(saveTimer);
      input.value = domain;
      showPreview();
      save({ shareDomain: domain });
    }

    input.addEventListener("input", () => {
      showPreview();
      clearTimeout(saveTimer);
      saveTimer = window.setTimeout(
        () => save({ shareDomain: input.value.trim() }),
        DOMAIN_SAVE_DELAY_MS,
      );
    });
    refreshers.push((settings) => {
      current = settings;
      if (input.ownerDocument.activeElement !== input) input.value = settings.shareDomain;
      showPreview();
    });
    return h(
      "div",
      { class: "row stacked" },
      labelText(field, id),
      input,
      h("div", { class: "chips" }, ...chips),
      preview,
    );
  }

  const sections = new Map<SettingsSection, HTMLElement>();
  for (const field of SETTINGS_FIELDS) {
    let card = sections.get(field.section);
    if (!card) {
      card = h("section", { class: "card" }, h("h2", {}, field.section));
      sections.set(field.section, card);
      panel.append(card);
    }
    if (field.kind === "switch") card.append(switchRow(field));
    else if (field.kind === "segmented") card.append(segmentedRow(field));
    else card.append(domainRow(field));
  }

  const refresh: Refresh = (settings) => {
    for (const update of refreshers) update(settings);
  };
  store.onChange(refresh);
  store.load().then(refresh, console.error);
}
