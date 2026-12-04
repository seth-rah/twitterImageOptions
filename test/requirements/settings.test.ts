import { afterEach, describe, expect, it, vi } from "vitest";
import { extensionStore } from "../../src/extension/storage";
import { DEFAULT_SETTINGS, type Settings } from "../../src/settings";
import { renderSettingsForm } from "../../src/settings-form";
import { userscriptStore } from "../../src/userscript/storage";
import { getByRole, queryAllByRole, within } from "../support/screen";
import { memoryStore } from "../support/timeline";
import { click, settle } from "../support/user";

let form: HTMLElement;

afterEach(() => form?.remove());

async function openSettings(initial: Partial<Settings> = {}) {
  const store = memoryStore(initial);
  form = document.createElement("div");
  document.body.append(form);
  renderSettingsForm(form, store);
  await settle();
  return store;
}

function switchFor(name: string): HTMLInputElement {
  return getByRole("switch", name) as HTMLInputElement;
}

function choice(group: string, name: string): HTMLInputElement {
  return within(getByRole("group", group)).getByRole("radio", name) as HTMLInputElement;
}

function type(field: HTMLInputElement, text: string): void {
  field.focus();
  field.value = text;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("Settings", () => {
  it("shows every preference with its current value", async () => {
    await openSettings();

    expect(queryAllByRole("switch")).toHaveLength(9);
    expect(switchFor("Enable image tools").checked).toBe(true);
    expect(switchFor("Show toolbar on hover").checked).toBe(true);
    expect(switchFor("Clicking a photo opens the original").checked).toBe(true);
    expect(switchFor("Include photos from quoted posts").checked).toBe(true);
    expect(switchFor("Load originals in the timeline").checked).toBe(true);
    expect(switchFor("Work on profile Media tabs").checked).toBe(true);
    expect(switchFor("Load originals in Media tab tiles").checked).toBe(true);
    expect(switchFor("Rewrite copied post links").checked).toBe(true);
    expect(switchFor("Remove tracking parameters").checked).toBe(true);
    expect(choice("Open originals in", "Viewer").checked).toBe(true);
    expect(choice("Viewer fit", "Fit window").checked).toBe(true);
    expect(choice("Media tab opens on", "Videos").checked).toBe(true);
    expect((getByRole("textbox", "Domain") as HTMLInputElement).value).toBe("fixupx.com");
  });

  it("a sub-option can't be changed while the switch it belongs to is off", async () => {
    await openSettings({ mediaTabEnabled: false });

    expect(switchFor("Load originals in Media tab tiles").disabled).toBe(true);
  });

  it("saves a switched preference straight away and confirms it", async () => {
    const store = await openSettings();

    click(switchFor("Load originals in the timeline"));

    await vi.waitFor(() => expect(store.current.swapTimelineImages).toBe(false));
    await vi.waitFor(() => expect(getByRole("status", "Saved")).toBeTruthy());
  });

  it("saves a picked option", async () => {
    const store = await openSettings();

    click(choice("Viewer fit", "Full size"));
    click(choice("Open originals in", "New tabs"));
    click(choice("Media tab opens on", "Photos"));

    await vi.waitFor(() =>
      expect(store.current).toMatchObject({
        viewerFit: "full",
        clickAction: "tabs",
        mediaTabView: "photos",
      }),
    );
  });

  it("picks a share domain from the presets and previews the result", async () => {
    const store = await openSettings();

    click(getByRole("button", "vxtwitter.com"));

    await vi.waitFor(() => expect(store.current.shareDomain).toBe("vxtwitter.com"));
    expect(within(form).text()).toContain(
      "https://x.com/user/status/123?s=20 → https://vxtwitter.com/user/status/123",
    );
  });

  it("saves a typed share domain once typing pauses, previewing it as it's typed", async () => {
    const store = await openSettings();

    type(getByRole("textbox", "Domain") as HTMLInputElement, "my.domain.example");

    expect(within(form).text()).toContain("→ https://my.domain.example/user/status/123");
    expect(store.current.shareDomain).toBe("fixupx.com");
    await vi.waitFor(() => expect(store.current.shareDomain).toBe("my.domain.example"));
  });

  it("shows changes made in another window", async () => {
    const store = await openSettings();

    await store.save({ showToolbar: false, viewerFit: "fit-width" });

    expect(switchFor("Show toolbar on hover").checked).toBe(false);
    expect(choice("Viewer fit", "Fit width").checked).toBe(true);
  });
});

/** chrome.storage.sync as the browser provides it, including change events from other pages. */
function fakeChromeStorage(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  const listeners: ((
    changes: Record<string, chrome.storage.StorageChange>,
    area: string,
  ) => void)[] = [];
  vi.stubGlobal("chrome", {
    storage: {
      sync: {
        async get(key: string) {
          return key in data ? { [key]: data[key] } : {};
        },
        async set(items: Record<string, unknown>) {
          for (const [key, newValue] of Object.entries(items)) {
            const oldValue = data[key];
            data[key] = newValue;
            for (const listener of listeners) listener({ [key]: { oldValue, newValue } }, "sync");
          }
        },
      },
      onChanged: {
        addListener: (listener: (typeof listeners)[number]) => listeners.push(listener),
      },
    },
  });
  return data;
}

/** The userscript manager's GM_* value storage. */
function fakeUserscriptStorage(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  const listeners: ((
    key: string,
    oldValue: unknown,
    newValue: unknown,
    remote: boolean,
  ) => void)[] = [];
  vi.stubGlobal("GM_getValue", (key: string) => data[key]);
  vi.stubGlobal("GM_setValue", (key: string, value: unknown) => {
    const old = data[key];
    data[key] = value;
    for (const listener of listeners) listener(key, old, value, false);
  });
  vi.stubGlobal("GM_addValueChangeListener", (_key: string, listener: (typeof listeners)[number]) =>
    listeners.push(listener),
  );
  return data;
}

describe.each([
  { platform: "extension", store: extensionStore, fake: fakeChromeStorage },
  { platform: "userscript", store: userscriptStore, fake: fakeUserscriptStorage },
])("Settings storage ($platform)", ({ store, fake }) => {
  it("starts from the defaults", async () => {
    fake();

    expect(await store.load()).toEqual(DEFAULT_SETTINGS);
  });

  it("remembers saved preferences, keeping the rest", async () => {
    fake();

    await store.save({ shareDomain: "fxtwitter.com" });
    await store.save({ viewerFit: "full" });

    expect(await store.load()).toEqual({
      ...DEFAULT_SETTINGS,
      shareDomain: "fxtwitter.com",
      viewerFit: "full",
    });
  });

  it("falls back to defaults for stored values it doesn't understand", async () => {
    fake({
      settings: { viewerFit: "sideways", showToolbar: "yes", shareDomain: "vxtwitter.com", old: 1 },
    });

    expect(await store.load()).toEqual({ ...DEFAULT_SETTINGS, shareDomain: "vxtwitter.com" });
  });

  it("tells every open page when preferences change", async () => {
    fake();
    const seen: Settings[] = [];
    store.onChange((settings) => seen.push(settings));

    await store.save({ includeQuoted: false });

    expect(seen.at(-1)).toEqual({ ...DEFAULT_SETTINGS, includeQuoted: false });
  });
});
