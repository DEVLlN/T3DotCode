import { useEffect, useState } from "react";
import { Dialog, DialogPopup, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
import { DotAttachmentCard } from "./DotAttachments";
import type { DotMessage } from "./dotDelivery";
import { useDotAlerts, changeAlerts } from "./dotInbox";
import { Button } from "./ui/button";

export const sections = ["Activity", "Scheduled", "Search", "Files", "Dot settings"] as const;
export type Section = (typeof sections)[number];
const settings = [
  ["customize", "Appearance", "Change name, colors and icon"],
  ["behavior", "Behavior", "Edit how your Dot responds"],
  ["memory", "Memory", "Review or manage what it remembers"],
  ["pause", "Pause or resume", "Choose the action from the profile menu"],
  ["contact", "Contact information", "Manage email and text messages"],
  ["plugins", "Plugins", "Review connected tools and permissions"],
  ["passwords", "Passwords", "Manage 1Password in ChatGPT"],
  ["computers", "Computers", "Local computer pairing requires the ChatGPT desktop app"],
] as const;

export default function DotWorkspace({
  room,
  initial,
  rows,
  activity,
  close,
  environments,
}: {
  room: string;
  initial: Section;
  rows: DotMessage[];
  activity?: string | undefined;
  close: () => void;
  environments: () => void;
}) {
  const [tab, setTab] = useState(initial);
  const [older, setOlder] = useState<DotMessage[]>([]);
  const [query, setQuery] = useState("");
  const [schedules, setSchedules] = useState<string[]>([]);
  const [tasks, setTasks] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const alerts = useDotAlerts();
  const ids = new Set(rows.map((m) => m.id));
  const all = [...older.filter((m) => !ids.has(m.id)), ...rows];
  const matches = all
    .filter(
      (m) =>
        (tab !== "Files" || m.attachments?.length) &&
        [m.text, ...(m.attachments ?? []).map((f) => f.name)].some((v) =>
          v.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
        ),
    )
    .reverse();
  async function run(action: string, args: { before?: string; id?: string; label?: string } = {}) {
    setBusy(true);
    setStatus("");
    try {
      const result = await window.dotChat?.tools?.(room, action, args);
      if (!result) {
        setStatus("This control is unavailable. Open Activity in ChatGPT to check your Dot.");
        return;
      }
      if (result.state === "opened") {
        close();
        return;
      }
      if (result.state === "tasks") {
        (action === "schedules" ? setSchedules : setTasks)(result.tasks ?? []);
        if (!result.tasks?.length)
          setStatus("No items were visible. Open the full list in ChatGPT to check.");
      }
      if (result.state === "page") {
        const previous = result.messages?.filter((m) => !all.some((row) => row.id === m.id)) ?? [];
        if (!previous.length) setStatus("No earlier messages were returned.");
        else setOlder((items) => [...previous, ...items]);
      }
      if (result.state === "gap")
        setStatus("ChatGPT no longer shows the starting message. Reopen history to refresh.");
      if (result.state === "locate" || result.state === "profile")
        setStatus("Choose the control directly in ChatGPT. Availability varies by account.");
    } catch {
      setStatus("Couldn’t open this control. Try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(
    () => () => {
      void window.dotChat?.tools?.(room, "release").catch(() => {});
    },
    [room],
  );
  const actionButton = (action: string, label: string, detail?: string) => (
    <button
      key={action}
      type="button"
      disabled={busy}
      className="flex w-full items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-left hover:bg-accent disabled:opacity-60"
      onClick={() => void run(action)}
    >
      <span>
        {label}
        {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
      </span>
      <span aria-hidden>↗</span>
    </button>
  );
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Dot</DialogTitle>
          <DialogDescription>
            Explore the conversation and manage your Dot. Confirm changes in ChatGPT.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1 px-5 pb-3">
          {sections.map((t) => (
            <Button
              key={t}
              variant={t === tab ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t);
                setStatus("");
                setQuery("");
              }}
            >
              {t}
            </Button>
          ))}
        </div>
        <div className="max-h-[58dvh] min-h-48 space-y-3 overflow-y-auto px-5 pb-5 text-sm">
          {busy && <p role="status">Loading…</p>}
          {status && (
            <p role="status" className="text-muted-foreground">
              {status}
            </p>
          )}
          {tab === "Activity" && (
            <>
              {activity && <p className="font-medium">{activity}</p>}
              {all
                .filter((m) => m.review)
                .reverse()
                .map((m) => (
                  <button
                    key={m.id}
                    disabled={busy}
                    className="block w-full rounded-lg border p-3 text-left hover:bg-accent"
                    onClick={() => void run("review", { id: m.id })}
                  >
                    <span className="line-clamp-2">{m.text}</span>
                    <span className="text-xs text-primary">Review in ChatGPT · {m.review}</span>
                  </button>
                ))}
              <div className="flex items-center justify-between">
                <h3 className="font-medium">Recent tasks</h3>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void run("tasks")}
                >
                  {tasks.length ? "Refresh tasks" : "Load tasks"}
                </Button>
              </div>
              {tasks.map((label) => (
                <button
                  className="block w-full rounded-lg bg-muted p-3 text-left hover:bg-accent"
                  disabled={busy}
                  key={label}
                  onClick={() => void run("timeline", { label })}
                >
                  {label}
                  <span className="block text-xs text-muted-foreground">
                    Find in activity timeline ↗
                  </span>
                </button>
              ))}
              {actionButton(
                "activity",
                "Open Activity in ChatGPT",
                "View task details, progress and approvals",
              )}
            </>
          )}
          {tab === "Scheduled" && (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void run("schedules")}
              >
                {schedules.length ? "Refresh schedules" : "Load schedules"}
              </Button>
              {schedules.map((label) => (
                <button
                  type="button"
                  className="block w-full rounded-lg bg-muted p-3 text-left hover:bg-accent"
                  disabled={busy}
                  key={label}
                  onClick={() => void run("schedule", { label })}
                >
                  {label}
                  <span className="block text-xs text-muted-foreground">Manage in ChatGPT ↗</span>
                </button>
              ))}
              {actionButton(
                "scheduled",
                "Scheduled tasks",
                "Open a task to edit, pause, resume or delete it in ChatGPT.",
              )}
              <p className="text-muted-foreground">
                To create a schedule, tell your Dot what to do and when in this conversation.
              </p>
            </>
          )}
          {(tab === "Search" || tab === "Files") && (
            <>
              <input
                className="w-full rounded-lg border bg-transparent px-3 py-2"
                type="search"
                aria-label="Search Dot history"
                placeholder={tab === "Files" ? "Find an attachment" : "Search messages and files"}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {matches.length} matches in {all.length} loaded messages
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || !all[0]}
                  onClick={() => {
                    if (all[0]) void run("older", { before: all[0].id });
                  }}
                >
                  Load earlier messages
                </Button>
              </div>
              {matches.map((m) => (
                <article key={m.id} className="space-y-2 border-t pt-2">
                  <p className="text-xs text-muted-foreground">
                    {m.self ? "You" : "Dot"}{" "}
                    {m.timestamp || (m.createdAt ? new Date(m.createdAt).toLocaleString() : "")}
                  </p>
                  {tab === "Search" && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                  <div className="flex flex-wrap gap-2">
                    {m.attachments?.map((file, index) => (
                      <DotAttachmentCard
                        key={index}
                        file={file}
                        index={index}
                        room={room}
                        id={m.id}
                      />
                    ))}
                  </div>
                </article>
              ))}
            </>
          )}
          {tab === "Dot settings" && (
            <>
              <label className="flex cursor-pointer items-center gap-3 py-1">
                <input
                  type="checkbox"
                  checked={alerts}
                  onChange={(e) => void changeAlerts(e.target.checked).then(setStatus)}
                />
                <span>
                  Background alerts
                  <span className="block text-xs text-muted-foreground">
                    Check for replies while T3 is running. Notifications hide message content.
                  </span>
                </span>
              </label>
              <Button variant="outline" onClick={environments}>
                T3 environments
              </Button>
              {settings.map(([action, label, detail]) => actionButton(action, label, detail))}
            </>
          )}
        </div>
      </DialogPopup>
    </Dialog>
  );
}
