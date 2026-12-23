import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarDays, Files, Search, Settings2, Activity } from "lucide-react";
import { Dialog, DialogPopup, DialogTitle, DialogDescription } from "./ui/dialog";
import { DotAttachmentCard } from "./DotAttachments";
import { DotApproval } from "./DotApproval";
import { DotCodex } from "./DotCodex";
import { DotPanel, PanelDetails, type PanelResult, type PanelItem } from "./DotPanel";
import type { DotMessage } from "./dotDelivery";
import { useDotAlerts, changeAlerts } from "./dotInbox";
import { Button } from "./ui/button";
export const sections = ["Activity", "Scheduled", "Search", "Files", "Dot settings"] as const;
export type Section = (typeof sections)[number];
const icons = [Activity, CalendarDays, Search, Files, Settings2];
type Args = { before?: string; id?: string; ref?: string; value?: string };
export default function DotWorkspace({
  room,
  initial,
  rows,
  activity,
  close,
  environments,
  call,
  computer,
  schedule,
  draft,
}: {
  room: string;
  initial: Section;
  rows: DotMessage[];
  activity?: string | undefined;
  close: () => void;
  environments: () => void;
  call: () => void;
  computer: () => void;
  schedule: () => void;
  draft: string;
}) {
  const [tab, setTab] = useState(initial);
  const [older, setOlder] = useState<DotMessage[]>([]);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(60);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [detail, setDetail] = useState(false);
  const [codex, setCodex] = useState(false);
  const [confirm, setConfirm] = useState<PanelItem | null>(null);
  const [data, setData] = useState<PanelResult | null>(null);
  const revision = useRef(0);
  const cursor = useRef("");
  const scroll = useRef<HTMLDivElement>(null);
  const alerts = useDotAlerts();
  const ids = new Set(rows.map((m) => m.id));
  const all = [...older.filter((m) => !ids.has(m.id)), ...rows];
  const matches =
    tab === "Files" || tab === "Search"
      ? all
          .filter(
            (m) =>
              (tab !== "Files" || m.attachments?.length) &&
              [m.text, m.timestamp ?? "", ...(m.attachments ?? []).map((f) => f.name)].some((v) =>
                v.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
              ),
          )
          .reverse()
      : [];
  async function run(action: string, args: Args = {}) {
    const ticket = ++revision.current;
    setBusy(true);
    setStatus("");
    setConfirm(null);
    try {
      const result = await window.dotChat?.tools?.(room, action, args);
      if (ticket !== revision.current) return;
      if (result?.state === "panel") {
        setData(result);
        setDetail(action !== "dashboard");
        scroll.current?.scrollTo(0, 0);
      } else if (
        (result?.state === "opened" && action !== "dashboard") ||
        (action === "customize" && result?.state === "profile")
      )
        close();
      else if (result?.state === "closed") {
        setDetail(false);
        setData(null);
        setStatus("Panel closed. Refresh to check changes.");
      } else if (result?.state === "stale")
        setStatus("This control has changed. Refresh the panel before continuing.");
      else setStatus("Couldn’t read this Dot control. Refresh the panel to try again.");
    } catch {
      setStatus("Couldn’t confirm the action. Refresh to check its status.");
    } finally {
      if (ticket === revision.current) setBusy(false);
    }
  }
  function pick(item: PanelItem, value?: string) {
    if (!item.ref || busy) return;
    if (
      item !== confirm &&
      (/^(?:delete|remove|forget|clear|disconnect|revoke|reset|stop|disable|pause|resume|save|update|create)\b/i.test(
        item.label,
      ) ||
        item.kind === "toggle")
    ) {
      setConfirm(item);
      scroll.current?.scrollTo(0, 0);
      return;
    }
    void run("panelAction", { ref: item.ref, ...(value !== undefined ? { value } : {}) });
  }
  function stop() {
    revision.current++;
    setIndexing(false);
    setBusy(false);
  }
  function select(next: Section) {
    stop();
    setTab(next);
    setDetail(false);
    setCodex(false);
    setData(null);
    setQuery("");
    setLimit(60);
    setStatus("");
    setConfirm(null);
    scroll.current?.scrollTo(0, 0);
    if (next === "Activity") void run("dashboard");
    if (next === "Scheduled") void run("schedulePanel");
  }
  useEffect(() => {
    if (initial === "Activity" || initial === "Scheduled")
      void run(initial === "Activity" ? "dashboard" : "schedulePanel");
    return () => {
      revision.current++;
      void window.dotChat?.tools?.(room, "release").catch(() => {});
    };
  }, [room, initial]);
  async function history(full: boolean) {
    let before: string = cursor.current || all[0]?.id || "";
    if (!before || busy) return;
    const ticket = ++revision.current;
    const known = new Set(all.map((m) => m.id));
    setBusy(true);
    setStatus("");
    setIndexing(full);
    try {
      do {
        const result = await window.dotChat?.tools?.(room, "older", { before });
        if (ticket !== revision.current) return;
        if (result?.state !== "page") {
          setStatus(
            result?.state === "gap"
              ? "History paused at a missing message. No pages were skipped."
              : "Earlier messages are unavailable. Try again when Dot has loaded.",
          );
          break;
        }
        const batch = result.messages?.filter((m) => !known.has(m.id)) ?? [];
        const next = result.cursor || batch[0]?.id;
        if (!next || next === before || known.has(next)) {
          setStatus("Reached the earliest message available from Dot.");
          break;
        }
        batch.forEach((m) => known.add(m.id));
        before = cursor.current = next;
        known.add(next);
        setOlder((old) => [...batch, ...old]);
        if (full) await new Promise((r) => setTimeout(r, 100));
      } while (full && revision.current === ticket);
    } catch {
      setStatus("Search paused. Earlier messages could not be loaded.");
    } finally {
      if (ticket === revision.current) {
        setBusy(false);
        setIndexing(false);
      }
    }
  }
  const home = tab === "Activity" && !detail && !codex;
  // Hydration can finish after the first profile snapshot. Keep this view
  // current without reloading ChatGPT or invalidating an edit in progress.
  useEffect(() => {
    if (!home || busy || !data || confirm) return;
    const timer = setInterval(
      async () => {
        if (
          !document.hasFocus() ||
          document.querySelectorAll('[data-slot="dialog-popup"]').length > 1
        )
          return;
        const ticket = revision.current;
        const next = await window.dotChat?.tools?.(room, "panelRead").catch(() => null);
        if (ticket === revision.current && next?.state === "panel") setData(next);
      },
      data.items?.some((i) => i.group === "activity" || i.group === "devices") ? 20000 : 3000,
    );
    return () => clearInterval(timer);
  }, [home, busy, data, confirm, room]);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup
        bottomStickOnMobile={false}
        className={
          "justify-self-end overflow-hidden rounded-2xl bg-popover shadow-2xl " +
          (home ? "max-w-[326px]" : "max-w-[440px]")
        }
      >
        <DialogTitle className="sr-only">Dot workspace</DialogTitle>
        <DialogDescription className="sr-only">
          Activity, conversations and settings
        </DialogDescription>
        <div className="flex shrink-0 items-center gap-1 border-b border-border/50 px-3 py-2 pr-10">
          {sections.map((t, i) => {
            const Icon = icons[i]!;
            return (
              <Button
                key={t}
                variant={t === tab ? "secondary" : "ghost"}
                size="sm"
                aria-label={t}
                title={t}
                aria-pressed={t === tab}
                onClick={() => select(t)}
              >
                <Icon size={15} />
                {t === tab && (
                  <span className="text-xs">{t === "Dot settings" ? "Settings" : t}</span>
                )}
              </Button>
            );
          })}
        </div>
        <div
          ref={scroll}
          className="min-h-44 space-y-3 overflow-y-auto overscroll-contain px-3 py-4 text-sm"
        >
          {(detail || codex) && (
            <button
              className="flex items-center gap-2 text-xs text-muted-foreground"
              onClick={() => select("Activity")}
            >
              <ArrowLeft size={14} />
              Back to profile
            </button>
          )}
          {status && (
            <p role="status" className="px-2 text-xs text-muted-foreground">
              {status}
            </p>
          )}
          {busy && !home && (
            <p role="status" className="text-xs text-muted-foreground">
              {indexing ? "Searching earlier messages…" : "Loading…"}
            </p>
          )}
          {codex ? (
            <DotCodex close={close} suggested={draft} />
          ) : (
            <>
              {home && (
                <>
                  <DotPanel
                    room={room}
                    data={data}
                    activity={activity}
                    busy={busy}
                    call={call}
                    computer={computer}
                    codex={() => {
                      stop();
                      setCodex(true);
                    }}
                    customize={() => void run("customPanel")}
                    contact={() => void run("contactPanel")}
                    files={() => select("Files")}
                    pick={pick}
                    refresh={() => void run("dashboard")}
                  />
                  {rows
                    .filter((m) => m.review || m.request)
                    .reverse()
                    .map((m) =>
                      m.request ? (
                        <DotApproval
                          key={m.request.key}
                          room={room}
                          message={m}
                          suggested={
                            rows.slice(0, rows.indexOf(m)).findLast((r) => r.self && !r.delivery)
                              ?.text
                          }
                        />
                      ) : (
                        <button
                          key={m.id}
                          disabled={busy}
                          className="block w-full rounded-lg border p-3 text-left hover:bg-accent"
                          onClick={() => void run("review", { id: m.id })}
                        >
                          <span className="line-clamp-2">{m.text}</span>
                          <span className="text-xs text-primary">
                            Review in ChatGPT · {m.review}
                          </span>
                        </button>
                      ),
                    )}
                  <Button variant="outline" size="sm" onClick={environments}>
                    T3 environments
                  </Button>
                </>
              )}
              {tab === "Scheduled" && (
                <Button variant="outline" size="sm" onClick={schedule}>
                  Create a schedule in chat
                </Button>
              )}
              {detail && data && (
                <>
                  {confirm && (
                    <div className="sticky top-0 z-10 space-y-2 rounded-xl border bg-popover p-3 shadow-lg">
                      <p>
                        Confirm “{confirm.label}”
                        {confirm.kind === "toggle" ? (confirm.checked ? " off" : " on") : ""}?
                      </p>
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => pick(confirm)}>
                          Confirm
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setConfirm(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                  <PanelDetails room={room} data={data} pick={pick} busy={busy || !!confirm} />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void run("panelRead")}
                  >
                    Refresh details
                  </Button>
                </>
              )}
              {(tab === "Search" || tab === "Files") && (
                <>
                  <input
                    type="search"
                    aria-label="Search Dot history"
                    className="w-full rounded-lg border bg-transparent px-3 py-2"
                    placeholder={
                      tab === "Files" ? "Find an attachment" : "Search messages and files"
                    }
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setLimit(60);
                    }}
                  />
                  <p className="text-xs text-muted-foreground">
                    {matches.length} matches in {all.length} loaded messages
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || !all.length}
                      onClick={() => void history(false)}
                    >
                      Load earlier messages
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!all.length || (busy && !indexing)}
                      onClick={() => (indexing ? stop() : void history(true))}
                    >
                      {indexing ? "Stop search" : "Search all history"}
                    </Button>
                  </div>
                  {matches.slice(0, limit).map((m) => (
                    <article key={m.id} className="space-y-2 border-t pt-2">
                      <p className="text-xs text-muted-foreground">
                        {m.self ? "You" : "Dot"}{" "}
                        {m.timestamp || (m.createdAt ? new Date(m.createdAt).toLocaleString() : "")}
                      </p>
                      {tab === "Search" && (
                        <p className="select-text whitespace-pre-wrap break-words">{m.text}</p>
                      )}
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
                  {matches.length > limit && (
                    <Button variant="outline" onClick={() => setLimit(limit + 60)}>
                      Show more results
                    </Button>
                  )}
                </>
              )}
              {tab === "Dot settings" && !detail && (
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
                        Check for replies and requests while T3 runs. Notifications hide message
                        content.
                      </span>
                    </span>
                  </label>
                  <Button variant="outline" onClick={environments}>
                    T3 environments
                  </Button>
                  {(
                    [
                      ["customize", "Appearance and profile"],
                      ["behaviorPanel", "Behavior"],
                      ["memoryPanel", "Memory"],
                      ["contactPanel", "Contact information"],
                      ["optionsPanel", "Pause or resume"],
                      ["plugins", "Plugins ↗"],
                      ["passwords", "Passwords ↗"],
                    ] as const
                  ).map(([action, title]) => (
                    <button
                      key={action}
                      disabled={busy}
                      className="block w-full rounded-lg border px-3 py-2 text-left hover:bg-accent"
                      onClick={() => void run(action)}
                    >
                      {title}
                    </button>
                  ))}
                </>
              )}
            </>
          )}
        </div>
      </DialogPopup>
    </Dialog>
  );
}
