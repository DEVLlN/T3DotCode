import { useRef, useState } from "react";
import { DotCodex } from "./DotCodex";
import { ShieldCheck } from "lucide-react";
import type { DotMessage } from "./dotDelivery";

export function DotApproval({
  room,
  message,
  disabled = false,
  suggested,
}: {
  room: string;
  message: DotMessage;
  disabled?: boolean;
  suggested?: string | undefined;
}) {
  const [status, setStatus] = useState("");
  const [local, setLocal] = useState(false);
  const lock = useRef(false);
  const request = message.request;
  if (!request) return null;
  async function decide(index: number, label: string) {
    if (!request || disabled || lock.current) return;
    lock.current = true;
    setStatus("Sending decision…");
    const r = await window.dotChat
      ?.tools?.(room, "decide", { id: message.id, key: request.key, index, label })
      .catch(() => null);
    setStatus(
      r?.state === "changed"
        ? "Request updated"
        : r?.state === "stale"
          ? "This request has changed. Check the latest message."
          : "Decision unconfirmed. Check the request before trying again.",
    );
  }
  return (
    <section
      aria-label="Dot approval"
      className="my-2 max-w-md space-y-2 rounded-2xl border border-border/60 bg-muted/50 p-3"
    >
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck size={15} />
        Permission request
      </div>
      <p className="whitespace-pre-wrap break-words text-sm">{request.prompt}</p>
      {request.choices.map((label, index) => (
        <button
          key={label}
          type="button"
          disabled={disabled || !!status}
          className="block w-full rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-left text-sm hover:bg-accent disabled:opacity-50"
          onClick={() => void decide(index, label)}
        >
          {label}
        </button>
      ))}
      {/computer use|on your computer/i.test(request.prompt) && (
        <details
          onToggle={(e) => setLocal(e.currentTarget.open)}
          className="pt-2 text-xs text-muted-foreground"
        >
          <summary className="cursor-pointer">Use Codex CLI for a separate task</summary>
          {local && (
            <DotCodex
              close={() => setLocal(false)}
              context={request.prompt}
              suggested={suggested}
            />
          )}
        </details>
      )}
      {status && (
        <p role="status" className="text-xs text-muted-foreground">
          {status}
        </p>
      )}
    </section>
  );
}
