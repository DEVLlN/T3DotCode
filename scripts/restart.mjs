import { dotRelay } from "./dot-relay.mjs";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { compatibility } from "./compatibility.mjs";
import { prebuilt } from "./prebuilt.mjs";
import { inspectApp } from "./detect.mjs";
import {
  installKey,
  installedVersion,
  installFolder,
  isRunning,
  publish,
  verifyBundle,
} from "./updates.mjs";
import { fromApp, quitNormally, waitForExit, reopen } from "./restart-platform.mjs";

const repo = "DEVLlN/T3DotCode";
const stable = /^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
const base = join(homedir(), ".t3dotcode");

async function prepare(tag, app, temp, progress) {
  const metadata = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
  if (!metadata.ok) throw Error("Release check failed");
  const release = await metadata.json();
  if (release.draft !== false || release.prerelease !== false || release.tag_name !== tag)
    throw Error("Release changed");
  const packaged = await prebuilt(base, app.version, tag, release, progress);
  if (packaged) return packaged;
  progress?.("building");
  const asset = release.assets.find((a) => a.name === "T3DotCode.tar.gz");
  if (!asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest) || asset.size > 10_000_000)
    throw Error("No verified release package");
  const response = await fetch(
    `https://github.com/${repo}/releases/download/${tag}/T3DotCode.tar.gz`,
    { signal: AbortSignal.timeout(60000) },
  );
  if (!response.ok) throw Error("Download failed");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (
    bytes.length !== asset.size ||
    "sha256:" + createHash("sha256").update(bytes).digest("hex") !== asset.digest
  )
    throw Error("Release checksum mismatch");
  const file = join(temp, "release.tgz");
  writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
  const npm = resolve(
    dirname(process.execPath),
    process.platform === "win32" ? "node_modules/npm" : "../lib/node_modules/npm",
  );
  const tar = createRequire(import.meta.url)(join(npm, "node_modules/tar"));
  await tar.x({
    file,
    cwd: temp,
    strip: 1,
    strict: true,
    filter: (name, entry) =>
      entry.type === "File" &&
      /^T3DotCode\/(scripts|web)\/[a-zA-Z0-9._/-]+$/.test(name) &&
      !name.includes(".."),
  });
  const source = readFileSync(join(temp, "web/DotUpdates.tsx"), "utf8");
  if (!source.includes('export const dotVersion = "' + tag.slice(1) + '";'))
    throw Error("Mismatched release version");
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [join(temp, "scripts/setup.mjs"), "--version", app.version, "--print-target"],
    { cwd: temp, windowsHide: true, maxBuffer: 8_000_000 },
  );
  const target = stdout.trim().split("\n").at(-1);
  if (
    dirname(target) !== join(base, "frontends") ||
    !basename(target).startsWith(app.version + "-") ||
    readFileSync(join(target, ".dot-version"), "utf8") !== tag
  )
    throw Error("Unexpected build output");
  return target;
}

export function activate(
  { app, target, live, connected = () => true },
  platform = { quitNormally, waitForExit, isRunning, reopen },
) {
  let executable;
  try {
    return publish({
      base,
      app,
      target,
      live,
      running: platform.isRunning,
      inspect: platform.inspect,
      beforeSwitch() {
        if (!connected()) throw Error("Update cancelled");
        executable = platform.quitNormally(app);
        platform.waitForExit(app);
      },
    });
  } finally {
    // A rejected install restores the old folder. Never force a quit or launch a second copy.
    if (executable && !platform.isRunning(app) && existsSync(join(live, "index.html")))
      platform.reopen(executable);
  }
}

async function stage(path, tag, progress) {
  const app = inspectApp(path);
  const live = installFolder(base, app);
  const old = installedVersion(live);
  const previous = readFileSync(join(live, ".dot-version"), "utf8");
  if (
    !stable.test(previous) ||
    tag.localeCompare(previous, "en", { numeric: true }) <= 0 ||
    !app.supported ||
    old?.install !== installKey(path) ||
    verifyBundle(live, { installed: true }) !== old.hash
  )
    throw Error("Installation changed");
  const temp = mkdtempSync(join(base, "release-"));
  try {
    const target = await prepare(tag, app, temp, progress);
    if (
      installedVersion(live)?.hash !== old.hash ||
      verifyBundle(live, { installed: true }) !== old.hash
    )
      throw Error("Installation changed during build");
    return { app, live, target, tag, previousHash: old.hash, hash: verifyBundle(target) };
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

export function applyPrepared(prepared, connected, running = isRunning, inspect = inspectApp) {
  const { app, live, target, previousHash, hash } = prepared;
  if (!connected && running(app)) return false;
  if (
    installedVersion(live)?.hash !== previousHash ||
    verifyBundle(live, { installed: true }) !== previousHash ||
    verifyBundle(target) !== hash
  )
    throw Error("Update files changed");
  const result = publish({
    base,
    app,
    live,
    target,
    running,
    inspect,
    reload: connected && { connected, previousHash },
  });
  return result.state === "installed";
}

export function restartServer(
  path,
  prepareUpdate = stage,
  owns = fromApp,
  apply = applyPrepared,
  reconcile = compatibility(base, path),
) {
  const key = installKey(path);
  const port = 49152 + (parseInt(key.slice(0, 4), 16) % 16384);
  const origin = "t3code://app";
  let busy = false;
  let ready;
  let timer;
  function clear() {
    clearInterval(timer);
    ready = undefined;
  }
  function onQuit() {
    if (busy || !ready) return;
    try {
      // A normal quit installs the staged build without relaunching the app.
      if (apply(ready)) clear();
    } catch {
      clear();
    }
  }
  let checking;
  async function checkCompatibility(...args) {
    if (checking) await checking.catch(() => {});
    if (busy || ready || checking) return false;
    checking = reconcile(...args);
    try {
      return await checking;
    } finally {
      checking = undefined;
    }
  }
  const interval = setInterval(() => {
    if (!checking) void checkCompatibility().catch(() => {});
  }, 15000);
  interval.unref();
  let relay;
  const server = createServer(async (req, res) => {
    const dots = req.url === "/" + key + "/dots";
    const match = req.url.match(
      /^\/([a-f0-9]{20})\/(prefetch|startup|healthy)\/([0-9a-z.-]{1,64})$/,
    );
    const compat = match?.[1] === key;
    if (
      req.headers.host !== "127.0.0.1:" + port ||
      (req.headers.origin !== undefined && req.headers.origin !== origin) ||
      (!dots && !compat && !["/" + key, "/" + key + "/prepare", "/" + key + "/restart"].includes(req.url))
    )
      return res.writeHead(403).end();
    // Production T3 strips its own Origin and Sec-Fetch-* together. Require
    // the exact app socket even for discovery in that case. A browser's
    // foreign or opaque Origin must never be treated as the desktop.
    const stripped = req.headers.origin === undefined;
    if (stripped && Object.keys(req.headers).some((key) => key.startsWith("sec-fetch-")))
      return res.writeHead(403).end();
    const tag = req.headers["x-t3dotcode-update"];
    if (
      !["GET", "OPTIONS"].includes(req.method) &&
      (req.method !== "POST" || typeof tag !== "string" || !stable.test(tag))
    )
      return res.writeHead(400).end();
    if (stripped || req.method === "POST" || (dots && req.method === "GET")) {
      try {
        if (!owns(req.socket, { path })) return res.writeHead(403).end();
      } catch {
        return res.writeHead(403).end();
      }
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Cache-Control", "no-store");
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET, POST");
      res.setHeader("Access-Control-Allow-Headers", "X-T3DotCode-Update");
      return res.writeHead(204).end();
    }
    if (dots) {
      try {
        const marker = installedVersion(installFolder(base, {path}));
        if (!marker?.dotProvider || marker.install !== key) return res.writeHead(503).end();
        relay ??= dotRelay(join(base, "restart", key));
        return relay.desktop(req, res, marker.dotProvider.nonce);
      } catch {
        return res.writeHead(503).end();
      }
    }
    if (req.method === "GET") {
      res.setHeader("Access-Control-Expose-Headers", "X-T3DotCode-Stage, X-T3DotCode-Reload");
      res.setHeader("X-T3DotCode-Reload", "1");
      res.setHeader("X-T3DotCode-Stage", ready?.tag ?? "available");
      return res.writeHead(200).end("T3DotCode");
    }
    if (compat) {
      if (busy || ready) return res.writeHead(409).end();
      try {
        const changed = await checkCompatibility(
          match[2],
          match[3],
          () => !busy && !ready && !res.destroyed,
        );
        return res.writeHead(changed ? 201 : 204).end();
      } catch {
        return res.writeHead(503).end();
      }
    }
    if (busy) return res.writeHead(409).end();
    if (req.url.endsWith("/restart") && ready?.tag !== tag) return res.writeHead(409).end();
    // Stream only to clients that opt in. Older clients expect empty 202/204 responses.
    const stream = req.headers.accept === "application/x-ndjson";
    const progress = stream
      ? (value) => {
          if (!res.destroyed) res.write(JSON.stringify(value) + "\n");
        }
      : undefined;
    const finish = (status) => {
      if (!stream) return res.writeHead(status).end();
      res.end(JSON.stringify({ status }) + "\n");
    };
    busy = true;
    try {
      if (stream) {
        res.writeHead(200, { "Content-Type": "application/x-ndjson" });
        progress("preparing");
      }
      if (req.url.endsWith("/prepare")) {
        if (ready?.tag !== tag) {
          const next = await prepareUpdate(path, tag, progress);
          clear();
          ready = next;
          timer = setInterval(onQuit, 5000);
          timer.unref();
        }
        return finish(202);
      }
      // The original endpoint combines preparation and activation.
      const update = ready?.tag === tag ? ready : await prepareUpdate(path, tag, progress);
      progress?.("installing");
      if (!apply(update, () => !res.destroyed)) throw Error("Could not apply update");
      clear();
      finish(204);
    } catch {
      finish(500);
    } finally {
      busy = false;
    }
  });
  server.on("close", () => {
    relay?.close();
    clearInterval(interval);
    clear();
  });
  return server.listen(port, "127.0.0.1");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = dirname(import.meta.dirname);
  const { path } = JSON.parse(readFileSync(join(folder, "config.json"), "utf8"));
  if (installKey(path) !== basename(folder)) throw Error("Unexpected installation");
  restartServer(path);
}
