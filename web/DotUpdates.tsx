import { useEffect, useState, useSyncExternalStore } from "react";
import { isElectron } from "~/env";
import { readLocalApi } from "~/localApi";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";

export const dotVersion = "1.1.0";
const repo = "DEVLlN/T3DotCode";
const day = 86_400_000;
const reminder = "t3dotcode.remind";
const versionPattern = /^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
type Release = { tag: string; notes: string };
type State = { release?: Release; checking?: boolean; error?: boolean; muted?: boolean };
let state: State = {};
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function setState(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

export function newerRelease(value: unknown): Release | undefined {
  if (
    !value ||
    typeof value !== "object" ||
    !("tag_name" in value) ||
    typeof value.tag_name !== "string" ||
    !versionPattern.test(value.tag_name) ||
    !("draft" in value) ||
    value.draft !== false ||
    !("prerelease" in value) ||
    value.prerelease !== false
  )
    throw Error("Expected a stable T3DotCode release");
  const current = dotVersion.split(".").map(Number);
  const next = value.tag_name.slice(1).split(".").map(Number);
  const part = next.findIndex((n, i) => n !== current[i]);
  if (part < 0 || next[part]! < current[part]!) return;
  return {
    tag: value.tag_name,
    notes: "body" in value && typeof value.body === "string" ? value.body.slice(0, 6000) : "",
  };
}

async function check() {
  if (state.checking) return;
  setState({ ...state, checking: true, error: false });
  try {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error("Release check failed");
    const release = newerRelease(await response.json());
    const [tag, until] = (localStorage.getItem(reminder) ?? "").split(":");
    setState({ release, muted: tag === release?.tag && Number(until) > Date.now() });
  } catch {
    // Keep a known update visible when GitHub is temporarily unreachable.
    setState({ ...state, checking: false, error: true });
  }
}

export function DotUpdateBadge() {
  const { release, muted } = useSyncExternalStore(subscribe, () => state);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!isElectron) return;
    void check();
    const timer = window.setInterval(check, day);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <>
      {release && !muted && (
        <Button
          size="xs-pill"
          className="ml-1 shrink-0"
          onClick={() => setOpen(true)}
          aria-label={`T3DotCode update ${release.tag}`}
        >
          Update
        </Button>
      )}
      {open && <DotUpdates onClose={() => setOpen(false)} />}
    </>
  );
}

// Only the installed desktop folder has an installation marker. Standalone
// builds and clients without the opt-in helper use the download instead.
async function restartEndpoint() {
  if (!isElectron || location.protocol !== "t3code:") return;
  const marker = await fetch("/.t3dotcode.json", { cache: "no-store" });
  if (!marker.ok) return;
  const { install } = await marker.json();
  if (typeof install !== "string" || !/^[a-f0-9]{20}$/.test(install)) return;
  const port = 49152 + (parseInt(install.slice(0, 4), 16) % 16384);
  const url = `http://127.0.0.1:${port}/${install}`;
  const response = await fetch(url, {
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(2500),
  });
  if (response.ok && (await response.text()) === "T3DotCode") return url;
}

export function DotUpdates({ onClose, refresh }: { onClose: () => void; refresh?: boolean }) {
  const { release, checking, error } = useSyncExternalStore(subscribe, () => state);
  const [failed, setFailed] = useState(false);
  const [endpoint, setEndpoint] = useState<string>();
  const [updating, setUpdating] = useState(false);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    if (release) void restartEndpoint().then(setEndpoint, () => setEndpoint(undefined));
  }, [release]);
  async function restart(url: string, tag: string) {
    setUpdating(true);
    try {
      const result = await fetch(url, {
        method: "POST",
        headers: { "X-T3DotCode-Update": tag },
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(20 * 60_000),
      });
      if (result.status !== 204) throw Error("Update unavailable");
      onClose();
    } catch {
      setManual(true);
    } finally {
      setUpdating(false);
    }
  }
  useEffect(() => {
    if (refresh) void check();
  }, [refresh]);
  const url =
    release && `https://github.com/${repo}/releases/download/${release.tag}/T3DotCode.zip`;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !updating) onClose();
      }}
    >
      <DialogPopup showCloseButton={!updating}>
        <DialogHeader>
          <DialogTitle>{release ? `T3DotCode ${release.tag}` : "T3DotCode updates"}</DialogTitle>
          <DialogDescription role="status">
            {updating
              ? "Preparing the update… T3 will restart when it’s ready."
              : checking
                ? "Checking GitHub…"
                : error
                  ? "Couldn’t check GitHub for updates."
                  : release
                    ? `Installed · v${dotVersion}`
                    : `You’re up to date · v${dotVersion}`}
          </DialogDescription>
        </DialogHeader>
        {release && (
          <DialogPanel className="text-sm">
            {release.notes && (
              <section>
                <h3 className="font-medium">What’s new</h3>
                <p className="mt-2 whitespace-pre-wrap break-words">{release.notes}</p>
              </section>
            )}
            {endpoint && !manual ? (
              !updating && <p>Save your work before restarting T3.</p>
            ) : (
              <p>
                {manual && "Automatic update unavailable. "}
                Extract the ZIP and run{" "}
                {navigator.platform.startsWith("Win") ? "T3DotCode.cmd" : "T3DotCode.command"}. Save
                your work before restarting T3.
              </p>
            )}
            {failed && (
              <p role="alert">
                Couldn’t open the download. Visit github.com/DEVLlN/T3DotCode/releases.
              </p>
            )}
          </DialogPanel>
        )}
        <DialogFooter>
          {error && (
            <Button variant="outline" onClick={check}>
              Retry
            </Button>
          )}
          {updating ? (
            <Button disabled>Updating…</Button>
          ) : release && url ? (
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  localStorage.setItem(reminder, release.tag + ":" + (Date.now() + day));
                  setState({ ...state, muted: true });
                  onClose();
                }}
              >
                Remind me later
              </Button>
              {endpoint && !manual ? (
                <Button onClick={() => void restart(endpoint, release.tag)}>
                  Update and Restart
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    const api = readLocalApi();
                    if (!api) return setFailed(true);
                    void api.shell.openExternal(url).catch(() => setFailed(true));
                  }}
                >
                  Download update
                </Button>
              )}
            </>
          ) : (
            <Button onClick={onClose}>Done</Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
