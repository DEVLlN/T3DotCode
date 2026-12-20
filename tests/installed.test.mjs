import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { detect, inspectApp, versionPattern } from "../scripts/detect.mjs";

function fixture(file, version, main) {
  const buffers = [];
  let offset = 0;
  function entry(text) {
    const data = Buffer.from(text);
    buffers.push(data);
    const node = { size: data.length, offset: String(offset) };
    offset += data.length;
    return node;
  }
  const tree = { files: { "package.json": entry(JSON.stringify({ name: "t3code", version })) } };
  let dir = tree;
  for (const part of ["apps", "desktop", "dist-electron"]) dir = dir.files[part] = { files: {} };
  dir.files["main.cjs"] = entry(main);
  const json = Buffer.from(JSON.stringify(tree));
  const header = Buffer.alloc(16);
  header.writeUInt32LE(4);
  header.writeUInt32LE(8 + json.length, 4);
  header.writeUInt32LE(4 + json.length, 8);
  header.writeUInt32LE(json.length, 12);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.concat([header, json, ...buffers]));
}
test("discovers installed channels without changing them and flags old apps", (t) => {
  const base = mkdtempSync(join(tmpdir(), "t3dotcode-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const mac = join(base, "T3 Code.app", "Contents", "Resources", "app.asar");
  const win = join(base, "T3 Code (Nightly)", "resources", "app.asar");
  const old = join(base, "T3 Code (Beta).app", "Contents", "Resources", "app.asar");
  const main = "customFrontend preview-get-config";
  fixture(mac, "0.1.17", main);
  fixture(win, "0.1.18-nightly.20261220.6533", main);
  fixture(old, "0.1.15", "preview-get-config");
  const before = [mac, win, old].map((x) => readFileSync(x));
  assert.equal(detect([base, base]).length, 3);
  assert.equal(
    inspectApp(join(base, "T3 Code (Nightly)", "T3 Code.exe")).version,
    "0.1.18-nightly.20261220.6533",
  );
  assert.equal(inspectApp(mac).supported, true);
  assert.equal(inspectApp(old).supported, false);
  assert.deepEqual(
    [mac, win, old].map((x) => readFileSync(x)),
    before,
  );
  writeFileSync(old, Buffer.alloc(16, 255));
  assert.throws(() => inspectApp(old), /Invalid app archive/);
  assert.equal(detect([base]).length, 2);
});
test("refuses non-version paths and channels", () => {
  for (const value of ["../main", "stable", "1.2.3/../../", "1.2.3-nightly.x", "v1.2.3"])
    assert.equal(versionPattern.test(value), false);
});
