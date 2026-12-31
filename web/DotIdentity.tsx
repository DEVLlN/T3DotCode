import "./dotBridge.js";
import { DotFace } from "./DotModelIcon";
import { useGT } from "gt-react";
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
  const { name, icon } = useDotIdentity();
  if (icon) return <img alt="" src={icon} className={className + " object-contain"} />;
  return <DotFace name={name} className={className} />;
}

// Only live ChatGPT navigation can supply switch destinations. Pins are preferences.
export type DotChoice = { name: string; path: string; icon?: string; unread?: number };
export function DotChoiceLabel({
  dot,
  current = false,
  unread = dot.unread ?? 0,
}: {
  dot: DotChoice;
  current?: boolean;
  unread?: number;
}) {
  const gt = useGT();
  return (
    <>
      {current ? (
        <DotIcon className="size-5 shrink-0" />
      ) : dot.icon ? (
        <img className="size-5 shrink-0 object-contain" src={dot.icon} alt="" />
      ) : (
        <span
          aria-hidden
          className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground"
        >
          {Array.from(dot.name)[0]}
        </span>
      )}
      <span className="max-w-48 truncate">{dot.name}</span>
      {unread > 0 && (
        <span
          className="ml-auto shrink-0 rounded-full bg-primary px-1.5 text-xs text-primary-foreground"
          aria-label={gt`${unread} unread Dot messages`}
        >
          {unread}
        </span>
      )}
    </>
  );
}

let directory: DotChoice[] = [];
export function updateDotDirectory(value?: {
  name?: string;
  dotPath?: string;
  dots?: DotChoice[];
}) {
  const next =
    value?.dotPath && value.name && value.dots?.length
      ? [{ name: value.name, path: value.dotPath }, ...value.dots]
      : [];
  if (JSON.stringify(next) === JSON.stringify(directory)) return;
  directory = next;
  for (const notify of listeners) notify();
}
export function useDotDirectory() {
  return useSyncExternalStore(subscribe, () => directory);
}
let requested: DotChoice | null = null;
export function requestDot(choice: DotChoice | null) {
  requested = choice;
  for (const notify of listeners) notify();
}
export function useRequestedDot() {
  return useSyncExternalStore(subscribe, () => requested);
}
