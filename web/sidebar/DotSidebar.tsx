import { useGT } from "gt-react";
import { DotIcon, useDotIdentity } from "../DotIdentity";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useSidebarMobile } from "../ui/sidebar";

export function DotSidebar() {
  const gt = useGT();
  const { name } = useDotIdentity();
  const navigate = useNavigate();
  const active = useLocation({ select: (l) => l.pathname === "/dot" });
  const { isMobile, setOpenMobile } = useSidebarMobile();
  return (
    <div className="px-1 py-1">
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={() => {
          if (isMobile) setOpenMobile(false);
          void navigate({ to: "/dot" });
        }}
        className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-sm font-medium hover:bg-accent aria-[current=page]:bg-accent focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-ring"
      >
        <DotIcon className="size-5 shrink-0" />
        <span className="truncate">{name || gt`ChatGPT Dot`}</span>
      </button>
    </div>
  );
}
