// Stands in for the userscript manager so the playground can run the built userscript.
const valueListeners = new Map();
window.unsafeWindow = window;
window.GM_getValue = (key, fallback) => {
  const stored = localStorage.getItem(`gm:${key}`);
  return stored === null ? fallback : JSON.parse(stored);
};
window.GM_setValue = (key, value) => {
  const old = GM_getValue(key);
  localStorage.setItem(`gm:${key}`, JSON.stringify(value));
  for (const listener of valueListeners.get(key) ?? []) listener(key, old, value, false);
};
window.GM_addValueChangeListener = (key, listener) => {
  valueListeners.set(key, [...(valueListeners.get(key) ?? []), listener]);
  return valueListeners.get(key).length;
};
window.GM_registerMenuCommand = (caption, onClick) => {
  if (caption === "Settings") document.getElementById("settings").onclick = onClick;
};
window.GM_openInTab = (url) => window.open(url, "_blank");
