// The subset of the userscript manager API this script grants itself (see build.mjs).
declare function GM_getValue<T>(key: string, defaultValue?: T): T;
declare function GM_setValue(key: string, value: unknown): void;
declare function GM_addValueChangeListener(
  key: string,
  listener: (key: string, oldValue: unknown, newValue: unknown, remote: boolean) => void,
): number;
declare function GM_registerMenuCommand(caption: string, onClick: () => void): unknown;
declare function GM_openInTab(url: string, options?: { active?: boolean; insert?: boolean }): void;
declare function GM_xmlhttpRequest(details: {
  method?: "GET";
  url: string;
  onload?: (response: { status: number; responseText: string }) => void;
  onerror?: (error: unknown) => void;
}): unknown;
declare const unsafeWindow: Window & typeof globalThis;
declare const exportFunction:
  | (<T extends (...args: never[]) => unknown>(fn: T, target: object) => T)
  | undefined;
