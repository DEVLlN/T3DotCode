import { Bell, BellOff, Check, ChevronDown, Pin, PinOff } from "lucide-react";
import { useState } from "react";
import { DotUpdateBadge } from "../DotUpdates";
import { toggleMute, useDotAlerts, useMutedDots, useDotUnread } from "../dotInbox";
import { useGT } from "gt-react";
import {
  DotIcon,
  requestDot,
  useDotDirectory,
  useDotIdentity,
  type DotChoice,
} from "../DotIdentity";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Popover, PopoverTrigger, PopoverPopup } from "../ui/popover";
import { useSidebarMobile } from "../ui/sidebar";

const pinsKey = "t3.dot.pins";
function readPins(): string[] {
  try {
    const pins = JSON.parse(localStorage.getItem(pinsKey) ?? "[]");
    if (Array.isArray(pins))
      return [...new Set(pins.filter((p): p is string => typeof p === "string"))];
  } catch {}
  return [];
}

export function DotSidebar() {
  const gt = useGT();
  const unread = useDotUnread();
  const alerts = useDotAlerts();
  const muted = useMutedDots();
  const { name } = useDotIdentity();
  const dots = useDotDirectory();
  const [open, setOpen] = useState(false);
  const [pins, setPins] = useState(readPins);
  const navigate = useNavigate();
  const active = useLocation({ select: (l) => l.pathname === "/dot" });
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const current = dots[0] ?? { name: name || gt`ChatGPT Dot`, path: "" };
  const pinned = pins.flatMap((path) => dots.filter((dot) => dot.path === path));
  const rows = pinned.length ? pinned : [current];
  const count = (dot: DotChoice) => (dot === current ? unread : (dot.unread ?? 0));
  const hiddenUnread = dots.some((dot) => !rows.includes(dot) && count(dot) > 0);
  function badge(dot: DotChoice) {
    const total = count(dot);
    return total > 0 ? (
      <span
        className="ml-auto rounded-full bg-primary px-1.5 text-xs text-primary-foreground"
        aria-label={gt`${total} unread Dot messages`}
      >
        {total}
      </span>
    ) : null;
  }
  const all = pinned.length === dots.length;
  function save(next: string[]) {
    setPins(next);
    try {
      localStorage.setItem(pinsKey, JSON.stringify(next));
    } catch {}
  }
  function select(dot: DotChoice) {
    setOpen(false);
    if (isMobile) setOpenMobile(false);
    requestDot(dot.path ? dot : null);
    void navigate({ to: "/dot" });
  }
  function avatar(dot: DotChoice) {
    return dot === current ? (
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
    );
  }
  return (
    <div className="max-h-[35vh] overflow-y-auto px-1 py-1">
      {rows.map((dot, index) => (
        <div key={index === 0 ? "primary" : dot.path} className="flex items-center">
          {dots.length > 1 && index === 0 && (
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger
                aria-label={hiddenUnread ? gt`Choose Dots, unread messages` : gt`Choose Dots`}
                title={gt`Choose Dots`}
                className="relative grid size-7 shrink-0 place-items-center rounded-md hover:bg-accent"
              >
                <ChevronDown className={open ? "size-4 rotate-180" : "size-4"} />
                {hiddenUnread && (
                  <span className="absolute right-0.5 top-0.5 size-2 rounded-full bg-primary" />
                )}
              </PopoverTrigger>
              <PopoverPopup align="start" width="sm" padding="none" aria-label={gt`Your Dots`}>
                <div className="max-h-[50vh] overflow-y-auto p-1">
                  {dots.map((item) => {
                    const isPinned = pins.includes(item.path);
                    const label = isPinned ? gt`Unpin ${item.name}` : gt`Pin ${item.name}`;
                    return (
                      <div key={item.path} className="flex items-center">
                        <button
                          type="button"
                          aria-current={item === current || undefined}
                          className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent"
                          onClick={() => select(item)}
                        >
                          {avatar(item)}
                          <span className="truncate">{item.name}</span>
                          {badge(item)}
                          {item === current && <Check className="ml-auto size-4 shrink-0" />}
                        </button>
                        {alerts && (
                          <button
                            type="button"
                            aria-label={
                              muted.has(item.path) ? gt`Unmute ${item.name}` : gt`Mute ${item.name}`
                            }
                            className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent"
                            onClick={() => toggleMute(item.path)}
                          >
                            {muted.has(item.path) ? (
                              <BellOff className="size-4" />
                            ) : (
                              <Bell className="size-4" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          title={label}
                          aria-label={label}
                          aria-pressed={isPinned}
                          onClick={() =>
                            save(
                              isPinned ? pins.filter((p) => p !== item.path) : [...pins, item.path],
                            )
                          }
                          className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent aria-pressed:text-primary"
                        >
                          <Pin className={isPinned ? "size-4 fill-current" : "size-4"} />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 border-t border-border px-3 py-2 text-sm hover:bg-accent"
                  onClick={() =>
                    save(
                      all
                        ? []
                        : [...pinned, ...dots.filter((item) => !pins.includes(item.path))].map(
                            (item) => item.path,
                          ),
                    )
                  }
                >
                  {all ? <PinOff className="size-4" /> : <Pin className="size-4" />}
                  {all ? gt`Unpin all` : gt`Pin all`}
                </button>
              </PopoverPopup>
            </Popover>
          )}
          <button
            type="button"
            aria-current={active && dot === current ? "page" : undefined}
            onClick={() => select(dot)}
            className={`flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 text-sm font-medium hover:bg-accent aria-[current=page]:bg-accent focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-ring ${index ? "ml-7" : ""}`}
          >
            {avatar(dot)}
            <span className="truncate">{dot.name}</span>
            {badge(dot)}
          </button>
          {index === 0 && <DotUpdateBadge />}
        </div>
      ))}
    </div>
  );
}
