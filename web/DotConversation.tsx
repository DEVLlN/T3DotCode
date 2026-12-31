import { encodeFile } from "./dotTransport.js";
import { useDotProvider, DotProviderItem } from "./DotProvider";
import { DotPortrait } from "./DotPortrait";
import { DotPalette } from "./DotPalette";
import { DotUpdates, useDotCompatibility } from "./DotUpdates";
import { DotApproval } from "./DotApproval";
import type { PanelResult } from "./DotPanel";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT, T } from "gt-react";
import { usePrimaryEnvironmentId } from "../state/environments";
import { useNowMinute } from "../hooks/useNowMinute";
import { observeResize } from "~/lib/observeResize";
import {
  reconcileDotMessages,
  type DotAttachment,
  type DotMessage,
  type LocalSend,
} from "./dotDelivery";
import { DotMessageActions } from "./DotMessageActions";
import { DotCallCard } from "./DotCallCard";
import { DotReply } from "./DotReply";
import { DotAttachmentCard } from "./DotAttachments";
import { DotComputerPreview } from "./DotComputerPreview";
import { DotComposer } from "./DotComposer";
import {
  DotChoiceLabel,
  DotIcon,
  clearDotProfile,
  updateDotProfile,
  useDotIdentity,
  type DotProfile,
  type DotChoice,
  updateDotDirectory,
  requestDot,
  useRequestedDot,
} from "./DotIdentity";
import { useLocation, useNavigate } from "@tanstack/react-router";
import {
  Phone,
  PhoneOff,
  Volume2,
  VolumeX,
  SlidersHorizontal,
  ArrowDown,
  ChevronRight,
  LoaderCircle,
  Maximize2,
  PanelRightOpen,
  Ellipsis,
  X,
  Reply,
  Monitor,
} from "lucide-react";
import {
  Fragment,
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { isElectron } from "~/env";
import { useNavigateToMainApp } from "./sidebar/mainAppLocation";
import { Button } from "./ui/button";
import { SidebarTrigger } from "./ui/sidebar";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "./ui/menu";
import { RightPanelResizeHandle } from "./preview/RightPanelResizeHandle";
import { useDotPanel } from "./useDotPanel";
import { WorkspacePageHeader } from "./WorkspacePageHeader";

import type { Section } from "./DotWorkspace";
import { useDotInbox, useWindowDraft } from "./dotInbox";
const DotWorkspace = lazy(() => import("./DotWorkspace"));
const DotEnvironments = lazy(() => import("./DotEnvironments"));

const dotClock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dotDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

// Source dividers include the ChatGPT locale. The first loaded row can be in
// the middle of a group, so use its actual send time when the divider is absent.
function startsGroup(message: DotMessage, previous?: DotMessage) {
  if (message.timestamp) return true;
  if (!message.createdAt) return false;
  return (
    !previous?.createdAt ||
    Date.parse(message.createdAt) - Date.parse(previous.createdAt) > 30 * 60_000
  );
}

function CallDuration({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - start) / 1000));
  return (
    <span className="tabular-nums text-muted-foreground">
      {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
    </span>
  );
}

function DotTimestamp({ message }: { message: DotMessage }) {
  const gt = useGT();
  const now = useNowMinute();
  let label = message.timestamp;
  if (!label && message.createdAt) {
    const date = new Date(message.createdAt);
    if (!Number.isFinite(date.getTime())) return null;
    const today = new Date(`${now}:00Z`);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const time = dotClock.format(date);
    label =
      date.toDateString() === today.toDateString()
        ? gt`Today ${time}`
        : date.toDateString() === yesterday.toDateString()
          ? gt`Yesterday ${time}`
          : dotDate.format(date) + " " + time;
  }
  return (
    <time
      data-slot="dot-timestamp"
      dateTime={message.createdAt}
      className="-mb-2 self-center text-center text-xs text-muted-foreground tabular-nums"
    >
      {label}
    </time>
  );
}

function DotMessageText({ message }: { message: DotMessage }) {
  const text = message.text;
  if (!text) return <T>Attachment</T>;
  if (!message.self || !text.startsWith("<user_request>\nContext handoff (")) return text;
  const marker = "\n\nUser message:\n";
  const end = text.lastIndexOf("\n</user_request>");
  const split = text.lastIndexOf(marker, end);
  if (end < 0 || split < 0) return text;
  return (
    <>
      <details className="mb-1 text-sm">
        <summary className="cursor-pointer text-muted-foreground"><T>Thread context</T></summary>
        {text.slice("<user_request>\n".length, split)}
      </details>
      {text.slice(split + marker.length, end)}
    </>
  );
}

type DotFile = { name: string; type: string; data: string };
type Snapshot = DotProfile & {
  activity?: { kind: "typing" | "working"; label?: string } | null;
  refreshing?: boolean;
  hasDraft?: boolean;
  reviewingDraft?: boolean;
  calling?: boolean;
  speakerMuted?: boolean;
  callStarted?: number;
  saveFailed?: boolean;
  chrome?: boolean;
  controls?: boolean;
  uploads?: boolean;
} & (
    | {
        state: "ready";
        room: string;
        dots?: DotChoice[];
        dotPath?: string;
        dotKey?: string;
        messages: DotMessage[];
      }
    | {
        state:
          | "login"
          | "offline"
          | "error"
          | "stalled"
          | "loading"
          | "google"
          | "blocked"
          | "waiting"
          | "unavailable";
      }
  );
declare global {
  interface Window {
    dotChat?: {
      tools?: (
        room: string,
        action: string,
        args?: {
          key?: string;
          ref?: string;
          value?: string;
          id?: string;
          name?: string;
          index?: number;
          label?: string;
          before?: string;
        },
      ) => Promise<PanelResult | null>;
      onLoginNavigation?: (refresh: () => void) => () => void;
      watchActivity?: (room: string) => Promise<boolean>;
      switchDot?: (room: string, choice: DotChoice | null) => Promise<boolean>;
      read: (local?: boolean) => Promise<Snapshot>;
      prepare?: () => Promise<Snapshot>;
      recover?: () => boolean;
      view?: (action: "login" | "retry" | "close" | "hide") => Promise<{ state: string }>;
      computer?: (
        room: string,
        action: "frame" | "control" | "open" | "close",
      ) => Promise<
        { state: "preview"; src: string } | { state: "interactive" | "paused" | "viewer" } | null
      >;
      control?: (
        action:
          "silence" | "listen" | "hangup" | "call" | "attach" | "dictate" | "computer" | "draft",
        room: string,
      ) => Promise<{ state: string; speakerMuted?: boolean }>;
      react?: (room: string, id: string, emoji: string, remove: boolean) => Promise<boolean>;
      passwords?: (room: string, id: string, action: "settings" | "connect") => Promise<boolean>;
      transcript?: (room: string, id: string, index: number) => Promise<boolean>;
      preview?: (room: string, id: string, index: number) => Promise<string | null>;
      connect?: () => Promise<Snapshot>;
      send: (
        message: string,
        room: string,
        chrome?: boolean,
        files?: DotFile[],
        replyId?: string,
      ) => Promise<{ state: "busy" | "draft" | "not-sent" | "review" | "submitted" | "accepted" }>;
    };
  }
}

export function DotConversation() {
  useDotCompatibility();
  const gt = useGT();
  const full = useLocation({ select: (l) => l.pathname === "/dot" });
  const navigate = useNavigate();
  const back = useNavigateToMainApp();
  const [opened, setOpened] = useState(full);
  const [wasFull, setWasFull] = useState(full);
  if (full !== wasFull) {
    setWasFull(full);
    if (full) setOpened(true);
  }
  const visible = full || opened;
  const dotProvider = useDotProvider(visible);
  const panel = useDotPanel(full);
  const [workspace, setWorkspace] = useState<Section | null>(null);
  const [updates, setUpdates] = useState(false);
  const [showEnvironments, setShowEnvironments] = useState(false);
  const [targets, setTargets] = useState(new Map<string, EnvironmentId>());

  const [snapshot, setSnapshot] = useState<Snapshot>({ state: "loading" });
  const [drafts, setDrafts] = useState(new Map<string, string>());
  const room = snapshot.state === "ready" ? snapshot.room : "";
  const draftKey = snapshot.state === "ready" ? (snapshot.dotKey ?? room) : room;
  const draft = drafts.get(draftKey) ?? "";
  const [recording, setRecording] = useState(false);
  function setDraft(value: string | ((old: string) => string), owner = draftKey) {
    setDrafts((previous) => {
      const text = typeof value === "string" ? value : value(previous.get(owner) ?? "");
      const next = new Map(previous);
      if (text) next.set(owner, text);
      else next.delete(owner);
      return next;
    });
  }
  const [notice, setNotice] = useState("");
  const [blockedRoom, setBlockedRoom] = useState<string | null>(null);
  const [review, setReview] = useState(false);
  const [sending, setSending] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [computerRoom, setComputerRoom] = useState<string | null>(null);
  const activeComputer = useRef<string | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [reply, setReply] = useState<{
    room: string;
    id: string;
    author: string;
    text: string;
  } | null>(null);
  const [reacting, setReacting] = useState(false);
  const [reaction, setReaction] = useState<{
    room: string;
    id: string;
    emoji: string;
    remove: boolean;
  } | null>(null);
  const [sentReplies, setSentReplies] = useState<
    { room: string; id: string; target: NonNullable<DotMessage["replyTo"]> }[]
  >([]);
  const pending = useRef<LocalSend | null>(null);
  const [outbox, setOutbox] = useState<LocalSend[]>([]);
  const [sentFiles, setSentFiles] = useState<
    { room: string; id: string; files: DotAttachment[] }[]
  >([]);
  const nextId = useRef(0);
  const [files, setFiles] = useState<File[]>([]);
  const fileRoom = useRef("");
  function pickFiles(items: FileList) {
    if (
      snapshot.state !== "ready" ||
      !snapshot.uploads ||
      sending ||
      pending.current ||
      !items.length
    )
      return;
    const next = [...files, ...Array.from(items)];
    if (new Set(next.map((f) => f.name)).size !== next.length) {
      setNotice(gt`Choose files with distinct names.`);
      return;
    }
    if (
      next.length > (snapshot.chrome ? 5 : 10) ||
      next.some((f) => !f.size) ||
      next.reduce((sum, f) => sum + f.size, 0) > (snapshot.chrome ? 10 : 25) * 1024 * 1024
    ) {
      setNotice(
        snapshot.chrome
          ? gt`Choose up to five nonempty files totaling 10 MB.`
          : gt`Choose up to ten nonempty files totaling 25 MB.`,
      );
      return;
    }
    if (files.length && fileRoom.current !== snapshot.room) {
      setNotice(gt`Remove files from the previous conversation first.`);
      return;
    }
    fileRoom.current = snapshot.room;
    setFiles(next);
    setNotice("");
  }
  const feed = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [awayFrom, setAwayFrom] = useState<string | null>(null);
  const bridge = window.dotChat;
  const { name } = useDotIdentity();
  const direct = !!bridge?.view;
  const connectionRevision = useRef(0);
  function releaseComposer(request: LocalSend) {
    if (pending.current !== request) return;
    pending.current = null;
    setReview(false);
    setFiles([]);
    setReply(null);
    setDraft((old) => (old === request.message.text ? "" : old), request.draftKey ?? request.room);
    setNotice("");
    setSending(false);
  }

  const confirmDelivery = useEffectEvent((value: Snapshot) => {
    if (value.state !== "ready" || !outbox.length) return;
    const { outbox: remaining, settled } = reconcileDotMessages(value.room, value.messages, outbox);
    // Dot can omit the reference when a reply follows the original immediately.
    const replies = outbox.flatMap(({ message, room }) => {
      const echo = settled.get(message.id);
      return echo && echo.delivery !== "issue" && message.replyTo
        ? [{ room, id: echo.id, target: message.replyTo }]
        : [];
    });
    if (replies.length)
      setSentReplies((older) =>
        [...replies, ...older.filter((entry) => entry.room === value.room)].slice(0, 150),
      );
    // ChatGPT can replace the upload with a generic image label. Keep the
    // original names and recent local previews only in this session.
    const confirmed = outbox.flatMap(({ message, room }) => {
      const echo = settled.get(message.id);
      return echo && message.attachments?.length && echo.delivery !== "issue"
        ? [{ room, id: echo.id, files: message.attachments }]
        : [];
    });
    if (confirmed.length)
      setSentFiles((older) => {
        let bytes = 0;
        return [...confirmed.toReversed(), ...older.filter((entry) => entry.room === value.room)]
          .slice(0, 150)
          .map((entry) => ({
            ...entry,
            files: entry.files.map((file) => {
              bytes += file.local?.size ?? 0;
              return bytes <= 20 * 1024 * 1024 ? file : { name: file.name, image: !!file.image };
            }),
          }));
      });
    if (remaining.length !== outbox.length) setOutbox(remaining);
    const request = pending.current;
    if (!request) return;
    const echo = settled.get(request.message.id);
    if (echo?.delivery === "issue") {
      pending.current = null;
      setSending(false);
      setReview(true);
      setNotice(gt`Check the message before sending it again. Your draft is still here.`);
    } else if (echo) releaseComposer(request);
  });

  // Only prewarm sessions that have already connected on this device.
  const primaryId = usePrimaryEnvironmentId();
  const prepareOnStart = useRef(true);
  const [reconnecting, setReconnecting] = useState(false);
  async function reconnect() {
    connectionRevision.current++;
    setReconnecting(true);
    setSnapshot({ state: "loading" });
    try {
      await bridge?.view?.("retry");
    } catch {
      setSnapshot({ state: "error" });
    } finally {
      setReconnecting(false);
    }
  }
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Own the desktop session startup timer and the visible transcript polling lifecycle.
  useEffect(() => {
    if (!visible && direct && !primaryId && bridge?.prepare) return;
    if (!visible && direct && bridge?.prepare && prepareOnStart.current) {
      let cancelled = false;
      const prepare = setTimeout(() => {
        prepareOnStart.current = false;
        void bridge
          .prepare?.()
          .then((value) => {
            if (cancelled || !bridge.switchDot || value.state !== "ready") return;
            updateDotProfile(value);
            updateDotDirectory(value);
            setSnapshot({ ...value, refreshing: true });
          })
          .catch(() => {});
      }, 0);
      return () => {
        cancelled = true;
        clearTimeout(prepare);
      };
    }
    prepareOnStart.current = false;
    if (!visible || !bridge || reconnecting) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    let readNumber = 0;
    let failures = 0;
    let nextRetry = 0;
    let reading = false;
    function wake() {
      if (!active || reading) return;
      clearTimeout(timer);
      nextRetry = 0;
      void refresh();
    }
    let unsubscribe: (() => void) | undefined;
    const started = performance.now();
    async function refresh() {
      unsubscribe?.();
      unsubscribe = undefined;
      const currentRead = ++readNumber;
      const revision = connectionRevision.current;
      reading = true;
      const value =
        navigator.onLine === false
          ? { state: "offline" as const }
          : await bridge!.read(direct).catch(() => ({ state: "error" }) as const);
      reading = false;
      if (!active) return;
      if (revision !== connectionRevision.current) {
        timer = setTimeout(refresh, 300);
        return;
      }
      if (
        (value.state === "error" || value.state === "stalled") &&
        !sending &&
        !pending.current &&
        Date.now() >= nextRetry
      ) {
        nextRetry = Date.now() + Math.min(60000, 2000 * 2 ** failures++);
        bridge?.recover?.();
      }
      if (value.state === "ready") {
        failures = nextRetry = 0;
        updateDotProfile(value);
        updateDotDirectory(bridge?.switchDot ? value : undefined);
      } else if (!["loading", "offline", "error"].includes(value.state)) {
        requestDot(null);
        updateDotDirectory();
        if (value.state === "login" || value.state === "google") clearDotProfile();
      }
      // Only a live computer-use indicator can raise the player. A dismissal
      // lasts through repeated reads of the same activity.
      if (direct && value.state === "ready" && !value.refreshing && !sending) {
        const usingComputer =
          value.activity?.kind === "working" &&
          /^(?:using|controlling|opening|working on) (?:the |a |my |your |its |cloud )*(?:computer|browser)\b/i.test(
            value.activity.label ?? "",
          );
        if (usingComputer && activeComputer.current !== value.room && bridge?.computer)
          setComputerRoom(value.room);
        activeComputer.current = usingComputer ? value.room : null;
      }
      confirmDelivery(value);
      setSnapshot((previous) => {
        if (
          direct &&
          ["loading", "offline", "error"].includes(value.state) &&
          previous.state === "ready"
        ) {
          return previous.refreshing ? previous : { ...previous, refreshing: true };
        }
        return JSON.stringify(previous) === JSON.stringify(value) ? previous : value;
      });
      // Check rapidly only while opening. Back off while waiting for a slow
      // network, and leave the steady-state transcript cadence unchanged.
      const opening =
        direct &&
        (value.state === "loading" ||
          (value.state === "ready" &&
            !value.messages.length &&
            performance.now() - started < 3500));
      if (!opening) attempts = 0;
      const delay = opening
        ? Math.min(750, 100 + 75 * attempts++)
        : value.state === "ready"
          ? sending
            ? 350
            : 1500
          : 2500;
      timer = setTimeout(refresh, delay);
      if (value.state === "login" || value.state === "google") {
        unsubscribe = bridge?.onLoginNavigation?.(() => {
          clearTimeout(timer);
          timer = setTimeout(refresh, 0);
        });
      }
      if (direct && value.state === "ready" && !value.calling && bridge?.watchActivity) {
        // Let the normal timer handle missing/expired observers. A stale
        // callback from before a route or account change cannot restart it.
        void bridge
          .watchActivity(value.room)
          .then((changed) => {
            if (
              !active ||
              !changed ||
              currentRead !== readNumber ||
              revision !== connectionRevision.current
            )
              return;
            clearTimeout(timer);
            timer = setTimeout(refresh, 75);
          })
          .catch(() => {});
      }
    }
    const events = ["online", "offline", "pageshow", "focus"];
    // Refresh after the browser resumes even if the OS skipped its online event.
    events.forEach((event) => window.addEventListener(event, wake));
    document.addEventListener("visibilitychange", wake);
    void refresh();
    return () => {
      events.forEach((event) => window.removeEventListener(event, wake));
      document.removeEventListener("visibilitychange", wake);
      active = false;
      unsubscribe?.();
      clearTimeout(timer);
    };
  }, [visible, bridge, direct, sending, reconnecting, primaryId]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Reset scroll and unread position before painting a different Dot.
  useLayoutEffect(() => {
    const el = feed.current;
    if (!visible || !el || !el.firstElementChild) return;
    follow.current = true;
    setAwayFrom(null);
    el.scrollTop = el.scrollHeight;
    return observeResize([el, el.firstElementChild], () => {
      if (follow.current) el.scrollTop = el.scrollHeight;
    });
  }, [visible, draftKey]);

  async function control(action: "silence" | "listen" | "attach" | "call" | "dictate" | "hangup") {
    if (!bridge || snapshot.state !== "ready" || connecting || sending || recording) return;
    if (direct && bridge.control) {
      setConnecting(true);
      connectionRevision.current++;
      try {
        const result = await bridge.control(action, snapshot.room);
        if (action === "listen" || action === "silence") {
          const muted = result.state === "muted";
          if (muted || result.state === "audible")
            setSnapshot({ ...snapshot, speakerMuted: muted });
          setNotice(
            result.state === (action === "silence" ? "muted" : "audible")
              ? ""
              : gt`Couldn’t change speaker audio. Open call controls to check the output.`,
          );
        } else if (result.state === "opened" || result.state === "ended") {
          setSnapshot({
            ...snapshot,
            calling: result.state === "opened",
            callStarted: undefined,
            speakerMuted: result.speakerMuted,
          });
          setNotice("");
        } else setNotice(gt`The voice call couldn’t start. Check microphone access and try again.`);
      } catch {
        setNotice(gt`Couldn’t change the call. Close Dot to end microphone access.`);
      } finally {
        connectionRevision.current++;
        setConnecting(false);
      }
      return;
    }
  }
  function optimistic(message: DotMessage, change: typeof reaction): DotMessage {
    if (!change || change.room !== room || message.id !== change.id) return message;
    const { ownReaction, ...rest } = message;
    const reactions = [...(message.reactions ?? [])];
    const index = ownReaction ? reactions.indexOf(ownReaction) : -1;
    if (index >= 0) reactions.splice(index, 1);
    if (!change.remove) reactions.push(change.emoji);
    return { ...rest, reactions, ...(!change.remove && { ownReaction: change.emoji }) };
  }
  async function react(message: DotMessage, emoji: string) {
    if (!direct || !bridge?.react || sending || reacting || snapshot.state !== "ready") return;
    const change = { room, id: message.id, emoji, remove: message.ownReaction === emoji };
    setReaction(change);
    setReacting(true);
    setNotice("");
    try {
      const changed = await bridge
        .react(snapshot.room, message.id, emoji, message.ownReaction === emoji)
        .catch(() => false);
      if (changed) {
        setSnapshot((old) =>
          old.state === "ready" && old.room === room
            ? { ...old, messages: old.messages.map((m) => optimistic(m, change)) }
            : old,
        );
      } else
        setNotice(
          gt`ChatGPT couldn’t confirm that reaction. Check the message before trying again.`,
        );
    } finally {
      setReaction(null);
      setReacting(false);
    }
  }
  async function send(text: string) {
    if (
      !bridge ||
      snapshot.state !== "ready" ||
      recording ||
      snapshot.refreshing ||
      (!text.trim() && !files.length) ||
      sending ||
      pending.current ||
      connecting
    )
      return;
    if (files.length && (fileRoom.current !== snapshot.room || !snapshot.uploads)) {
      setNotice(gt`The conversation changed. Remove the files and select them again.`);
      return;
    }
    if (
      reply &&
      (!direct ||
        reply.room !== snapshot.room ||
        !snapshot.messages.some((m) => m.id === reply.id && m.canReply))
    ) {
      setNotice(
        gt`The original message is unavailable. Cancel the reply or choose another message.`,
      );
      return;
    }
    const request: LocalSend = {
      draftKey,
      room: snapshot.room,
      message: {
        id: "t3-local-" + ++nextId.current,
        text,
        self: true,
        ...(reply && { replyTo: { id: reply.id, text: reply.text } }),
        attachment: files.length > 0,
        ...(files.length && {
          attachments: files.map((file) => ({
            name: file.name,
            ...(/^image\/(png|jpeg|gif|webp|avif|bmp)$/i.test(file.type) && {
              local: file,
              image: true,
            }),
          })),
        }),
        delivery: "pending",
      },
      before: new Set(snapshot.messages.map((m) => m.id)),
    };
    setBlockedRoom(null);
    pending.current = request;
    setOutbox((previous) => [...previous.slice(-149), request]);
    const removePlaceholder = () =>
      setOutbox((previous) => previous.filter((item) => item.message.id !== request.message.id));
    setSending(true);
    follow.current = true;
    setAwayFrom(null);
    setNotice("");
    let encoded: DotFile[];
    try {
      encoded = files.length ? await Promise.all(files.map(encodeFile)) : [];
    } catch {
      removePlaceholder();
      setNotice(gt`Couldn’t read these files. Select them again.`);
      pending.current = null;
      setSending(false);
      return;
    }
    const result = await (
      reply
        ? bridge.send(text, snapshot.room, false, encoded, reply.id)
        : encoded.length
          ? bridge.send(text, snapshot.room, !!snapshot.chrome, encoded)
          : snapshot.chrome
            ? bridge.send(text, snapshot.room, true)
            : bridge.send(text, snapshot.room)
    ).catch(() => ({ state: "review" }));
    if (pending.current !== request) return;
    if (result.state === "accepted") {
      setOutbox((previous) =>
        previous.map((item) =>
          item.message.id === request.message.id
            ? { ...item, message: { ...item.message, delivery: "accepted" } }
            : item,
        ),
      );
      releaseComposer(request);
      return;
    }
    if (result.state === "not-sent" || result.state === "draft" || result.state === "busy") {
      // The bridge stopped before clicking Send. There is no delivery to
      // confirm, and displaying a failed outgoing bubble would be misleading.
      removePlaceholder();
      pending.current = null;
      setSending(false);
      if (result.state !== "busy" && direct) setBlockedRoom(snapshot.room);
      setNotice(
        result.state === "draft"
          ? gt`Not sent. ChatGPT already has an unfinished draft.`
          : result.state === "not-sent"
            ? gt`Not sent. ChatGPT couldn’t prepare the message. Your draft is still here.`
            : reply
              ? gt`ChatGPT couldn’t start that reply. Your draft is still here.`
              : gt`Dot is busy or has an unsent draft. Your message is still here.`,
      );
      return;
    }
    function uncertain() {
      if (pending.current !== request) return;
      // Keep matching late echoes, but show just the editable draft while
      // delivery is uncertain. Never retry a click automatically.
      setOutbox((previous) =>
        previous.map((item) =>
          item.message.id === request.message.id ? { ...item, awaitingReview: true } : item,
        ),
      );
      setSending(false);
      setReview(true);
      setNotice(gt`Delivery is uncertain. Check the conversation before sending again.`);
    }
    if (result.state === "submitted") setTimeout(uncertain, 12000);
    else uncertain();
  }
  useDotInbox(snapshot, visible, direct, () => void navigate({ to: "/dot" }));
  useWindowDraft(
    snapshot,
    draft,
    reply?.id,
    sending || review || !!files.length,
    (text, target) => {
      if (snapshot.state !== "ready" || draft || files.length || reply) return;
      if (target)
        setReply({
          id: target.id,
          room: snapshot.room,
          author: target.self ? gt`You` : name || "Dot",
          text: target.text,
        });
      setDraft(text);
    },
  );
  const ready = snapshot.state === "ready" && !snapshot.refreshing;
  const activity = ready && !snapshot.calling ? snapshot.activity : null;
  const activityText = activity?.kind === "typing" ? gt`Typing` : activity?.label || gt`Working`;
  const [customizing, setCustomizing] = useState(false);
  async function customizeDot() {
    if (!bridge?.tools || customizing) return;
    setCustomizing(true);
    setNotice("");
    const result = await bridge.tools(room, "customize").catch(() => null);
    setCustomizing(false);
    if (result?.state !== "opened" && result?.state !== "profile")
      setNotice(gt`Couldn’t open this Dot’s profile. Try again when the Dot is ready.`);
  }
  async function chooseDot(choice: DotChoice | null) {
    if (!bridge?.switchDot || !ready || reconnecting || customizing) return;
    if (
      (draft && (!snapshot.dotKey || !choice)) ||
      recording ||
      files.length ||
      reply ||
      snapshot.hasDraft ||
      snapshot.reviewingDraft ||
      snapshot.calling ||
      sending ||
      reacting ||
      review ||
      connecting ||
      pending.current ||
      computerRoom
    ) {
      setNotice(gt`Finish your current message, call or computer session before switching Dots.`);
      return;
    }
    connectionRevision.current++;
    setReconnecting(true);
    const changed = await bridge.switchDot(room, choice).catch(() => false);
    if (changed) {
      clearDotProfile();
      setSnapshot({ state: "loading" });
      setNotice("");
      setWorkspace(null);
      setShowEnvironments(false);
    } else setNotice(gt`Couldn’t switch Dots. Check ChatGPT for an unfinished draft.`);
    setReconnecting(false);
  }
  const requested = useRequestedDot();
  const openRequested = useEffectEvent((choice: DotChoice) => {
    requestDot(null);
    if (snapshot.state !== "ready" || snapshot.dotPath === choice.path) return;
    if (!snapshot.dots?.some((dot) => dot.path === choice.path && dot.name === choice.name)) {
      setNotice(gt`This Dot is no longer available. Choose another Dot.`);
      return;
    }
    void chooseDot(choice);
  });
  useEffect(() => {
    if (visible && ready && requested && !reconnecting) openRequested(requested);
  }, [visible, ready, requested, reconnecting]);
  if (!visible) return <DotPalette />;
  const targetKey = snapshot.state === "ready" ? (snapshot.dotKey ?? room) : room;
  const computerOpen = !!room && direct && computerRoom === room;
  const savedDraft =
    direct &&
    ready &&
    !sending &&
    !review &&
    !snapshot.calling &&
    !snapshot.reviewingDraft &&
    snapshot.hasDraft;
  const passwords = direct ? bridge?.passwords : undefined;
  const messages =
    snapshot.state === "ready"
      ? reconcileDotMessages(snapshot.room, snapshot.messages, outbox).rows.map((message) => {
          message = optimistic(message, reaction);
          // Older releases embedded routing codes in the shared chat.
          if (!message.self) {
            const prefix = /^\[T3-(?:[a-f0-9]{10}|[a-f0-9-]{36})\]\s*/;
            if (!prefix.test(message.text)) return message;
            const strip = (parts: DotPart[]): DotPart[] => parts.map((part, i) =>
              i ? part : typeof part === "string"
                ? part.replace(prefix, "")
                : { ...part, children: strip(part.children) },
            );
            return { ...message, text: message.text.replace(prefix, ""), ...(message.parts && { parts: strip(message.parts) }) };
          }
          const clean = message.text
            .replace(/^\[T3-([a-f0-9-]{36})\] Thread [a-f0-9-]{36}\. Begin your reply with \[T3-\1\] exactly\. Use only permissions already granted for this thread\.\s*/, "")
            .replace(/\n\nStart your reply with \[T3-[a-f0-9]{10}\]\.$/, "");
          const contextNote = "\n\nUse Context.md for background and reply format.";
          if (message.attachments?.some((file) => file.name === "Context.md") &&
              clean.endsWith(contextNote)) {
            message = { ...message, text: clean.slice(0, -contextNote.length) };
          } else if (clean !== message.text) message = { ...message, text: clean };
          const quote =
            !message.replyTo &&
            sentReplies.find((entry) => entry.room === room && entry.id === message.id);
          if (quote) message = { ...message, replyTo: quote.target };
          if (!message.attachment) return message;
          const sent = sentFiles.find((entry) => entry.room === room && entry.id === message.id);
          return sent ? { ...message, attachments: sent.files } : message;
        })
      : [];

  const anchor = awayFrom === null ? -1 : messages.findIndex((m) => m.id === awayFrom);
  const newer = anchor < 0 ? 0 : messages.slice(anchor + 1).filter((m) => !m.self).length;

  return (
    <section
      aria-label={gt`ChatGPT Dot conversation`}
      data-view={full ? "thread" : "sidebar"}
      ref={panel.ref}
      style={panel.style}
      className={
        full
          ? "@container/dot flex min-w-0 flex-1 flex-col h-dvh bg-background"
          : "@container/dot relative flex h-dvh w-[var(--resizable-width)] min-w-0 shrink-0 flex-col border-l bg-background max-md:fixed max-md:inset-x-2 max-md:bottom-2 max-md:z-40 max-md:h-[48dvh] max-md:w-auto max-md:rounded-xl max-md:border max-md:shadow-xl"
      }
    >
      <DotPalette />
      {workspace && ready && bridge?.tools && (
        <Suspense fallback={null}>
          <DotWorkspace
            key={room}
            room={room}
            rows={messages}
            initial={workspace}
            draft={draft}
            schedule={() => {
              setWorkspace(null);
              if (!draft) setDraft("Schedule this task: ");
              else
                setNotice(
                  "Your draft is still here. Ask your Dot to schedule it and include a time.",
                );
            }}
            call={() => {
              setWorkspace(null);
              void control("call");
            }}
            computer={() => {
              setWorkspace(null);
              setComputerRoom(room);
            }}
            activity={activity ? activityText : undefined}
            close={() => setWorkspace(null)}
            environments={() => {
              setWorkspace(null);
              setShowEnvironments(true);
            }}
          />
        </Suspense>
      )}
      {updates && <DotUpdates refresh onClose={() => setUpdates(false)} />}
      {showEnvironments && (
        <Suspense fallback={null}>
          <DotEnvironments
            key={room}
            dotName={snapshot.name}
            selected={targets.get(targetKey) ?? null}
            select={(id) => setTargets((prev) => new Map(prev).set(targetKey, id))}
            onClose={() => setShowEnvironments(false)}
            draft={draft}
            canDraft={
              ready &&
              !snapshot.calling &&
              !snapshot.reviewingDraft &&
              !snapshot.hasDraft &&
              !reply &&
              !files.length &&
              !sending &&
              !connecting &&
              !review &&
              !reacting &&
              blockedRoom !== room
            }
            insert={(text) => {
              setDraft(text);
              setShowEnvironments(false);
              requestAnimationFrame(() => {
                textarea.current?.focus({ preventScroll: true });
                textarea.current?.setSelectionRange(text.length, text.length);
              });
            }}
          />
        </Suspense>
      )}
      {!full && (
        <RightPanelResizeHandle
          className="-left-1.5 w-2 max-md:hidden [-webkit-app-region:no-drag] [&>span]:left-1.5"
          handlers={panel.handlers}
          label={gt`Resize Dot panel`}
          tabIndex={0}
          aria-valuenow={panel.width}
          aria-valuemin={panel.minWidth}
          aria-valuemax={panel.maxWidth}
          onKeyDown={(event) => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const delta = event.shiftKey ? 64 : 16;
            switch (event.key) {
              case "ArrowLeft":
                panel.setWidth(panel.width + delta);
                break;
              case "ArrowRight":
                panel.setWidth(panel.width - delta);
                break;
              case "Home":
                panel.setWidth(panel.minWidth);
                break;
              case "End":
                panel.setWidth(panel.maxWidth);
                break;
              default:
                return;
            }
            event.preventDefault();
            event.stopPropagation();
          }}
        />
      )}
      <WorkspacePageHeader
        electron={isElectron}
        className={
          full ? "gap-2 border-b border-border/50" : "gap-1 border-b border-border/50 pl-3! pr-2"
        }
      >
        {full && <SidebarTrigger />}
        <div className="ml-auto flex shrink-0 items-center gap-0.5 text-muted-foreground [-webkit-app-region:no-drag]">
          {direct && ready && bridge?.control && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={computerOpen ? gt`Close Dot computer` : gt`Open Dot computer`}
              aria-pressed={computerOpen}
              title={computerOpen ? gt`Close Dot computer` : gt`Open Dot computer`}
              disabled={!computerOpen && (sending || connecting)}
              onClick={() => setComputerRoom(computerOpen ? null : room)}
            >
              <Monitor />
            </Button>
          )}
          {direct && (
            <Menu>
              <MenuTrigger
                render={<Button variant="ghost" size="icon-sm" />}
                aria-label={gt`Dot options`}
                title={gt`Dot options`}
              >
                <Ellipsis />
              </MenuTrigger>
              <MenuPopup align="end" width="content">
                {ready &&
                  direct &&
                  bridge?.tools &&
                  (snapshot.calling ? (
                    <MenuItem onClick={() => void bridge.tools?.(room, "callPanel")}>
                      Show call controls
                    </MenuItem>
                  ) : (
                    (["Activity", "Scheduled", "Search", "Files", "Dot settings"] as const).map(
                      (tab) => (
                        <MenuItem key={tab} onClick={() => setWorkspace(tab)}>
                          {tab}
                        </MenuItem>
                      ),
                    )
                  ))}
                {ready && isElectron && primaryId && (
                  <DotProviderItem environmentId={primaryId} install={dotProvider} notify={setNotice} />
                )}
                <MenuItem onClick={() => setUpdates(true)}>
                  <T>Check for T3DotCode updates</T>
                </MenuItem>
                <MenuItem onClick={() => setShowEnvironments(true)}>
                  <T>T3 environments</T>
                </MenuItem>
                {direct && (
                  <MenuItem
                    disabled={sending || connecting || snapshot.calling}
                    onClick={reconnect}
                  >
                    <T>Reconnect</T>
                  </MenuItem>
                )}
              </MenuPopup>
            </Menu>
          )}
          {direct && <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />}
          {full ? (
            <Button
              variant="ghost"
              size="icon-sm"
              title={gt`Move to sidebar`}
              aria-label={gt`Move to sidebar`}
              onClick={() => void back()}
            >
              <PanelRightOpen />
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="icon-sm"
              title={gt`Open as thread`}
              aria-label={gt`Open as thread`}
              onClick={() => void navigate({ to: "/dot" })}
            >
              <Maximize2 />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            title={gt`Close Dot`}
            aria-label={gt`Close Dot`}
            onClick={() => {
              if (direct) {
                void bridge?.view?.("hide").catch(() => {});
                setSnapshot((previous) =>
                  previous.state === "ready" && !previous.calling
                    ? { ...previous, refreshing: true }
                    : { state: "loading" },
                );
              }
              setComputerRoom(null);
              requestDot(null);
              setOpened(false);
              if (full) void back();
            }}
          >
            <X />
          </Button>
        </div>
      </WorkspacePageHeader>
      {snapshot.state === "ready" && snapshot.calling && (
        <div
          role="group"
          aria-label={gt`Voice call`}
          className="flex shrink-0 items-center gap-1 border-b border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-sm"
        >
          <Phone className="mr-1 size-4 shrink-0 text-emerald-500" />
          <span role="status" className="truncate font-medium">
            {snapshot.refreshing
              ? gt`Reconnecting…`
              : snapshot.callStarted
                ? gt`In call`
                : gt`Connecting…`}
          </span>
          {snapshot.callStarted && <CallDuration start={snapshot.callStarted} />}
          <div className="flex-1" />
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={connecting || !!snapshot.refreshing}
            title={snapshot.speakerMuted ? gt`Unmute speaker` : gt`Mute speaker`}
            aria-label={snapshot.speakerMuted ? gt`Unmute speaker` : gt`Mute speaker`}
            onClick={() => void control(snapshot.speakerMuted ? "listen" : "silence")}
          >
            {snapshot.speakerMuted ? <VolumeX className="text-amber-500" /> : <Volume2 />}
          </Button>
          {bridge?.tools && (
            <Button
              variant="ghost"
              size="icon-sm"
              title={gt`Show call controls`}
              aria-label={gt`Show call controls`}
              onClick={() => void bridge.tools?.(room, "callPanel")}
            >
              <SlidersHorizontal />
            </Button>
          )}
          <Button
            variant="destructive"
            size="icon-sm-pill"
            disabled={connecting}
            title={gt`End call`}
            aria-label={gt`End call`}
            onClick={() => void control("hangup")}
          >
            <PhoneOff />
          </Button>
        </div>
      )}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {snapshot.state === "ready" && (
          <div className="flex shrink-0 flex-col items-center px-4 pt-1 pb-2 @min-[480px]/dot:pt-3 [@media(max-height:520px)]:flex-row [@media(max-height:520px)]:justify-center [@media(max-height:520px)]:gap-2">
            {direct && bridge?.tools ? (
              <button
                type="button"
                className="rounded-full focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Open Dot activity"
                title="Activity"
                onClick={() => setWorkspace("Activity")}
              >
                <DotPortrait />
              </button>
            ) : (
              <DotPortrait />
            )}
            <h1 className="max-w-full truncate text-sm font-semibold">
              {ready && bridge?.switchDot ? (
                <Menu>
                  <MenuTrigger
                    aria-label={gt`Switch Dot`}
                    aria-busy={customizing}
                    title={gt`Switch Dot`}
                    className="flex max-w-full items-center gap-0.5 rounded-full border border-border/60 py-1 pl-2.5 pr-1.5 hover:bg-accent"
                  >
                    <span className="truncate">{snapshot.name || name || gt`ChatGPT Dot`}</span>
                    {customizing ? (
                      <LoaderCircle className="size-3.5 shrink-0 motion-safe:animate-spin" />
                    ) : (
                      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                  </MenuTrigger>
                  <MenuPopup align="center" width="content">
                    {direct && bridge.tools && (
                      <MenuItem
                        disabled={
                          customizing ||
                          sending ||
                          connecting ||
                          recording ||
                          snapshot.calling ||
                          !!computerRoom
                        }
                        onClick={() => void customizeDot()}
                      >
                        <T>Customize Dot</T>
                      </MenuItem>
                    )}
                    {snapshot.dots?.map((dot) => (
                      <MenuItem key={dot.path} onClick={() => void chooseDot(dot)}>
                        <DotChoiceLabel dot={dot} />
                      </MenuItem>
                    ))}
                    <MenuItem onClick={() => void chooseDot(null)}>
                      <T>Choose in ChatGPT</T>
                    </MenuItem>
                  </MenuPopup>
                </Menu>
              ) : (
                name || gt`ChatGPT Dot`
              )}
            </h1>
          </div>
        )}
        <div
          ref={feed}
          inert={!!snapshot.refreshing}
          role="log"
          aria-label={gt`Dot messages`}
          onScroll={(e) => {
            const t = e.currentTarget;
            follow.current = t.scrollHeight - t.scrollTop - t.clientHeight < 80;
            const last = messages.at(-1)?.id;
            if (follow.current) setAwayFrom(null);
            else if (last) setAwayFrom((old) => old ?? last);
          }}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 @min-[480px]/dot:px-5 scrollbar-gutter-both"
        >
          <div className="mx-auto flex min-h-full w-full max-w-(--chat-content-max-width) flex-col gap-4 pt-3 pb-4">
            {snapshot.state === "ready" ? (
              messages.length ? (
                messages.map((m, rowIndex) => {
                  const previous = messages[rowIndex - 1];
                  const divider = startsGroup(m, previous);
                  const grouped =
                    !divider &&
                    previous?.self === m.self &&
                    !previous.request &&
                    !m.request &&
                    !m.replyTo &&
                    !previous.receipt &&
                    !m.reactions?.length;
                  return (
                    <Fragment key={m.id}>
                      {divider && <DotTimestamp message={m} />}
                      <div
                        data-dot-message-id={m.id}
                        className={
                          m.self
                            ? "flex w-full min-w-0 flex-col items-end self-end" +
                              (grouped ? " -mt-3" : "")
                            : "w-full min-w-0 max-w-full self-start" + (grouped ? " -mt-2" : "")
                        }
                      >
                        <div
                          className={
                            m.self
                              ? "group/dot flex w-full flex-row-reverse flex-wrap items-start gap-x-1"
                              : "group/dot flex w-full flex-wrap items-start gap-x-1"
                          }
                        >
                          <div
                            className={
                              m.self
                                ? "relative min-w-0 max-w-[94%] @min-[480px]/dot:max-w-[82%]"
                                : "relative min-w-0 max-w-full"
                            }
                          >
                            {m.replyTo && (
                              <div
                                data-slot="dot-quote"
                                className="mb-1 flex min-w-0 max-w-full items-center gap-1 text-xs text-muted-foreground"
                              >
                                <Reply className="size-3 shrink-0" />
                                <span className="truncate">
                                  {messages.find((other) => other.id === m.replyTo?.id)?.text ||
                                    m.replyTo.text ||
                                    gt`Attachment`}
                                </span>
                              </div>
                            )}
                            {m.reactions?.length ? (
                              <div
                                data-slot="dot-reactions"
                                role="group"
                                aria-label={gt`Reactions`}
                                className={
                                  m.self && m.reactions.length === 1
                                    ? "absolute -top-3 -left-2.5 z-10"
                                    : "relative z-10 mb-1 flex flex-wrap gap-1"
                                }
                              >
                                <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-muted px-1 text-sm leading-none ring-2 ring-background">
                                  {m.reactions.join(" ")}
                                </span>
                              </div>
                            ) : null}
                            <div
                              data-user-message-bubble={m.self ? "" : undefined}
                              className={
                                m.calls?.length
                                  ? "flex min-w-0 max-w-full flex-col gap-2"
                                  : m.self
                                    ? "rounded-2xl bg-message px-3 py-2 text-message-foreground"
                                    : undefined
                              }
                            >
                              <span className="sr-only">{m.self ? gt`You` : name || gt`Dot`}</span>
                              {m.review && direct && bridge?.tools && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={sending || !ready}
                                  onClick={async () => {
                                    const result = await bridge
                                      .tools?.(room, "review", { id: m.id })
                                      .catch(() => null);
                                    if (!result)
                                      setNotice("Couldn’t open that request. Check Activity.");
                                  }}
                                >
                                  Review in ChatGPT · {m.review}
                                </Button>
                              )}
                              {!!m.attachments?.length && (
                                <div className="flex max-w-full flex-wrap gap-2 not-last:mb-1">
                                  {m.attachments.map((file, index) => (
                                    <DotAttachmentCard
                                      key={JSON.stringify([
                                        room,
                                        m.id,
                                        index,
                                        file.name,
                                        file.image,
                                      ])}
                                      file={file}
                                      id={m.id}
                                      index={index}
                                      room={room}
                                    />
                                  ))}
                                </div>
                              )}
                              {m.request ? (
                                <DotApproval
                                  key={m.request.key}
                                  suggested={
                                    messages
                                      .slice(0, rowIndex)
                                      .findLast((r) => r.self && !r.delivery)?.text
                                  }
                                  room={room}
                                  message={m}
                                  disabled={sending || !ready || !direct}
                                />
                              ) : m.calls?.length ? (
                                m.calls.map((call, index) => (
                                  <DotCallCard
                                    key={JSON.stringify([room, m.id, index, call.label])}
                                    call={call}
                                    open={
                                      direct && bridge?.transcript && ready
                                        ? () => bridge.transcript!(room, m.id, index)
                                        : undefined
                                    }
                                  />
                                ))
                              ) : !m.self && m.parts?.length ? (
                                <DotReply
                                  parts={m.parts}
                                  openPasswords={
                                    passwords
                                      ? (action) => passwords(room, m.id, action)
                                      : undefined
                                  }
                                />
                              ) : (
                                (m.text || (m.attachment && !m.attachments?.length)) && (
                                  <div className="select-text whitespace-pre-wrap break-words text-sm leading-relaxed [overflow-wrap:anywhere]">
                                    <DotMessageText message={m} />
                                  </div>
                                )
                              )}
                              {m.delivery && (
                                <div role="status" className="mt-1 text-right text-xs opacity-75">
                                  {m.delivery === "issue"
                                    ? gt`ChatGPT couldn’t confirm this message.`
                                    : m.delivery === "pending"
                                      ? gt`Sending…`
                                      : gt`Submitted to ChatGPT`}
                                </div>
                              )}
                            </div>
                          </div>
                          {direct &&
                            (m.canReply || (bridge?.react && m.canReact)) &&
                            !m.delivery && (
                              <DotMessageActions
                                message={m}
                                disabled={
                                  !ready ||
                                  sending ||
                                  connecting ||
                                  review ||
                                  reacting ||
                                  !!snapshot.calling
                                }
                                onReact={(emoji) => void react(m, emoji)}
                                onReply={() => {
                                  setReply({
                                    room,
                                    id: m.id,
                                    author: m.self ? gt`You` : name || gt`Dot`,
                                    text: (
                                      m.text ||
                                      m.attachments?.map((file) => file.name).join(", ") ||
                                      gt`Attachment`
                                    )
                                      .replace(/\s+/g, " ")
                                      .trim()
                                      .slice(0, 240),
                                  });
                                  setNotice("");
                                  textarea.current?.focus({ preventScroll: true });
                                }}
                              />
                            )}
                        </div>
                        {m.self && !m.delivery && m.receipt && (
                          <div
                            data-slot="dot-receipt"
                            className="mt-1.5 pr-2 text-right text-xs text-muted-foreground"
                          >
                            {m.receipt}
                          </div>
                        )}
                      </div>
                    </Fragment>
                  );
                })
              ) : (
                <div className="m-auto flex flex-col items-center gap-3 text-sm text-muted-foreground">
                  <T>No messages loaded yet.</T>
                </div>
              )
            ) : (
              <div className="m-auto flex max-w-sm flex-col items-center gap-4 text-center">
                <DotIcon className="size-14" />
                {direct ? (
                  <>
                    <h2 className="text-lg font-semibold">{name || gt`Dot`}</h2>
                    {snapshot.state === "loading" ? (
                      <p role="status" className="text-sm text-muted-foreground">
                        <T>Loading messages…</T>
                      </p>
                    ) : snapshot.state === "login" ? (
                      <Button disabled={connecting} onClick={() => void bridge?.view?.("login")}>
                        <T>Sign in to ChatGPT</T>
                      </Button>
                    ) : (
                      <>
                        <p className="text-sm text-muted-foreground">
                          {snapshot.state === "google"
                            ? gt`Google may block embedded sign-in. Try your ChatGPT email and password.`
                            : snapshot.state === "stalled"
                              ? gt`ChatGPT is taking longer than usual. Open the sign-in window to check verification.`
                              : gt`Couldn’t load the conversation.`}
                        </p>
                        {(snapshot.state === "stalled" || snapshot.state === "google") && (
                          <Button onClick={() => void bridge?.view?.("login")}>
                            <T>Check sign-in</T>
                          </Button>
                        )}
                        <Button onClick={reconnect}>
                          <T>Retry</T>
                        </Button>
                      </>
                    )}
                  </>
                ) : (
                  <p>
                    <T>Open this frontend in the T3 Code desktop app to use Dot.</T>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
        {awayFrom !== null && ready && !computerOpen && (
          <Button
            size="xs-pill"
            variant="outline"
            className="my-1.5 shrink-0 self-center gap-1"
            onClick={() => {
              const el = feed.current;
              el?.scrollTo({
                top: el.scrollHeight,
                behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? "instant"
                  : "smooth",
              });
            }}
          >
            <ArrowDown className="size-3.5" />
            {newer === 0 ? (
              <T>Latest messages</T>
            ) : newer === 1 ? (
              <T>1 new message</T>
            ) : (
              gt`${newer} new messages`
            )}
          </Button>
        )}
        {computerOpen && (
          <DotComputerPreview key={room} room={room} onClose={() => setComputerRoom(null)} />
        )}
      </div>
      <div className="w-full px-2.5 pb-3 @min-[480px]/dot:px-4 @min-[480px]/dot:pb-5">
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-slot="dot-activity"
          className="mx-auto w-full max-w-(--chat-content-max-width)"
        >
          {activity && (
            <div className="mb-2 flex min-w-0 items-center gap-2 px-1 text-sm text-muted-foreground">
              <DotIcon className="size-5 shrink-0" />
              <span className="max-w-[35%] truncate font-medium text-foreground">
                {name || gt`Dot`}
              </span>
              <span className="shrink-0"> · </span>
              <span className="min-w-0 truncate">{activityText}</span>
              <span aria-hidden="true" className="flex shrink-0 items-center gap-1">
                {[-400, -200, 0].map((delay) => (
                  <span
                    key={delay}
                    className="size-1 rounded-full bg-current motion-safe:animate-bounce"
                    style={{ animationDelay: delay + "ms" }}
                  />
                ))}
              </span>
            </div>
          )}
        </div>
        {snapshot.refreshing && (
          <div
            role="status"
            className="mx-auto mb-1 max-w-(--chat-content-max-width) text-xs text-muted-foreground"
          >
            {navigator.onLine === false ? <T>Offline</T> : <T>Refreshing messages…</T>}
          </div>
        )}
        {snapshot.saveFailed && (
          <p
            role="status"
            className="mx-auto mb-2 max-w-(--chat-content-max-width) text-xs text-muted-foreground"
          >
            <T>T3DotCode couldn’t save this session. You may need to sign in again.</T>
          </p>
        )}
        {(notice || savedDraft || review) && (
          <div
            role="status"
            className="mx-auto mb-2 max-w-(--chat-content-max-width) text-xs text-muted-foreground"
          >
            <span className="mr-1">
              {notice ||
                (review
                  ? gt`Check the conversation before sending again.`
                  : gt`ChatGPT has an unfinished draft.`)}
            </span>
            {!sending &&
              !review &&
              direct &&
              (savedDraft || blockedRoom === room) &&
              bridge?.control && (
                <Button
                  size="micro"
                  variant="ghost"
                  disabled={!ready || connecting}
                  onClick={async () => {
                    const result = await bridge.control?.("draft", room).catch(() => null);
                    if (result?.state !== "opened")
                      setNotice(gt`Couldn’t open the ChatGPT draft. Reopen Dot and try again.`);
                    else {
                      setBlockedRoom(null);
                      setNotice("");
                    }
                  }}
                >
                  <T>Review ChatGPT draft</T>
                </Button>
              )}
            {!sending &&
              !review &&
              notice &&
              !savedDraft &&
              reply &&
              reply.room === room &&
              reply.text && (
                <Button
                  variant="ghost"
                  size="micro"
                  onClick={() => {
                    const quoted =
                      reply.text
                        .split("\n")
                        .map((line) => "> " + line)
                        .join("\n") +
                      "\n\n" +
                      draft;
                    if (quoted.length > 16000) {
                      setNotice("The quote is too long to include.");
                      return;
                    }
                    setDraft(quoted);
                    setReply(null);
                    setNotice("");
                    textarea.current?.focus();
                  }}
                >
                  Use quoted text
                </Button>
              )}
            {!sending && review && (
              <Button
                size="micro"
                variant="ghost"
                onClick={() => {
                  const id = pending.current?.message.id;
                  setOutbox((previous) => previous.filter((item) => item.message.id !== id));
                  pending.current = null;
                  setReview(false);
                  setNotice("");
                }}
              >
                <T>I checked</T>
              </Button>
            )}
          </div>
        )}
        <DotComposer
          textarea={textarea}
          reply={
            reply && reply.room !== room
              ? {
                  author: gt`Dot`,
                  text: gt`Original message unavailable. Cancel to send without a reply.`,
                }
              : reply
          }
          cancelReply={() => {
            setReply(null);
            setNotice("");
          }}
          draft={draft}
          setDraft={setDraft}
          files={files}
          add={pickFiles}
          remove={(index) => setFiles((prev) => prev.filter((_, n) => n !== index))}
          room={room}
          recording={recording}
          setRecording={setRecording}
          submit={(text) => void send(text)}
          control={(action) => void control(action)}
          direct={direct}
          ready={ready}
          calling={!!snapshot.calling}
          uploads={!!snapshot.uploads}
          sending={sending}
          blocked={
            reconnecting ||
            connecting ||
            reacting ||
            review ||
            !!snapshot.refreshing ||
            !!snapshot.reviewingDraft
          }
        />
      </div>
    </section>
  );
}
