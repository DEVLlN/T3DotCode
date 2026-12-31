// Keep artwork in the renderer. Match the opaque model IDs in dot-acp.mjs
// so two Dots with the same display name never share a portrait.
const listeners = new Set();
let icons = new Map();
let pending = new Map();

export function subscribeDotIcons(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function dotModelIcon(model) {
  return icons.get(model);
}

export function resetDotIcons() {
  pending = new Map();
  icons.clear();
  for (const notify of listeners) notify();
}

export function rememberDotIcon(path, name, icon) {
  if (!icon) return;
  const key = JSON.stringify([path, name]);
  const session = pending;
  if (session.get(key) === icon) return;
  session.set(key, icon);
  void crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)).then((hash) => {
    if (session !== pending || session.get(key) !== icon) return;
    const id = Array.from(new Uint8Array(hash, 0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
    icons.set("dot-" + id, icon);
    for (const notify of listeners) notify();
  });
}
