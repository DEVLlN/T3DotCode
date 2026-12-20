import { useGT } from "gt-react";
import { ChevronRight, LoaderCircle, Phone } from "lucide-react";
import { useState } from "react";
import type { DotCall } from "./dotDelivery";

export function DotCallCard({
  call,
  open,
}: {
  call: DotCall;
  open: (() => Promise<boolean>) | undefined;
}) {
  const gt = useGT();
  const [state, setState] = useState<"idle" | "opening" | "failed">("idle");
  const interactive = call.transcript && open;
  const style =
    "flex w-80 max-w-full flex-col gap-1 rounded-3xl bg-dot-call px-3 py-2 text-start text-sm leading-5 text-dot-call-foreground [overflow-wrap:anywhere]";
  const content = (
    <>
      <span className="flex w-full items-center gap-2">
        <Phone aria-hidden="true" className="size-4 shrink-0 rotate-135" />
        <span className="min-w-0 flex-1 tabular-nums">{call.label}</span>
        {state === "opening" ? (
          <LoaderCircle aria-hidden="true" className="size-4 shrink-0 animate-spin" />
        ) : (
          interactive && <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
        )}
      </span>
      {call.summary && (
        <span className="max-w-full select-text whitespace-pre-wrap">{call.summary}</span>
      )}
    </>
  );
  if (!interactive)
    return (
      <div data-slot="dot-call-card" className={style}>
        {content}
      </div>
    );
  return (
    <>
      <button
        type="button"
        data-slot="dot-call-card"
        className={
          style +
          " cursor-pointer transition-colors hover:bg-dot-call/85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
        }
        disabled={state === "opening"}
        aria-description={gt`Show transcript`}
        onClick={async () => {
          setState("opening");
          const success = await interactive().catch(() => false);
          setState(success ? "idle" : "failed");
        }}
      >
        {content}
      </button>
      {state === "failed" && (
        <div
          role="status"
          className="max-w-80 text-xs text-muted-foreground"
        >{gt`ChatGPT couldn’t open this call transcript. Try again.`}</div>
      )}
    </>
  );
}
