import { useEffect, useRef, useSyncExternalStore } from "react";
import { requestDot, updateDotDirectory } from "./DotIdentity";
import type { DotMessage } from "./dotDelivery";
type Bridge = NonNullable<Window["dotChat"]>;
type Snapshot = Awaited<ReturnType<Bridge["read"]>>;
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
const notify = () => listeners.forEach((fn) => fn());
const key = "t3.dot.alerts";
let enabled = false,
  unread = 0;
try {
  enabled = localStorage.getItem(key) === "yes";
} catch {}
const muteKey = "t3.dot.muted";
let muted = new Set<string>();
try {
  const saved = JSON.parse(localStorage.getItem(muteKey) ?? "[]");
  if (Array.isArray(saved)) muted = new Set(saved.filter((path) => typeof path === "string"));
} catch {}
export const useMutedDots = () => useSyncExternalStore(subscribe, () => muted);
export function toggleMute(path: string) {
  muted = new Set(muted);
  if (muted.has(path)) muted.delete(path);
  else muted.add(path);
  try {
    localStorage.setItem(muteKey, JSON.stringify([...muted]));
  } catch {}
  notify();
}
export const useDotAlerts = () =>
  useSyncExternalStore(
    subscribe,
    () => enabled,
    () => false,
  );
export const useDotUnread = () =>
  useSyncExternalStore(
    subscribe,
    () => unread,
    () => 0,
  );
export async function changeAlerts(on: boolean) {
  enabled = on;
  notify();
  try {
    localStorage.setItem(key, on ? "yes" : "no");
  } catch {}
  if (on) {
    try {
      if ((await Notification.requestPermission()) === "granted") return "";
    } catch {}
    return "Desktop notifications are unavailable. New replies will still appear on the sidebar badge.";
  }
  unread = 0;
  notify();
  return "";
}
export function newReplies(previous: string[], messages: DotMessage[]) {
  const anchor = messages.findLastIndex((m) => previous.includes(m.id));
  if (anchor < 0) return 0;
  return messages.slice(anchor + 1).filter((m) => !m.self && !m.delivery).length;
}
export function useDotInbox(
  snapshot: Snapshot,
  visible: boolean,
  direct: boolean,
  open: () => void,
) {
  const active = useDotAlerts() && direct;
  const last = useRef<string[]>([]);
  const counts = useRef(new Map<string, number>());
  const working = useRef(false);
  const requests = useRef(new Set<string>());
  const previousRoom = useRef("");
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  useEffect(() => {
    if (!active) return;
    const bridge = window.dotChat;
    if (!bridge) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const clear = () => {
      if (visible && document.hasFocus()) {
        unread = 0;
        notify();
      }
    };
    function observe(value: Snapshot) {
      if (value.state === "login" || value.state === "google") {
        counts.current.clear();
        updateDotDirectory();
        last.current = [];
        requests.current.clear();
        previousRoom.current = "";
        working.current = false;
        unread = 0;
        notify();
        return;
      }
      if (value.state !== "ready" || value.refreshing) return;
      if (!visible && bridge?.switchDot) updateDotDirectory(value);
      const nextCounts = new Map<string, number>();
      for (const dot of value.dots ?? []) {
        const previous = counts.current.get(dot.path);
        const total = dot.unread ?? 0;
        nextCounts.set(dot.path, total);
        if (muted.has(dot.path) || previous === undefined || total <= previous) continue;
        try {
          if (Notification.permission !== "granted") continue;
          const note = new Notification(dot.name, {
            body: "New Dot message",
            tag: "dot-" + dot.path,
          });
          note.onclick = () => {
            window.focus();
            requestDot(dot);
            openRef.current();
            note.close();
          };
        } catch {}
      }
      counts.current = nextCounts;
      if (previousRoom.current !== value.room) {
        unread = 0;
        notify();
        last.current = [];
        working.current = false;
        requests.current.clear();
        previousRoom.current = value.room;
      }
      const current = new Set(value.messages.flatMap((m) => (m.request ? [m.request.key] : [])));
      const changed = value.messages.filter(
        (m) => m.request && last.current.includes(m.id) && !requests.current.has(m.request.key),
      ).length;
      const approval =
        last.current.length > 0 && [...current].some((k) => !requests.current.has(k));
      requests.current = current;
      const count = Math.max(approval ? 1 : 0, newReplies(last.current, value.messages) + changed);
      const finished =
        working.current &&
        !value.activity &&
        value.messages.some((m) => last.current.includes(m.id));
      working.current = value.activity?.kind === "working";
      last.current = value.messages.map((m) => m.id);
      if (visible && document.hasFocus()) clear();
      else if (count || finished) {
        unread += count;
        notify();
        try {
          if (!muted.has(value.dotPath ?? "") && Notification.permission === "granted") {
            const note = new Notification(
              approval ? "Dot needs your decision" : count ? "New Dot reply" : "Dot activity ended",
              {
                tag: "t3-dot",
                body: value.name ?? "",
              },
            );
            note.onclick = () => {
              window.focus();
              if (value.dotPath && value.name)
                requestDot({ path: value.dotPath, name: value.name });
              openRef.current();
              note.close();
            };
          }
        } catch {}
      }
    }
    async function poll() {
      if (stopped || !bridge) return;
      const next = await bridge.read(true).catch(() => null);
      if (stopped) return;
      if (next) observe(next);
      timer = setTimeout(poll, 30000);
    }
    if (visible) observe(snapshot);
    else timer = setTimeout(poll, 30000);
    window.addEventListener("focus", clear);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("focus", clear);
    };
  }, [active, snapshot, visible]);
}

// A window-scoped draft is restorable only against a known conversation row.
// Never persist files, sent text, account credentials or an ambiguous send.
const draftKey = "t3.dot.windowDraft";
export function useWindowDraft(
  snapshot: Snapshot,
  draft: string,
  replyId: string | undefined,
  pending: boolean,
  restore: (text: string, target?: DotMessage) => void,
) {
  const checked = useRef("");
  useEffect(() => {
    try {
      if (snapshot.state === "login" || snapshot.state === "google" || pending) {
        sessionStorage.removeItem(draftKey);
        return;
      }
      if (snapshot.state !== "ready" || snapshot.refreshing || !snapshot.messages.length) return;
      const room = snapshot.room.split("|").at(-1);
      if (checked.current !== snapshot.room) {
        checked.current = snapshot.room;
        const old = JSON.parse(sessionStorage.getItem(draftKey) || "null");
        if (
          !draft &&
          old &&
          typeof old.text === "string" &&
          old.room === room &&
          old.name === snapshot.name &&
          snapshot.messages.some((m) => m.id === old.anchor)
        ) {
          const target = snapshot.messages.find((m) => m.id === old.replyId && m.canReply);
          if (!old.replyId || target) {
            restore(old.text, target);
            return;
          }
        }
      }
      if (!draft) sessionStorage.removeItem(draftKey);
      else
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({
            room,
            name: snapshot.name,
            anchor: snapshot.messages.at(-1)?.id,
            text: draft,
            replyId,
          }),
        );
    } catch {}
  }, [snapshot, draft, replyId, pending, restore]);
}
