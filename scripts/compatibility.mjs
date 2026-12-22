import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { inspectApp, versionPattern } from "./detect.mjs";
import { prebuilt } from "./prebuilt.mjs";
import {
  installFolder,
  installKey,
  installedVersion,
  isRunning,
  publish,
  verifyBundle,
} from "./updates.mjs";

// Only use published packages from the installed Dot release. Never run downloaded
// source or silently change Dot versions when T3 updates.
export function compatibility(
  base,
  path,
  { inspect = inspectApp, running = isRunning, download = prebuilt, now = Date.now } = {},
) {
  const live = installFolder(base, { path });
  const parent = dirname(live);
  const journal = join(parent, ".compatibility.json");
  const key = installKey(path);
  let cached, retry, bootDeadline, archiveStamp, app;
  const read = () => (existsSync(journal) ? JSON.parse(readFileSync(journal, "utf8")) : undefined);
  function save(record) {
    writeFileSync(journal + ".tmp", JSON.stringify(record), { mode: 0o600 });
    renameSync(journal + ".tmp", journal);
  }
  function restore(trial, current) {
    const lock = join(parent, ".t3dotcode-lock");
    mkdirSync(lock, { mode: 0o700 });
    try {
      if (!/^Previous-[0-9]+-[a-f0-9-]+$/.test(trial.previous)) throw Error("Invalid backup");
      const backup = join(parent, trial.previous);
      const old = installedVersion(backup);
      if (
        old?.install !== key ||
        old.hash !== trial.oldHash ||
        verifyBundle(backup, { installed: true }) !== old.hash ||
        installedVersion(live)?.hash !== current.hash
      )
        throw Error("Compatibility backup changed");
      const failed = join(parent, "Failed-" + now() + "-" + current.hash.slice(0, 16));
      renameSync(live, failed);
      try {
        renameSync(backup, live);
      } catch (error) {
        renameSync(failed, live);
        throw error;
      }
      save({ blocked: current.hash, oldHash: old.hash, version: current.version });
      bootDeadline = undefined;
    } finally {
      rmSync(lock, { recursive: true, force: true });
    }
  }

  return async function reconcile(action = "check", version, connected) {
    const old = installedVersion(live);
    if (!old || old.install !== key) return false;
    const trial = read();
    if (trial?.hash === old.hash) {
      if (action === "healthy" && version === old.version) {
        rmSync(journal);
        bootDeadline = undefined;
      } else if (action === "check") {
        // Time only a real launch, never a night with the app closed.
        if (!running({ path })) bootDeadline = undefined;
        else if (bootDeadline === undefined) bootDeadline = now() + 90000;
        else if (now() >= bootDeadline) restore(trial, old);
      }
      return false;
    }
    if (action === "healthy") return false;
    if (action === "check") {
      // Avoid repeatedly parsing the ASAR on an unchanged installation.
      const archive = join(
        path,
        process.platform === "darwin" ? "Contents/Resources" : "resources",
        "app.asar",
      );
      const stat = statSync(archive);
      const stamp = [stat.ino, stat.size, stat.mtimeMs].join(":");
      if (stamp !== archiveStamp) {
        app = inspect(path);
        archiveStamp = stamp;
      }
      version = app.version;
    } else {
      app = inspect(path);
      archiveStamp = undefined;
    }
    if (
      !app.supported ||
      !versionPattern.test(version) ||
      version === old.version ||
      (action !== "prefetch" && app.version !== version)
    )
      return false;
    const tag = readFileSync(join(live, ".dot-version"), "utf8");
    // Older frontends cannot acknowledge a successful launch.
    if (!/^v\d+\.\d+\.\d+$/.test(tag) || tag.localeCompare("v1.6.3", "en", { numeric: true }) < 0)
      return false;
    const id = [old.hash, version, tag].join(":");
    if (retry?.id === id && retry.after > now()) return false;
    if (trial?.blocked && trial.oldHash === old.hash && trial.version === version) return false;

    if (cached?.id !== id) {
      retry = { id, after: now() + 15 * 60000 };
      if (verifyBundle(live, { installed: true }) !== old.hash) throw Error("Frontend changed");
      const target = await download(base, version, tag);
      if (!target) return false;
      cached = { id, target, hash: verifyBundle(target) };
      retry = undefined;
    }
    if (action === "prefetch" || (connected ? !connected() : running(app))) return false;
    const { target, hash } = cached;
    if (
      installedVersion(live)?.hash !== old.hash ||
      verifyBundle(live, { installed: true }) !== old.hash ||
      verifyBundle(target) !== hash ||
      readFileSync(join(target, ".t3-version"), "utf8") !== version ||
      readFileSync(join(target, ".dot-version"), "utf8") !== tag
    ) {
      cached = undefined;
      throw Error("Compatibility files changed");
    }
    const result = publish({
      base,
      app,
      live,
      target,
      running,
      inspect,
      reload: connected && { connected, previousHash: old.hash },
      beforeReplace(backup) {
        save({ hash, previous: basename(backup), oldHash: old.hash, version });
      },
    });
    bootDeadline = undefined;
    return result.state === "installed";
  };
}
