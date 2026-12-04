export const FIT_MODES = ["fit-window", "fit-height", "fit-width", "full"] as const;
export type FitMode = (typeof FIT_MODES)[number];

export const FIT_LABELS: Record<FitMode, string> = {
  "fit-height": "Fit height",
  "fit-window": "Fit window",
  "fit-width": "Fit width",
  full: "Full size",
};

export const CLICK_ACTIONS = ["viewer", "tabs"] as const;
export type ClickAction = (typeof CLICK_ACTIONS)[number];

/** The views of a profile's Media tab; x.com opens on videos. */
export const MEDIA_TAB_VIEWS = ["videos", "photos", "live"] as const;
export type MediaTabView = (typeof MEDIA_TAB_VIEWS)[number];

export const SHARE_DOMAIN_PRESETS = [
  "fixupx.com",
  "fxtwitter.com",
  "vxtwitter.com",
  "fixvx.com",
] as const;

export interface Settings {
  enabled: boolean;
  clickOpensViewer: boolean;
  showToolbar: boolean;
  clickAction: ClickAction;
  includeQuoted: boolean;
  swapTimelineImages: boolean;
  mediaTabEnabled: boolean;
  mediaTabView: MediaTabView;
  mediaTabOriginals: boolean;
  viewerFit: FitMode;
  shareEnabled: boolean;
  shareDomain: string;
  shareRemoveParams: boolean;
}

export type ShareSettings = Pick<Settings, "shareEnabled" | "shareDomain" | "shareRemoveParams">;

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  enabled: true,
  clickOpensViewer: true,
  showToolbar: true,
  clickAction: "viewer",
  includeQuoted: true,
  swapTimelineImages: true,
  mediaTabEnabled: true,
  mediaTabView: "videos",
  mediaTabOriginals: true,
  viewerFit: "fit-window",
  shareEnabled: true,
  shareDomain: "fixupx.com",
  shareRemoveParams: true,
});

export interface SettingsStore {
  load(): Promise<Settings>;
  save(patch: Partial<Settings>): Promise<void>;
  onChange(listener: (settings: Settings) => void): void;
}

const ALLOWED_VALUES: Partial<Record<keyof Settings, readonly string[]>> = {
  clickAction: CLICK_ACTIONS,
  viewerFit: FIT_MODES,
  mediaTabView: MEDIA_TAB_VIEWS,
};

/** Builds valid settings from untrusted storage, keeping only known keys with valid values. */
export function withDefaults(stored: unknown): Settings {
  const settings: Settings = { ...DEFAULT_SETTINGS };
  if (typeof stored !== "object" || stored === null) return settings;

  const writable = settings as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const value = (stored as Record<string, unknown>)[key];
    const allowed = ALLOWED_VALUES[key];
    const valid =
      typeof value === typeof DEFAULT_SETTINGS[key] &&
      (!allowed || allowed.includes(value as string));
    if (valid) writable[key] = value;
  }
  return settings;
}
