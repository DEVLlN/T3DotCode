// Keep the approved real directory path stable. T3 checks realpath on startup,
// so a "current" symlink or junction would break its trust check.
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  copyFileSync,
  writeFileSync,
  realpathSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { inspectApp, versionPattern } from "./detect.mjs";

export function installKey(path) {
  const normalized = process.platform === "win32" ? resolve(path).toLowerCase() : resolve(path);
  return createHash("sha256").update(normalized).digest("hex").slice(0, 20);
}
export function installFolder(base, app) {
  return join(base, "installs", installKey(app.path), "Frontend");
}
export function isRunning(app, platform = process.platform, run = execFileSync) {
  if (platform === "darwin") {
    const listing = run("/bin/ps", ["-ax", "-o", "comm="], { encoding: "utf8" });
    const bundle = app.path.match(/^(.+?\.app)(?:\/|$)/i)?.[1];
    if (!bundle) throw Error("Cannot identify the running Mac application.");
    return listing.split("\n").some((line) =>
      line
        .trim()
        .toLowerCase()
        .startsWith((bundle + "/Contents/").toLowerCase()),
    );
  }
  if (platform === "win32") {
    const root = process.env.SystemRoot || "C:\\Windows";
    const ps = join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const listing = run(
      ps,
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Get-Process -ErrorAction Stop | Where-Object { $_.ProcessName -like 'T3*' } | ForEach-Object { if (!$_.Path) { throw 'Unknown process path' }; $_.Path }",
      ],
      { encoding: "utf8", windowsHide: true },
    );
    const folder = app.path.replace(/\\resources(?:\\app\.asar)?$/i, "").toLowerCase() + "\\";
    return listing.split(/\r?\n/).some((line) => line.toLowerCase().startsWith(folder));
  }
  throw Error("Unsupported desktop platform.");
}
export function checkedDirectory(dir) {
  const stat = lstatSync(dir);
  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    realpathSync(dir) !== resolve(dir) ||
    (process.getuid && (stat.uid !== process.getuid() || stat.mode & 0o022))
  )
    throw Error("Unsafe update directory: " + dir);
}
const sha = (data) => createHash("sha256").update(data).digest("hex");
export function verifyBundle(dir, { installed = false } = {}) {
  checkedDirectory(dir);
  const index = readFileSync(join(dir, "index.html"), "utf8");
  const scripts = [...index.matchAll(/(?:src|href)=["']\.?\/?(assets\/[a-zA-Z0-9_.-]+)["']/g)].map(
    (m) => m[1],
  );
  if (
    !scripts.some((x) => x.endsWith(".js")) ||
    scripts.some((asset) => !existsSync(join(dir, asset)))
  )
    throw Error("Incomplete frontend build.");
  const hash = createHash("sha256");
  let bridge = false;
  function visit(root, prefix) {
    for (const file of readdirSync(root).sort()) {
      if (installed && !prefix && file === marker) continue;
      const name = join(root, file);
      const stat = lstatSync(name);
      if (stat.isSymbolicLink()) throw Error("Unexpected link in frontend.");
      if (stat.isDirectory()) {
        visit(name, prefix + file + "/");
        continue;
      }
      if (!stat.isFile() || stat.nlink !== 1) throw Error("Unexpected frontend entry.");
      const bytes = readFileSync(name);
      if (file.endsWith(".js") && bytes.includes("t3dotcode.connected")) bridge = true;
      hash.update(JSON.stringify([prefix + file, sha(bytes)]));
    }
  }
  visit(dir, "");
  if (!bridge) throw Error("Build is missing the Dot bridge.");
  return hash.digest("hex");
}
const marker = ".t3dotcode.json";
export function installedVersion(folder) {
  if (!existsSync(join(folder, marker))) return;
  checkedDirectory(folder);
  const info = JSON.parse(readFileSync(join(folder, marker), "utf8"));
  if (!versionPattern.test(info.version) || !info.install || !info.build)
    throw Error("Unrecognized frontend marker.");
  return info;
}
function copyTree(from, to) {
  mkdirSync(to, { mode: 0o700 });
  for (const file of readdirSync(from)) {
    const src = join(from, file),
      dst = join(to, file),
      stat = lstatSync(src);
    if (stat.isDirectory() && !stat.isSymbolicLink()) copyTree(src, dst);
    else if (stat.isFile() && stat.nlink === 1) copyFileSync(src, dst);
    else throw Error("Unsafe build entry.");
  }
}
export function publish({
  base,
  app,
  target,
  live = installFolder(base, app),
  running = isRunning,
  inspect = inspectApp,
  adoptHash,
  beforeSwitch,
  beforeReplace,
  reload,
}) {
  const parent = dirname(live),
    key = installKey(app.path);
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  checkedDirectory(parent);
  const lock = join(parent, ".t3dotcode-lock");
  mkdirSync(lock, { mode: 0o700 });
  const stage = join(parent, ".pending-" + randomUUID());
  const backup = join(parent, "Previous-" + Date.now() + "-" + randomUUID());
  try {
    const old = installedVersion(live);
    const exists = existsSync(live);
    if (exists) {
      checkedDirectory(live);
      if (
        old
          ? old.install !== key
          : !adoptHash || sha(readFileSync(join(live, "index.html"))) !== adoptHash
      )
        throw Error("Refusing to replace an unrelated frontend.");
      if (
        old?.build === basename(target) &&
        old.version === app.version &&
        existsSync(join(live, "index.html"))
      )
        return { live, state: "current" };
      if (!beforeSwitch && !reload && running(app)) return { live, state: "pending" };
    }
    const hash = verifyBundle(target);
    copyTree(target, stage);
    if (verifyBundle(stage) !== hash) throw Error("Staged files differ from the completed build.");
    writeFileSync(
      join(stage, marker),
      JSON.stringify({
        version: app.version, install: key, build: basename(target), hash,
        dotProvider: {
          node: process.execPath,
          script: join(base, "restart", key, "scripts", "dot-acp.mjs"),
          nonce: randomUUID(),
        },
      }),
      { flag: "wx", mode: 0o600 },
    );
    if (exists && beforeSwitch) {
      const current = inspect(app.path);
      if (!current.supported || current.version !== app.version)
        throw Error("T3 changed. Run setup again.");
      beforeSwitch();
    }
    const now = inspect(app.path);
    if (!now.supported || now.version !== app.version)
      throw Error("T3 changed during the build. Retry after its update finishes.");
    if (reload) {
      // T3 watches the parent for a replaced frontend folder. Only an explicit
      // request from that running frontend can switch without closing T3.
      if (
        !old ||
        old.hash !== reload.previousHash ||
        verifyBundle(live, { installed: true }) !== old.hash ||
        !reload.connected()
      )
        throw Error("Frontend changed or disconnected");
    } else if (exists && running(app)) return { live, state: "pending" };
    if (exists) {
      beforeReplace?.(backup);
      renameSync(live, backup);
    }
    try {
      renameSync(stage, live);
      if (verifyBundle(live, { installed: true }) !== hash || installedVersion(live)?.hash !== hash)
        throw Error("Installed frontend failed verification.");
    } catch (error) {
      if (!existsSync(stage) && existsSync(live)) renameSync(live, stage);
      if (exists) renameSync(backup, live);
      throw error;
    }
    return { live, state: "installed", backup: exists ? backup : null };
  } finally {
    rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
    rmSync(lock, { recursive: true, force: true });
  }
}
