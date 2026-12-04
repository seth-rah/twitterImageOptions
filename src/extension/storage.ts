import { type Settings, type SettingsStore, withDefaults } from "../settings";

const KEY = "settings";

async function read(): Promise<Settings> {
  const stored = await chrome.storage.sync.get(KEY);
  return withDefaults(stored[KEY]);
}

export const extensionStore: SettingsStore = {
  load: read,
  async save(patch) {
    await chrome.storage.sync.set({ [KEY]: { ...(await read()), ...patch } });
  },
  onChange(listener) {
    chrome.storage.onChanged.addListener((changes, area) => {
      const change = changes[KEY];
      if (area === "sync" && change) listener(withDefaults(change.newValue));
    });
  },
};
