import "./dotBridge.js";
import { useSyncExternalStore } from "react";

export type DotProfile = { name?: string; icon?: string };
const listeners = new Set<() => void>();
let profile: DotProfile = {};
// Only the display name and a small PNG belong in the local shell. Never persist chat content.
export function clearDotProfile() {
  if (!profile.name && !profile.icon) return;
  profile = {};
  try {
    localStorage.removeItem("t3.dot.identity");
  } catch {}
  for (const notify of listeners) notify();
}
export function updateDotProfile(value: DotProfile) {
  const name = typeof value.name === "string" ? value.name.trim().slice(0, 64) : "";
  const icon =
    typeof value.icon === "string" &&
    value.icon.length < 110000 &&
    /^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(value.icon)
      ? value.icon
      : name === profile.name
        ? profile.icon
        : undefined;
  if (!name || (name === profile.name && icon === profile.icon)) return;
  profile = { name, ...(icon ? { icon } : {}) };
  if (window.dotChat?.view) {
    try {
      localStorage.setItem("t3.dot.identity", JSON.stringify({ ...profile, avatarOnly: true }));
    } catch {}
  }
  for (const notify of listeners) notify();
}
if (typeof window !== "undefined" && window.dotChat?.view) {
  try {
    // Old builds cached a rectangle of the page instead of an avatar.
    const cached = JSON.parse(localStorage.getItem("t3.dot.identity") || "{}");
    if (!cached?.avatarOnly) localStorage.removeItem("t3.dot.identity");
    updateDotProfile(cached?.avatarOnly ? cached : { name: cached?.name });
  } catch {}
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function useDotIdentity() {
  return useSyncExternalStore(subscribe, () => profile);
}
export function DotIcon({ className }: { className: string }) {
  const { icon } = useDotIdentity();
  if (icon) return <img alt="" src={icon} className={className + " object-contain"} />;
  return (
    <span
      aria-hidden="true"
      className={
        className +
        " rounded-full bg-[radial-gradient(circle_at_30%_24%,#e2fff8,#40cbb4_36%,#467fe7_68%,#5544ba)]"
      }
    />
  );
}
