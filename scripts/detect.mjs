import { openSync, closeSync, readSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname, basename } from "node:path";
import { homedir } from "node:os";

export const versionPattern = /^\d+\.\d+\.\d+(?:-nightly\.\d{8}\.\d+)?$/;

// Read just the manifest and menu implementation. No ASAR unpacking, edits,
// app launches, registry changes, process injection or user settings access.
export function inspectArchive(path) {
  const fd = openSync(path, "r");
  try {
    const read = (offset, length, max) => {
      if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        !Number.isSafeInteger(length) ||
        length < 1 ||
        length > max
      )
        throw Error("Invalid app archive");
      const data = Buffer.alloc(length);
      if (readSync(fd, data, 0, length, offset) !== length) throw Error("Incomplete app archive");
      return data;
    };
    const header = read(0, 16, 16);
    const base = 8 + header.readUInt32LE(4);
    const tree = JSON.parse(read(16, header.readUInt32LE(12), 32 * 1024 * 1024));
    const file = (name, max) => {
      const entry = name.split("/").reduce((node, part) => node?.files?.[part], tree);
      if (!entry?.offset || entry.unpacked || entry.link)
        throw Error("Unrecognized desktop layout");
      return read(base + Number(entry.offset), entry.size, max);
    };
    const pkg = JSON.parse(file("package.json", 1024 * 1024));
    if (!/^t3code(?:-nightly)?$/i.test(pkg.name) || !versionPattern.test(pkg.version))
      throw Error("Unrecognized T3 version");
    const main = file("apps/desktop/dist-electron/main.cjs", 48 * 1024 * 1024);
    return {
      version: pkg.version,
      supported: main.includes("customFrontend") && main.includes("preview-get-config"),
    };
  } finally {
    closeSync(fd);
  }
}

export function inspectApp(input) {
  let path = resolve(
    input
      .trim()
      .replace(/^"(.*)"$/, "$1")
      .replace(/^'(.*)'$/, "$1")
      .replaceAll("\\ ", " "),
  );
  if (/\.exe$/i.test(path)) path = dirname(path);
  const archive = [
    join(path, "Contents/Resources/app.asar"),
    join(path, "resources/app.asar"),
    join(path, "app.asar"),
    path,
  ].find((file) => basename(file) === "app.asar" && existsSync(file) && statSync(file).isFile());
  if (!archive) throw Error("Choose an installed T3 Code .app, .exe or its application folder.");
  return { path, ...inspectArchive(archive) };
}

export function detect(
  roots = process.platform === "win32"
    ? [
        process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs"),
        process.env.LOCALAPPDATA,
        process.env.ProgramFiles,
        process.env["ProgramFiles(x86)"],
        process.env.ProgramW6432,
      ]
    : ["/Applications", join(homedir(), "Applications")],
) {
  const apps = [];
  for (const root of new Set(roots.filter(Boolean))) {
    let entries;
    try {
      entries = readdirSync(root);
    } catch {
      continue;
    }
    for (const entry of entries.filter((name) => /^t3[ ._-]*code/i.test(name))) {
      try {
        apps.push(inspectApp(join(root, entry)));
      } catch {
        /* Unrelated folder or nonstandard app. */
      }
    }
  }
  return apps;
}
