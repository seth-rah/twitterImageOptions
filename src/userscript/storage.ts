import { type Settings, type SettingsStore, withDefaults } from "../settings";

const KEY = "settings";

export const userscriptStore: SettingsStore = {
  async load() {
    return withDefaults(GM_getValue(KEY));
  },
  async save(patch: Partial<Settings>) {
    GM_setValue(KEY, { ...withDefaults(GM_getValue(KEY)), ...patch });
  },
  onChange(listener) {
    GM_addValueChangeListener(KEY, (_key, _old, value) => listener(withDefaults(value)));
  },
};
