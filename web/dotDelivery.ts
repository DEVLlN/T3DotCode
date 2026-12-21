export type DotAttachment = {
  name: string;
  image?: boolean;
  local?: File;
};

export type DotPart =
  | string
  | {
      tag: string;
      children: DotPart[];
      href?: string;
      actionLabel?: string;
      start?: number;
      value?: number;
    };

export type DotCall = { label: string; summary: string; transcript: boolean };

export type DotMessage = {
  request?: { key: string; prompt: string; choices: string[] };
  review?: string;
  calls?: DotCall[];
  createdAt?: string;
  timestamp?: string;
  parts?: DotPart[];
  id: string;
  text: string;
  self: boolean;
  attachment?: boolean;
  attachments?: DotAttachment[];
  canReply?: boolean;
  canReact?: boolean;
  ownReaction?: string;
  replyTo?: { id: string; text: string };
  reactions?: string[];
  receipt?: string;
  delivery?: "pending" | "issue" | "accepted";
};

export type LocalSend = {
  draftKey?: string;
  room: string;
  message: DotMessage;
  before: Set<string>;
  awaitingReview?: boolean;
};

// A send animation may change wrapping, white space, and the row's id.
// A reply from Dot is never evidence that a particular send succeeded.
const comparable = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[\u200b\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export function reconcileDotMessages(room: string, messages: DotMessage[], queued: LocalSend[]) {
  const rows = queued.length ? [...messages] : messages;
  const used = new Set<string>();
  const remaining: LocalSend[] = [];
  const settled = new Map<string, DotMessage>();
  for (const entry of queued) {
    if (entry.room !== room) continue;
    const { message, before } = entry;
    const text = comparable(message.text);
    const echo = messages.find(
      (m) =>
        m.self &&
        !m.calls?.length &&
        !before.has(m.id) &&
        !used.has(m.id) &&
        (!m.replyTo || m.replyTo.id === message.replyTo?.id) &&
        (text ? text === comparable(m.text) : m.attachment) &&
        (!message.attachment || m.attachment),
    );
    if (echo) {
      used.add(echo.id);
      if (message.attachments?.length && echo.delivery === "pending") {
        rows[rows.indexOf(echo)] = { ...echo, attachments: message.attachments };
      }
      if (echo.delivery !== "pending") {
        settled.set(message.id, echo);
        continue;
      }
    } else if (!entry.awaitingReview) {
      // Keep a local bubble before any later replies, even if the response
      // gets rendered before the outgoing echo.
      const next = rows.findIndex((m) => !before.has(m.id) && !used.has(m.id));
      rows.splice(next < 0 ? rows.length : next, 0, message);
      used.add(message.id);
    }
    remaining.push(entry);
  }
  // A subsequent identical send must not claim a previous send's echo.
  const consumed = Array.from(settled.values());
  const outbox = consumed.length
    ? remaining.map((entry) => ({
        ...entry,
        before: new Set([...entry.before, ...consumed.map((m) => m.id)]),
      }))
    : remaining;
  return { rows, outbox, settled };
}
