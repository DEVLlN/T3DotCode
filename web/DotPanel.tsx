import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Clock3,
  FileText,
  Laptop,
  Mail,
  MessageCircle,
  PanelsTopLeft,
  Pencil,
  Phone,
  TerminalSquare,
} from "lucide-react";
import type { DotMessage } from "./dotDelivery";
import { DotIcon, useDotIdentity } from "./DotIdentity";
import { DotAttachmentCard } from "./DotAttachments";
import { Button } from "./ui/button";
export type PanelItem = {
  group: string;
  file?: boolean;
  kind: "image" | "text" | "button" | "toggle" | "field";
  label: string;
  detail: string;
  ref?: string;
  thumb?: string;
  type?: string;
  options?: { label: string; value: string }[];
  value?: string;
  checked?: boolean;
};
export type PanelResult = {
  state: string;
  cursor?: string;
  messages?: DotMessage[];
  tasks?: string[];
  items?: PanelItem[];
  data?: string;
  title?: string;
};
type PickItem = (item: PanelItem, value?: string) => void;
const row =
  "flex min-w-0 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-accent disabled:cursor-default disabled:hover:bg-transparent";
function Slack() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4">
      {["#36C5F0", "#2EB67D", "#ECB22E", "#E01E5A"].map((color, i) => (
        <g key={color} fill={color} transform={`rotate(${i * 90} 12 12)`}>
          <rect x="1" y="6.5" width="10" height="4.5" rx="2.25" />
          <path d="M11 5.5H8.75A2.25 2.25 0 1 1 11 3.25Z" />
        </g>
      ))}
    </svg>
  );
}
export function DotPanel({
  room,
  data,
  activity,
  pick,
  call,
  computer,
  customize,
  codex,
  files,
  contact,
  refresh,
  busy,
}: {
  room: string;
  data: PanelResult | null;
  activity?: string | undefined;
  pick: PickItem;
  call: () => void;
  computer: () => void;
  customize: () => void;
  codex: () => void;
  files: () => void;
  contact: () => void;
  refresh: () => void;
  busy: boolean;
}) {
  const { name } = useDotIdentity();
  const [expanded, setExpanded] = useState<string[]>([]);
  const items = data?.items ?? [];
  const status = items.find(
    (i) =>
      i.group === "navigation" &&
      /^(thinking|working|typing|paused|online|offline|idle|monitoring)$/i.test(i.label),
  )?.label;
  const edit = items.find(
    (i) => /^((edit|customize)( dot| profile| appearance)?)$/i.test(i.label) && i.ref,
  );
  function group(title: string, group: string, limit: number) {
    const list = items.filter(
      (i) =>
        (i.group === group || (group === "activity" && i.group === "scheduled")) &&
        !/^(show more|see all|view all|show less)$/i.test(i.label),
    );
    const more = items.find(
      (i) => i.group === group && i.ref && /^(show more|see all|view all)$/i.test(i.label),
    );
    const shown = expanded.includes(group) ? list : list.slice(0, limit);
    return (
      <section className="space-y-0.5">
        <h3 className="px-2 pb-1 text-sm text-muted-foreground">{title}</h3>
        {shown.map((i, index) => {
          if (i.file && i.ref)
            return (
              <DotAttachmentCard
                key={i.ref}
                room={room}
                file={{ name: i.label }}
                index={0}
                id=""
                outputRef={i.ref}
              />
            );
          const Icon =
            group === "devices"
              ? Laptop
              : group === "outputs"
                ? FileText
                : i.detail || i.group === "scheduled"
                  ? Clock3
                  : MessageCircle;
          return (
            <button
              key={i.ref ?? index}
              disabled={busy || !i.ref}
              className={row}
              onClick={() => pick(i)}
            >
              <span className="relative shrink-0 text-muted-foreground">
                {i.thumb && /^data:image\/png;base64,/.test(i.thumb) ? (
                  <img src={i.thumb} className="size-4 rounded" alt="" />
                ) : (
                  <Icon size={16} />
                )}
                {group === "devices" && (
                  <span
                    className={`absolute -right-0.5 bottom-0 size-1.5 rounded-full ring-1 ring-popover ${/this computer|online/i.test(i.detail) ? "bg-emerald-500" : "bg-muted-foreground"}`}
                  />
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate" title={i.label}>
                  {i.label}
                </span>
                {i.detail && (
                  <span className="block truncate text-xs text-muted-foreground" title={i.detail}>
                    {i.detail}
                  </span>
                )}
              </span>
            </button>
          );
        })}
        {!list.length && (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            {busy ? "Loading…" : data ? "No entries shown by Dot." : "Waiting for the Dot profile."}
          </p>
        )}
        {shown.length < list.length || more ? (
          <button
            disabled={busy}
            className={row + " text-muted-foreground"}
            onClick={() =>
              shown.length < list.length ? setExpanded([...expanded, group]) : more && pick(more)
            }
          >
            <ChevronDown size={16} />
            Show more
          </button>
        ) : null}
        {group === "outputs" && (
          <button className={row + " text-xs text-muted-foreground"} onClick={files}>
            All conversation files
            <ChevronRight size={14} />
          </button>
        )}
      </section>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 px-2 pt-1">
        <button
          type="button"
          aria-label="Edit Dot profile"
          className="relative grid size-16 shrink-0 place-items-center"
          disabled={busy}
          onClick={() => (edit ? pick(edit) : customize())}
        >
          <DotIcon className="block size-16" />
          <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-background p-1.5 shadow">
            <Pencil size={14} />
          </span>
        </button>
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold">{name || "Dot"}</h2>
          <p className="truncate text-sm text-muted-foreground">
            {activity || status || "Connected"}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 px-2">
        {(
          [
            ["Call", Phone],
            ["Text", MessageCircle],
            ["Email", Mail],
            ["Slack", Slack],
          ] as const
        ).map(([label, Icon]) => {
          const found = items.find((i) => i.ref && i.label.toLowerCase() === label.toLowerCase());
          return (
            <button
              key={label}
              disabled={busy && label !== "Call"}
              title={label !== "Call" && !found ? "Open contact settings" : label}
              className="flex items-center justify-center gap-2 rounded-xl bg-foreground/[0.07] py-2 hover:bg-foreground/[0.13]"
              onClick={() => (label === "Call" ? call() : found ? pick(found) : contact())}
            >
              <Icon size={16} />
              {label}
            </button>
          );
        })}
      </div>
      <button className={row} onClick={computer}>
        <PanelsTopLeft className="text-muted-foreground" size={16} />
        {name || "Dot"}’s browser
      </button>
      {group("Devices", "devices", 5)}
      <button className={row} onClick={codex}>
        <TerminalSquare size={16} className="text-muted-foreground" />
        Run with Codex CLI
      </button>
      {group("Recent activity", "activity", 5)}
      {group("Outputs", "outputs", 3)}
      <button className={row + " text-xs text-muted-foreground"} onClick={refresh} disabled={busy}>
        Refresh profile
      </button>
    </div>
  );
}
function Field({ item, pick, busy }: { item: PanelItem; pick: PickItem; busy: boolean }) {
  const [value, setValue] = useState(item.value ?? "");
  const props = {
    "aria-label": item.label,
    value,
    disabled: busy || !item.ref,
    className: "w-full rounded-lg border bg-background p-2",
    onChange: (e: { target: { value: string } }) => setValue(e.target.value),
  };
  return (
    <div className="space-y-2 py-2">
      <p>{item.label}</p>
      {item.options ? (
        <select {...props}>
          {item.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : item.type === "textarea" ? (
        <textarea {...props} rows={5} />
      ) : (
        <input {...props} type={item.type} />
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={props.disabled || value === item.value}
        onClick={() => pick(item, value)}
      >
        Apply
      </Button>
    </div>
  );
}
export function PanelDetails({
  room,
  data,
  pick,
  busy,
}: {
  room: string;
  data: PanelResult;
  pick: PickItem;
  busy: boolean;
}) {
  return (
    <div className="space-y-1">
      {data.title && <h3 className="mb-2 font-semibold">{data.title}</h3>}
      {data.items?.map((i, n) =>
        i.file && i.ref ? (
          <DotAttachmentCard
            key={i.ref}
            room={room}
            file={{ name: i.label }}
            index={0}
            id=""
            outputRef={i.ref}
          />
        ) : i.kind === "image" && i.thumb?.startsWith("data:image/webp;base64,") ? (
          <img
            key={n}
            alt={i.label}
            src={i.thumb}
            className="max-h-[65vh] max-w-full rounded-xl object-contain"
          />
        ) : i.kind === "field" ? (
          <Field key={i.ref ?? n} item={i} pick={pick} busy={busy} />
        ) : i.kind === "text" ? (
          i.label === data.title ? null : (
            <p
              key={n}
              className="select-text whitespace-pre-wrap break-words py-1 text-muted-foreground"
            >
              {i.label}
            </p>
          )
        ) : (
          <button
            key={i.ref ?? n}
            disabled={busy || !i.ref}
            className={row + " border border-border/60 py-2"}
            onClick={() => pick(i)}
          >
            <span className="min-w-0 flex-1 break-words">
              {i.label}
              {i.detail && <span className="block text-xs text-muted-foreground">{i.detail}</span>}
            </span>
            {i.kind === "toggle" ? (
              <span className="text-xs">{i.checked ? "On" : "Off"}</span>
            ) : i.ref ? (
              <ChevronRight size={14} />
            ) : null}
          </button>
        ),
      )}
    </div>
  );
}
