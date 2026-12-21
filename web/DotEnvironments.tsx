import { useAtomValue } from "@effect/atom-react";
import {
  AuthAccessReadScope,
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type AuthClientSession,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import {
  ArrowUpRight,
  Folder,
  ListChecks,
  Network,
  Pencil,
  MessageSquarePlus,
  SlidersHorizontal,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { hasCloudPublicConfig } from "~/cloud/publicConfig";
import { DotQuickSetup } from "./mcp/UseInAnotherAppDialog";
import { useNowSecond } from "../hooks/useNowSecond";
import { authEnvironment } from "../state/auth";
import { useEnvironmentQuery } from "../state/query";
import { useEnvironmentScope } from "../state/session";
import { mcpAppDialogRequestAtom, openDotSetup } from "./mcp/useInAnotherAppDialogStore";
import { settingsScopeEnvironmentLabel } from "./settings/settingsScopeAxis";
import { useAccessEnvironment } from "./settings/useAccessEnvironment";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { WizardFooter, WizardHeader, WizardPanel, WizardPopup } from "./ui/wizard";

// A server can name its own client. This is a hint, never proof that the
// current ChatGPT account or this Dot owns any particular authorization.
export function chatGPTGrants<
  S extends Pick<AuthClientSession, "subject" | "expiresAt" | "client">,
>(clients: readonly S[], now: number) {
  return clients.filter(
    (session) =>
      session.subject === "mcp-client" &&
      session.expiresAt.epochMilliseconds > now &&
      /\b(chatgpt|openai)\b/i.test(session.client.label ?? ""),
  );
}

function Grants({
  id,
  compact = false,
  children,
}: {
  id: EnvironmentId;
  compact?: boolean;
  children?: React.ReactNode;
}) {
  const canRead = useEnvironmentScope(id, AuthAccessReadScope);
  const query = useEnvironmentQuery(
    canRead ? authEnvironment.accessChanges({ environmentId: id, input: null }) : null,
  );
  const now = useNowSecond();
  if (compact) {
    const linked =
      canRead &&
      !query.error &&
      query.data?.type === "snapshot" &&
      chatGPTGrants(query.data.payload.clientSessions, now).length > 0;
    return linked ? <T>ChatGPT grant</T> : <T>Online</T>;
  }
  const sessions =
    canRead && !query.error && query.data?.type === "snapshot"
      ? chatGPTGrants(query.data.payload.clientSessions, now)
      : [];
  if (!sessions.length) return <>{children}</>;
  const operate = sessions.some((s) =>
    (s.permissions ?? s.scopes).includes(AuthOrchestrationOperateScope),
  );
  return (
    <>
      <p role="status" className="text-xs text-muted-foreground">
        {operate ? (
          <T>ChatGPT has thread permissions. Check access with this Dot.</T>
        ) : (
          <T>ChatGPT permission found. Check access with this Dot.</T>
        )}
      </p>
      <details>
        <summary className="cursor-pointer text-sm">
          <T>Connect another account</T>
        </summary>
        <div className="pt-2">{children}</div>
      </details>
    </>
  );
}

const tasks = {
  preferCodex:
    "For future computer tasks on this environment, prefer the T3 Code plugin and Codex CLI instead of the desktop ChatGPT connection. Check the exact environment ID and orchestrator_capabilities before launching. If available, use t3_thread_launch with a verified Codex modelSelection, a new scratch workspace, and runtimeMode approval-required. Keep approvals in T3. Stop if the target is unavailable, and never substitute another computer. Tell me whether you can remember this preference. Do not start a task now.",
  codex:
    "Use T3’s Codex CLI provider for this task, without relying on the ChatGPT desktop app. Verify an enabled Codex model on the selected T3 server with orchestrator_capabilities. Stop if the environment or model is unavailable. Use t3_thread_launch with that exact modelSelection, runtimeMode approval-required and a fresh scratch workspace. If the task is missing, ask for it first. Never bypass approvals. Follow progress with t3_thread_read, report the thread link and summarize the result. If computer use is unavailable, say so.\n\n",
  check:
    "Report the environment name, platform and which T3 actions are available to you. Do not change anything.",
  projects: "List my T3 projects on that environment. Do not change anything.",
  threads:
    "Summarize active T3 threads and any waiting for my input across all projects on that environment. Do not change anything.",
  preferences:
    "Show that environment’s current T3 preferences and explain what I can change. Do not change anything.",
  links:
    "List the linked T3 environments and their availability, if the tools support this. Do not change anything.",
  launch:
    "Help me start a new T3 thread. Ask for the project and task if missing. Confirm the project, task and access level with me before launching.\n\n",
  change:
    "Help me change a T3 preference. Ask which setting and value if missing. Show me the current value and proposed change, then wait for my approval before applying it.\n\n",
  custom: "",
};

type Action = keyof typeof tasks;

export function environmentDraft(id: string, action: Action, draft: string) {
  // The display name, network address, OAuth credentials and project contents
  // are never interpolated into an instruction. Only the environment ID travels.
  if (!/^[a-zA-Z0-9._:-]{1,160}$/.test(id)) return null;
  const prefix = `Use the T3 Code plugin for environment "${id}". Verify the ID with t3_environment_read first. Stop on mismatch or failure. Target only this ID.\n\n`;
  if (action !== "custom" && action !== "codex" && draft.length > 0) return null;
  const result =
    prefix + (action === "custom" ? draft : tasks[action] + (action === "codex" ? draft : ""));
  return draft.startsWith("Use the T3 Code plugin for environment ") || result.length > 16000
    ? null
    : result;
}

export function devicesDraft(ids: readonly string[]) {
  const unique = [...new Set(ids)];
  if (unique.length < 2 || unique.some((id) => !environmentDraft(id, "check", ""))) return null;
  const request = `Check my T3 access for these environment IDs only: ${JSON.stringify(unique)}. Use t3_environment_links where available, then t3_environment_read to verify each exact ID. Report the device name and available actions for each verified match. Mark missing or unreachable devices separately. Do not substitute another device or change anything.`;
  return request.length <= 16000 ? request : null;
}

type Props = {
  dotName?: string;
  selected: EnvironmentId | null;
  select: (id: EnvironmentId) => void;
  onClose: () => void;
  draft: string;
  canDraft: boolean;
  insert: (value: string) => void;
};

export default function DotEnvironments({
  dotName,
  selected,
  select,
  onClose,
  draft,
  canDraft,
  insert,
}: Props) {
  const gt = useGT();
  const navigate = useNavigate();
  const { candidates, environment } = useAccessEnvironment(null);
  // Pin the choice for this dialog. Removal must never retarget an action.
  const [initial] = useState(() =>
    environment?.connection.phase === "connected"
      ? environment.environmentId
      : (candidates.find((c) => c.connection.phase === "connected")?.environmentId ??
        environment?.environmentId ??
        null),
  );
  const current = candidates.find((c) => c.environmentId === (selected ?? initial));
  const id = current?.environmentId;
  const online = current?.connection.phase === "connected";
  const setup = useAtomValue(mcpAppDialogRequestAtom);
  const [setupTarget, setSetupTarget] = useState<EnvironmentId | null>(null);
  const all = devicesDraft(
    candidates.filter((c) => c.connection.phase === "connected").map((c) => c.environmentId),
  );
  const setupButton = id && (
    <Button
      size="sm"
      variant={setupTarget === id ? "outline" : "default"}
      disabled={!online}
      onClick={() => {
        select(id);
        setSetupTarget(id);
        openDotSetup(id);
      }}
    >
      <T>Set up ChatGPT</T>
      <ArrowUpRight />
    </Button>
  );
  const check = id && online ? environmentDraft(id, "check", draft) : null;
  const actions = [
    ["projects", Folder, gt`List projects`],
    ["threads", ListChecks, gt`Review threads`],
    ["preferences", Settings2, gt`Show preferences`],
    ["links", Network, gt`Linked machines`],
    ["codex", MessageSquarePlus, gt`Use Codex CLI`],
    ["preferCodex", Settings2, gt`Prefer Codex CLI`],
    ["launch", MessageSquarePlus, gt`Start a thread`],
    ["change", SlidersHorizontal, gt`Change a preference`],
    ["custom", Pencil, draft ? gt`Use my draft` : gt`Write a request`],
  ] as const;
  // Keep the selection mounted while the native wizard owns the modal.
  if (setup) return null;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <WizardPopup>
        <WizardHeader
          title={dotName ? gt`Connect ${{ name: dotName }} to T3 Code` : gt`Connect Dot to T3 Code`}
        />
        <WizardPanel className="space-y-5">
          {candidates.length ? (
            <div className="space-y-3">
              <div role="group" aria-label={gt`T3 devices`} className="flex flex-col gap-1">
                {candidates.map((c) => (
                  <Button
                    key={c.environmentId}
                    size="sm"
                    className="justify-between"
                    aria-pressed={id === c.environmentId}
                    variant={id === c.environmentId ? "secondary" : "outline"}
                    onClick={() => select(c.environmentId)}
                  >
                    <span className="truncate">{settingsScopeEnvironmentLabel(c, candidates)}</span>
                    <span className="text-xs text-muted-foreground">
                      {c.connection.phase === "connected" ? (
                        <Grants id={c.environmentId} compact />
                      ) : (
                        c.connection.phase
                      )}
                    </span>
                  </Button>
                ))}
              </div>
              {id && current && online ? (
                <Grants key={id} id={id}>
                  {current.serverConfig?.environment.capabilities.mcpHostedApproval &&
                  hasCloudPublicConfig() ? (
                    <DotQuickSetup key={id} environment={current} fallback={setupButton} />
                  ) : (
                    setupButton
                  )}
                </Grants>
              ) : (
                <>
                  {setupButton}
                  <p role="status" className="text-xs text-muted-foreground">
                    {!id ? (
                      <T>Choose an available environment.</T>
                    ) : (
                      <T>Reconnect this machine in Environments to continue.</T>
                    )}
                  </p>
                </>
              )}
              {id && (
                <div className="flex flex-wrap gap-2">
                  {online && (
                    <Button
                      size="sm"
                      variant={setupTarget === id ? "default" : "outline"}
                      disabled={!canDraft || !check}
                      onClick={() => {
                        if (canDraft && check) insert(check);
                      }}
                    >
                      <ShieldCheck />
                      <T>Check access</T>
                    </Button>
                  )}
                  {all && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canDraft || !!draft}
                      onClick={() => {
                        if (canDraft && !draft) insert(all);
                      }}
                    >
                      <Network />
                      <T>Check all online devices</T>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      onClose();
                      void navigate({ to: "/settings/access", search: { machine: id } });
                    }}
                  >
                    <T>Manage access</T>
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm">
              <T>Add an environment in T3 to get started.</T>
            </p>
          )}
          {id && online && (
            <details className="space-y-2 border-t pt-4">
              <summary className="cursor-pointer text-sm font-medium">
                <T>Ask your Dot</T>
              </summary>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {actions.map(([key, Icon, label]) => {
                  const text = environmentDraft(id, key, draft);
                  return (
                    <Button
                      key={key}
                      variant="outline"
                      size="sm"
                      className="justify-start"
                      disabled={!canDraft || text === null}
                      onClick={() => {
                        if (canDraft && text !== null) insert(text);
                      }}
                    >
                      <Icon />
                      {label}
                    </Button>
                  );
                })}
              </div>
            </details>
          )}
          {id && online && (!canDraft || !check) && (
            <p role="status" className="text-xs text-muted-foreground">
              {!canDraft ? (
                <T>Finish the current Dot interaction before checking access.</T>
              ) : draft ? (
                <T>Send or save your draft before checking access.</T>
              ) : (
                <T>Choose a machine with a valid environment ID.</T>
              )}
            </p>
          )}
        </WizardPanel>
        <WizardFooter
          leading={
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onClose();
                void navigate({ to: "/settings/connections" });
              }}
            >
              <T>Manage environments</T>
            </Button>
          }
        >
          <Button size="sm" variant="outline" onClick={onClose}>
            <T>Done</T>
          </Button>
        </WizardFooter>
      </WizardPopup>
    </Dialog>
  );
}
