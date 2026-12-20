import { useState, useRef } from "react";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { usePrimaryEnvironmentId, useEnvironments } from "../state/environments";
import { primaryServerProvidersAtom } from "../state/server";
import { threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { useScratchProject } from "../hooks/useScratchProject";
import { newMessageId, newThreadId } from "../lib/utils";
import { buildThreadRouteParams } from "../threadRoutes";
import { Button } from "./ui/button";

export function DotCodex({
  close,
  context,
  suggested,
}: {
  close: () => void;
  context?: string;
  suggested?: string | undefined;
}) {
  const env = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();
  const providers = useAtomValue(primaryServerProvidersAtom);
  const provider = providers.find((p) => p.enabled && p.driver === "codex" && p.models.length);
  const model = provider?.models.find((m) => m.isDefault)?.slug ?? provider?.models[0]?.slug;
  const { openScratchProject } = useScratchProject();
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const navigate = useNavigate();
  const [target] = useState(env);
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const lock = useRef(false);
  const machine = environments.find((e) => e.environmentId === target);
  const ready =
    !!target &&
    target === env &&
    !!model &&
    !!provider &&
    machine?.connection.phase === "connected";
  async function launch() {
    if (lock.current || !target || !provider || !model || !ready || !text.trim()) return;
    lock.current = true;
    setStatus("Starting a background thread…");
    try {
      const project = await openScratchProject(target);
      if (!project || project.environmentId !== target) {
        lock.current = false;
        setStatus("Couldn’t open a scratch workspace.");
        return;
      }
      const threadId = newThreadId(),
        createdAt = new Date().toISOString(),
        modelSelection = { instanceId: provider.instanceId, model };
      const defaults = {
        modelSelection,
        runtimeMode: "approval-required" as const,
        interactionMode: "default" as const,
        createdAt,
      };
      const result = await start({
        environmentId: target,
        input: {
          ...defaults,
          threadId,
          message: { messageId: newMessageId(), role: "user", text: text.trim(), attachments: [] },
          bootstrap: {
            createThread: {
              ...defaults,
              projectId: project.id,
              title: "Dot · " + text.trim().slice(0, 72),
              branch: null,
              worktreePath: null,
            },
          },
        },
      });
      if (result._tag === "Failure") throw Error();
      close();
      await navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(target, threadId)),
      });
    } catch {
      setStatus("Couldn’t confirm launch. Check T3 threads before retrying.");
    }
  }
  return (
    <div className="space-y-3 p-1 text-sm">
      <h3 className="font-medium">Run with Codex CLI</h3>
      {context && (
        <blockquote className="whitespace-pre-wrap border-l-2 pl-3 text-xs text-muted-foreground">
          {context}
        </blockquote>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">
        Start a separate T3 task on <strong>{machine?.label || "your primary environment"}</strong>.
        Only the instructions below go to Codex. Review permissions in the new thread. Your Dot will
        not receive the result automatically.
      </p>
      {suggested && !text && (
        <button
          className="block text-xs text-primary hover:underline"
          onClick={() => setText(suggested.slice(0, 16000))}
        >
          {context ? "Use my preceding message" : "Use my Dot draft"}
        </button>
      )}
      <textarea
        aria-label="Codex task"
        disabled={lock.current}
        className="min-h-28 w-full resize-y rounded-xl border bg-background p-3"
        placeholder="What should Codex do?"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={16000}
      />
      <p className="text-xs text-muted-foreground">
        {ready
          ? model + " · Approval required"
          : "Connect your T3 environment and enable a Codex provider first."}
      </p>
      <Button disabled={!ready || lock.current || !text.trim()} onClick={() => void launch()}>
        Start background task
      </Button>
      {status && <p role="status">{status}</p>}
    </div>
  );
}
