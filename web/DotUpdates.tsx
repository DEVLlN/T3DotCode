import { useEffect, useState, useSyncExternalStore } from "react";
import { stages, updateStatus, type UpdateProgress } from "./dotUpdateProgress";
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

export const dotVersion = "1.6.3";
const repo = "DEVLlN/T3DotCode";
const day = 86_400_000;
const reminder = "t3dotcode.remind";
const versionPattern = /^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
type Release = { tag: string; notes: string };
type State = {
  preparing?: boolean;
  progress?: UpdateProgress;
  ready?: boolean;
  updateFailed?: boolean;
  release?: Release;
  checking?: boolean;
  error?: boolean;
  muted?: boolean;
};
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
  if (state.checking || state.progress !== undefined || state.ready) return;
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
    if (state.progress !== undefined || state.ready) return;
    setState({ release, muted: tag === release?.tag && Number(until) > Date.now() });
  } catch {
    // Keep a known update visible when GitHub is temporarily unreachable.
    setState({ ...state, checking: false, error: true });
  }
}

export function DotUpdateBadge() {
  const { release, muted, progress, ready } = useSyncExternalStore(subscribe, () => state);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!isElectron) return;
    void check();
    const timer = window.setInterval(check, day);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <>
      {release && (!muted || progress !== undefined || ready) && (
        <Button
          size="xs-pill"
          className="ml-1 shrink-0"
          onClick={() => setOpen(true)}
          aria-label={
            ready
              ? "Apply T3DotCode update"
              : progress !== undefined
                ? "Preparing update"
                : `T3DotCode update ${release.tag}`
          }
        >
          {ready
            ? "Apply"
            : typeof progress === "number"
              ? `${progress}%`
              : progress !== undefined
                ? "Updating…"
                : "Update"}
        </Button>
      )}
      {open && <DotUpdates onClose={() => setOpen(false)} />}
    </>
  );
}

// Only the installed desktop folder has an installation marker. Standalone
// builds and clients without the opt-in helper use the download instead.
async function helperUrl() {
  if (!isElectron || location.protocol !== "t3code:") return;
  const marker = await fetch("/.t3dotcode.json", { cache: "no-store" });
  if (!marker.ok) return;
  const { install } = await marker.json();
  if (typeof install !== "string" || !/^[a-f0-9]{20}$/.test(install)) return;
  const port = 49152 + (parseInt(install.slice(0, 4), 16) % 16384);
  return `http://127.0.0.1:${port}/${install}`;
}

async function restartEndpoint() {
  const url = await helperUrl();
  if (!url) return;
  const response = await fetch(url, {
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(2500),
  });
  if (response.ok && (await response.text()) === "T3DotCode")
    return {
      url,
      reload: response.headers.get("X-T3DotCode-Reload") === "1",
      stage: response.headers.get("X-T3DotCode-Stage"),
    };
}

// The build version is baked in, so an old window cannot acknowledge files
// that have just replaced its own on disk.
const builtFor = "__T3DOT_BUILD_VERSION__";
export function useDotCompatibility() {
  useEffect(() => {
    const desktop = window.desktopBridge;
    if (!isElectron || !desktop?.getUpdateState || location.protocol !== "t3code:") return;
    const controller = new AbortController();
    const startup = new AbortController();
    const protectWork = () => startup.abort();
    if (performance.now() > 15000 || navigator.userActivation?.hasBeenActive) protectWork();
    window.addEventListener("pointerdown", protectWork, true);
    window.addEventListener("keydown", protectWork, true);
    const url = helperUrl().catch(() => undefined);
    async function notify(action: "healthy" | "startup" | "prefetch", version: string) {
      const endpoint = await url;
      if (!endpoint) return;
      const signal = action === "startup" ? startup.signal : controller.signal;
      const response = await fetch(endpoint + "/" + action + "/" + encodeURIComponent(version), {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        headers: { "X-T3DotCode-Update": "v" + dotVersion },
        signal: AbortSignal.any([
          signal,
          AbortSignal.timeout(action === "healthy" ? 10000 : 210000),
        ]),
      });
      if (!response.ok) throw Error("Compatibility check unavailable");
      if (response.status === 201 && !signal.aborted)
        window.setTimeout(() => {
          if (!signal.aborted) window.location.reload();
        }, 2000);
    }
    let lastDownload: string | undefined;
    function prefetch(state: { downloadedVersion: string | null }) {
      if (!state.downloadedVersion || state.downloadedVersion === lastDownload) return;
      lastDownload = state.downloadedVersion;
      void notify("prefetch", lastDownload).catch(() => {});
    }
    const unsubscribe = desktop.onUpdateState?.(prefetch);
    void desktop
      .getUpdateState()
      .then(async (state) => {
        if (state.currentVersion === builtFor) {
          // The per-user service may still be starting after sign-in.
          for (let attempt = 0; attempt < 4 && !controller.signal.aborted; attempt++) {
            try {
              await notify("healthy", builtFor);
              break;
            } catch {
              if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 12000));
            }
          }
        } else if (!startup.signal.aborted) {
          await notify("startup", state.currentVersion);
        }
        prefetch(state);
      })
      .catch(() => {});
    return () => {
      controller.abort();
      startup.abort();
      unsubscribe?.();
      window.removeEventListener("pointerdown", protectWork, true);
      window.removeEventListener("keydown", protectWork, true);
    };
  }, []);
}

export function DotUpdates({ onClose, refresh }: { onClose: () => void; refresh?: boolean }) {
  const { release, checking, error, preparing, progress, ready, updateFailed } =
    useSyncExternalStore(subscribe, () => state);
  const [failed, setFailed] = useState(false);
  const [endpoint, setEndpoint] = useState<Awaited<ReturnType<typeof restartEndpoint>>>();
  const updating = progress !== undefined && !preparing;
  const percent = typeof progress === "number" ? progress : undefined;
  const [automatic, setAutomatic] = useState(false);
  const [probing, setProbing] = useState(true);
  useEffect(() => {
    if (!release) return;
    let active = true;
    void restartEndpoint()
      .catch(() => undefined)
      .then((helper) => {
        if (!active) return;
        setEndpoint(helper);
        setProbing(false);
        if (state.progress === undefined && state.release === release)
          setState({ ...state, ready: helper?.stage === release.tag });
      });
    return () => {
      active = false;
    };
  }, [release]);
  async function install(url: string, tag: string, mode: "prepare" | "restart" | "auto") {
    const defer = mode === "prepare";
    if (state.progress !== undefined) return;
    setState({
      ...state,
      checking: false,
      muted: false,
      preparing: defer,
      progress: mode === "restart" ? "installing" : "preparing",
      updateFailed: false,
      ready: false,
      error: false,
    });
    try {
      const result = await fetch(mode === "auto" ? url : url + "/" + mode, {
        method: "POST",
        headers: { "X-T3DotCode-Update": tag, Accept: "application/x-ndjson" },
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(20 * 60_000),
      });
      const status = await updateStatus(result, (progress) => setState({ ...state, progress }));
      if (status !== (defer ? 202 : 204)) throw Error("Update unavailable");
      setState({
        ...state,
        progress: !defer && endpoint?.reload ? "reloading" : undefined,
        preparing: false,
        ready: defer,
      });
      if (!defer && endpoint?.reload) {
        // T3 normally force-reloads within 300 ms. Cover hosts without a watcher.
        window.setTimeout(() => window.location.reload(), 2000);
      }
    } catch {
      setState({
        ...state,
        progress: undefined,
        preparing: false,
        ready: false,
        updateFailed: true,
      });
    }
  }
  useEffect(() => {
    if (refresh) void check();
  }, [refresh]);
  const windows = navigator.platform.startsWith("Win");
  const url =
    release &&
    `https://github.com/${repo}/releases/download/${release.tag}/${windows ? "T3DotCode-Setup.cmd" : "T3DotCode.zip"}`;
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
            {progress !== undefined
              ? typeof progress === "number"
                ? "Downloading update…"
                : stages[progress]
              : ready
                ? endpoint?.reload
                  ? "Save your drafts before reloading."
                  : "Ready to install. Restart now or quit T3 when you’re done."
                : checking
                  ? "Checking GitHub…"
                  : error
                    ? "Couldn’t check GitHub for updates."
                    : release
                      ? `Installed · v${dotVersion}`
                      : `You’re up to date · v${dotVersion}`}
          </DialogDescription>
        </DialogHeader>
        {(progress !== undefined || checking) && (
          <DialogPanel className="flex items-center gap-3">
            <div
              role="progressbar"
              aria-label="T3DotCode update"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
            >
              <div
                className={
                  percent === undefined
                    ? "h-full w-full rounded-full bg-primary/40 motion-safe:animate-pulse"
                    : "h-full rounded-full bg-primary motion-safe:transition-[width]"
                }
                style={percent === undefined ? undefined : { width: `${percent}%` }}
              />
            </div>
            {percent !== undefined && (
              <span className="text-xs font-medium tabular-nums">{percent}%</span>
            )}
          </DialogPanel>
        )}
        {release && !checking && !updating && !preparing && !ready && (
          <DialogPanel className="text-sm">
            {release.notes && (
              <section>
                <h3 className="font-medium">What’s new</h3>
                <p className="mt-2 whitespace-pre-wrap break-words">{release.notes}</p>
              </section>
            )}
            {updateFailed && <p role="alert">Update failed. Download the release or retry.</p>}
            {endpoint?.reload && !updateFailed ? (
              <p>Save your drafts. Only the interface will reload.</p>
            ) : endpoint?.stage && !updateFailed ? (
              <label className="flex items-center gap-2 mt-3">
                <input
                  type="checkbox"
                  checked={automatic}
                  onChange={(event) => setAutomatic(event.target.checked)}
                />
                Restart automatically when ready
              </label>
            ) : endpoint && !updateFailed ? (
              <p>Save your work before restarting T3.</p>
            ) : (
              !probing && (
                <p>
                  {windows
                    ? "Run T3DotCode-Setup.cmd."
                    : "Extract the ZIP and run T3DotCode.command."}
                </p>
              )
            )}
            {failed && (
              <p role="alert">
                Couldn’t open the download. Visit github.com/DEVLlN/T3DotCode/releases.
              </p>
            )}
          </DialogPanel>
        )}
        {!updating && (
          <DialogFooter>
            {updateFailed && endpoint && (
              <Button variant="outline" onClick={() => setState({ ...state, updateFailed: false })}>
                Retry
              </Button>
            )}
            {error && !updateFailed && (
              <Button variant="outline" onClick={check}>
                Retry
              </Button>
            )}
            {preparing ? (
              <Button onClick={onClose}>Keep working</Button>
            ) : ready && endpoint && release ? (
              <>
                <Button variant="ghost" onClick={onClose}>
                  {endpoint.reload ? "Later" : "Restart later"}
                </Button>
                <Button onClick={() => void install(endpoint.url, release.tag, "restart")}>
                  {endpoint.reload ? "Reload now" : "Restart now"}
                </Button>
              </>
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
                  {endpoint?.reload ? "Later" : "Remind me later"}
                </Button>
                {endpoint?.reload && !updateFailed && (
                  <Button
                    variant="outline"
                    onClick={() => void install(endpoint.url, release.tag, "prepare")}
                  >
                    Install on quit
                  </Button>
                )}
                {probing ? (
                  <Button disabled>Checking…</Button>
                ) : endpoint && !updateFailed ? (
                  <Button
                    onClick={() =>
                      void install(
                        endpoint.url,
                        release.tag,
                        endpoint.stage && !automatic && !endpoint.reload ? "prepare" : "auto",
                      )
                    }
                  >
                    {endpoint.reload
                      ? "Update and reload"
                      : endpoint.stage && !automatic
                        ? "Update"
                        : "Update and Restart"}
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
        )}
      </DialogPopup>
    </Dialog>
  );
}
