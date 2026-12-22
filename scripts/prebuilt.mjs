import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { versionPattern } from "./detect.mjs";
import { verifyBundle } from "./updates.mjs";

const repo = "DEVLlN/T3DotCode";

function tar() {
  const npm = resolve(
    dirname(process.execPath),
    process.platform === "win32" ? "node_modules/npm" : "../lib/node_modules/npm",
  );
  return createRequire(import.meta.url)(join(npm, "node_modules/tar"));
}

export function packageName(version) {
  if (!versionPattern.test(version)) throw Error("Invalid T3 version");
  return "T3DotCode-web-" + version + ".tar.gz";
}

export async function pack(target, output) {
  const version = readFileSync(join(target, ".t3-version"), "utf8");
  verifyBundle(target);
  await tar().c(
    { cwd: target, file: join(output, packageName(version)), gzip: true, portable: true },
    ["."],
  );
}

// Only an absent exact match permits a source build. Never fall back on a bad digest.
export async function prebuilt(base, version, tag, release, progress) {
  const name = packageName(version);
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw Error("Invalid add-on version");
  if (!release) {
    const metadata = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (metadata.status === 404) return;
    if (!metadata.ok) throw Error("Cannot check release packages: HTTP " + metadata.status);
    release = await metadata.json();
  }
  if (release.draft !== false || release.prerelease !== false || release.tag_name !== tag)
    throw Error("Unexpected release");
  const asset = release.assets.find((a) => a.name === name);
  if (!asset) return;
  if (
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size < 1 ||
    asset.size > 256_000_000
  )
    throw Error("Invalid frontend package metadata");

  const root = join(base, "frontends");
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const temp = mkdtempSync(join(root, ".download-"));
  try {
    console.log("Downloading verified interface for T3 Code", version);
    progress?.(0);
    const response = await fetch(`https://github.com/${repo}/releases/download/${tag}/${name}`, {
      signal: AbortSignal.timeout(180000),
    });
    if (!response.ok) throw Error("Frontend download failed");
    const bytes = Buffer.allocUnsafe(asset.size);
    let current = 0,
      received = 0,
      reported = 0;
    for await (const chunk of response.body) {
      if (received + chunk.length > bytes.length) throw Error("Frontend exceeds expected size");
      bytes.set(chunk, received);
      received += chunk.length;
      const percent = Math.floor((100 * received) / bytes.length);
      if (percent !== current) progress?.(percent);
      current = percent;
      if (percent >= reported + 5 || percent === 100) {
        console.log("Downloading interface: " + percent + "%");
        reported = percent;
      }
    }
    if (received !== bytes.length) throw Error("Incomplete frontend download");
    progress?.("verifying");
    console.log("Checking and unpacking interface…");
    if ("sha256:" + createHash("sha256").update(bytes).digest("hex") !== asset.digest)
      throw Error("Frontend checksum mismatch");
    const file = join(temp, "web.tgz");
    writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
    const cwd = join(temp, "web");
    mkdirSync(cwd, { mode: 0o700 });
    await tar().x({
      file,
      cwd,
      strict: true,
      noChmod: true,
      filter: (path, entry) =>
        ["File", "Directory"].includes(entry.type) &&
        !path.startsWith("/") &&
        !/[\\:]/.test(path) &&
        !path.split("/").includes(".."),
    });
    if (
      readFileSync(join(cwd, ".t3-version"), "utf8") !== version ||
      readFileSync(join(cwd, ".dot-version"), "utf8") !== tag ||
      existsSync(join(cwd, ".t3dotcode.json"))
    )
      throw Error("Package does not match this installation");
    const hash = verifyBundle(cwd);
    const target = join(root, version + "-" + hash.slice(0, 16));
    if (!existsSync(target)) renameSync(cwd, target);
    else if (verifyBundle(target) !== hash) throw Error("Cached frontend changed");
    return target;
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}
