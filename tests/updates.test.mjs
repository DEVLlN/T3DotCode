import { spawnSync } from "node:child_process";
import { taskCommand } from "../scripts/windows-task.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { publish, installedVersion, installFolder, isRunning } from "../scripts/updates.mjs";
import { agent, taskArguments } from "../scripts/follow.mjs";
function fixture(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "T3 test ")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const app = { path: join(base, "T3 Code.app"), version: "0.1.17", supported: true };
  const make = (version) => {
    const dir = join(base, "cache", version);
    mkdirSync(join(dir, "assets"), { recursive: true });
    writeFileSync(join(dir, "index.html"), '<script src="/assets/entry.js"></script>');
    writeFileSync(join(dir, "assets/entry.js"), "t3dotcode.connected " + version);
    return dir;
  };
  const args = { base, app, running: () => false, inspect: () => app, target: make(app.version) };
  return { args, make, app, base };
}
test("a real path survives upgrade and downgrade, with the previous files intact", (t) => {
  const { args, make, app, base } = fixture(t);
  const old = publish(args);
  assert.equal(old.state, "installed");
  assert.equal(publish(args).state, "current");
  assert.notEqual(
    installFolder(base, { path: app.path.replace(".app", " (Nightly).app") }),
    old.live,
  );
  const previous = args.target;
  app.version = "0.1.18";
  args.target = make(app.version);
  const updated = publish(args);
  assert.equal(realpathSync(updated.live), old.live);
  assert.equal(installedVersion(old.live).version, "0.1.18");
  assert.equal(installedVersion(updated.backup).version, "0.1.17");
  app.version = "0.1.17";
  args.target = previous;
  assert.equal(publish(args).state, "installed");
  assert.equal(installedVersion(old.live).version, "0.1.17");
});
test("an open app and a second upstream update both prevent switching", (t) => {
  const { args, make, app } = fixture(t);
  const { live } = publish(args);
  app.version = "0.1.19-nightly.20261221.1";
  args.target = make(app.version);
  assert.equal(publish({ ...args, running: () => true }).state, "pending");
  let n = 0;
  assert.equal(publish({ ...args, running: () => ++n === 2 }).state, "pending");
  assert.throws(
    () => publish({ ...args, inspect: () => ({ ...app, version: "0.1.20" }) }),
    /changed during/,
  );
  assert.equal(installedVersion(live).version, "0.1.17");
});
test("missing assets, missing bridge and unrelated folders never replace a trusted build", (t) => {
  const { args, make, app, base } = fixture(t);
  const { live } = publish(args);
  app.version = "0.1.19";
  args.target = make(app.version);
  const script = join(args.target, "assets", "entry.js");
  writeFileSync(script, "broken");
  assert.throws(() => publish(args), /missing the Dot bridge/);
  rmSync(script);
  assert.throws(() => publish(args), /Incomplete/);
  assert.equal(installedVersion(live).version, "0.1.17");
  const other = join(base, "other");
  mkdirSync(other);
  writeFileSync(join(other, "index.html"), "personal");
  assert.throws(() => publish({ ...args, live: other }), /unrelated/);
  assert.equal(readFileSync(join(other, "index.html"), "utf8"), "personal");
});
test("identifies the selected installation only, including paths with spaces", () => {
  const mac = { path: "/Applications/T3 Code.app" };
  const win = { path: "C:\\Apps\\T3 Code" };
  assert.equal(
    isRunning(mac, "darwin", () => "/Applications/T3 Code (Nightly).app/Contents/MacOS/T3 Code"),
    false,
  );
  assert.equal(
    isRunning(mac, "darwin", () => "/Applications/T3 Code.app/Contents/MacOS/T3 Code"),
    true,
  );
  assert.equal(
    isRunning(win, "win32", () => "C:\\Apps\\T3 CODE\\T3 Code.exe\r\n"),
    true,
  );
  assert.equal(
    isRunning(win, "win32", () => "C:\\Apps\\T3 Code (Beta)\\T3 Code.exe"),
    false,
  );
  assert.throws(
    () =>
      isRunning(win, "win32", () => {
        throw Error("Process check failed");
      }),
    /Process check failed/,
  );
});
test("per-user launch definitions preserve spaces and reserve a limited interactive Windows task", () => {
  const xml = agent("test", "/A & B/node", "/Application Support/setup.mjs", "/C/errors.log");
  assert.match(xml, /A &amp; B/);
  assert.match(xml, /<integer>600<\/integer>/);
  const args = taskArguments("test", "C:\\A B\\node.exe", "C:\\Foo Bar\\setup.mjs");
  assert.ok(
    args
      .at(-1)
      .endsWith(
        String.raw`\System32\wscript.exe" //B //NoLogo "C:\Foo Bar\background.js" "C:\A B\node.exe" refresh`,
      ),
  );
  assert.ok(taskCommand("C:\\A B\\node.exe", "C:\\Foo Bar\\restart.mjs").endsWith('" restart'));
  assert.ok(args.includes("LIMITED") && args.includes("/IT"));
  assert.throws(() => taskArguments("test", "%unsafe%", "script"), /Unsupported/);
});

test(
  "Windows launcher waits for Node and returns its exit code for each helper",
  { skip: process.platform !== "win32" },
  (t) => {
    const folder = mkdtempSync(join(tmpdir(), "Dot launcher "));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    const launcher = join(folder, "background.js");
    writeFileSync(launcher, readFileSync(new URL("../scripts/background.js", import.meta.url)));
    for (const [mode, entry, args] of [
      ["restart", "restart.mjs", []],
      ["refresh", "setup.mjs", ["--refresh"]],
    ]) {
      writeFileSync(
        join(folder, entry),
        `process.exit(JSON.stringify(process.argv.slice(2)) === '${JSON.stringify(args)}' ? 42 : 1)`,
      );
      const result = spawnSync(
        join(process.env.SystemRoot, "System32", "wscript.exe"),
        ["//B", "//NoLogo", launcher, process.execPath, mode],
        { timeout: 15000 },
      );
      assert.equal(result.status, 42, result.error?.message);
    }
  },
);

test("restart prepares the whole replacement before quitting, then reopens the verified build", async (t) => {
  const { activate } = await import("../scripts/restart.mjs");
  const { args, make, app } = fixture(t);
  const { live } = publish(args);
  const target = make("upgrade");
  let running = true;
  const events = [];
  const platform = {
    isRunning: () => running,
    inspect: () => app,
    quitNormally() {
      assert.equal(installedVersion(live).build, app.version);
      events.push("quit");
      return app.path;
    },
    waitForExit() {
      running = false;
    },
    reopen(path) {
      assert.equal(path, app.path);
      events.push(installedVersion(live).build);
    },
  };
  assert.throws(
    () => activate({ app, target, live, connected: () => false }, platform),
    /cancelled/,
  );
  assert.deepEqual(events, []);
  // Simulate damage between staging and the final installed-file check.
  assert.throws(
    () =>
      activate(
        { app, target, live },
        {
          ...platform,
          waitForExit() {
            running = false;
            const parent = dirname(live);
            const pending = readdirSync(parent).find((name) => name.startsWith(".pending-"));
            writeFileSync(join(parent, pending, "assets/entry.js"), "t3dotcode.connected damaged");
          },
        },
      ),
    /failed verification/,
  );
  assert.deepEqual(events, ["quit", app.version]);
  events.length = 0;
  running = true;
  const result = activate({ app, target, live }, platform);
  assert.deepEqual(events, ["quit", "upgrade"]);
  assert.equal(installedVersion(result.backup).build, app.version);
});

test("desktop discovery accepts stripped headers only from the selected T3 app", async (t) => {
  const { restartServer } = await import("../scripts/restart.mjs");
  const { installKey } = await import("../scripts/updates.mjs");
  const { get } = await import("node:http");
  const { app } = fixture(t);
  let owned = false;
  const server = restartServer(app.path, undefined, () => owned);
  t.after(() => server.close());
  await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
  const url = "http://127.0.0.1:" + server.address().port + "/" + installKey(app.path);
  const probe = (headers = {}) =>
    new Promise((resolve, reject) =>
      get(url, { headers }, (res) => {
        res.resume();
        resolve(res.statusCode);
      }).on("error", reject),
    );
  assert.equal(await probe(), 403);
  owned = true;
  assert.equal(await probe(), 200);
  assert.equal(await probe({ "sec-fetch-mode": "cors" }), 403);
  assert.equal(await probe({ origin: "null" }), 403);
  assert.equal(await probe({ origin: "https://example.org" }), 403);
});

test("restart refuses a foreign browser, unknown process and malformed version", async (t) => {
  const { restartServer } = await import("../scripts/restart.mjs");
  const { installKey } = await import("../scripts/updates.mjs");
  const { app } = fixture(t);
  let called = false;
  const server = restartServer(
    app.path,
    async () => {
      called = true;
    },
    () => false,
  );
  t.after(() => server.close());
  await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
  const url = "http://127.0.0.1:" + server.address().port + "/" + installKey(app.path);
  for (const [origin, tag, status] of [
    ["https://example.org", "v1.2.0", 403],
    ["t3code://app", "v1.2.0", 403],
    ["t3code://app", "v1.2.0/other", 400],
  ]) {
    const response = await fetch(url, {
      method: "POST",
      headers: { origin, "X-T3DotCode-Update": tag },
    });
    assert.equal(response.status, status);
  }
  assert.equal(called, false);
});

test("Restart later keeps T3 running and publishes only after a normal quit", async (t) => {
  const { applyPrepared } = await import("../scripts/restart.mjs");
  const { verifyBundle } = await import("../scripts/updates.mjs");
  const { args, make, app } = fixture(t);
  const { live } = publish(args);
  const target = make("next");
  const prepared = {
    app,
    live,
    target,
    previousHash: installedVersion(live).hash,
    hash: verifyBundle(target),
  };
  assert.equal(
    applyPrepared(
      prepared,
      undefined,
      () => true,
      () => app,
    ),
    false,
  );
  assert.equal(installedVersion(live).build, app.version);
  assert.equal(
    applyPrepared(
      prepared,
      undefined,
      () => false,
      () => app,
    ),
    true,
  );
  assert.equal(installedVersion(live).build, "next");
});

test("preparing never requests a quit, and Restart now reuses only the selected build", async (t) => {
  const { restartServer } = await import("../scripts/restart.mjs");
  const { installKey } = await import("../scripts/updates.mjs");
  const { app } = fixture(t);
  const events = [];
  const server = restartServer(
    app.path,
    async (_, tag) => {
      events.push("prepare");
      return { tag };
    },
    () => true,
    (build, connected) => {
      assert.equal(connected(), true);
      events.push(build.tag);
      return true;
    },
  );
  t.after(() => server.close());
  await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
  const url = "http://127.0.0.1:" + server.address().port + "/" + installKey(app.path);
  const origin = "t3code://app";
  const send = (action, tag) =>
    fetch(url + action, { method: "POST", headers: { origin, "X-T3DotCode-Update": tag } });
  assert.equal((await send("/prepare", "v1.3.0")).status, 202);
  assert.equal(
    (await fetch(url, { headers: { origin } })).headers.get("X-T3DotCode-Stage"),
    "v1.3.0",
  );
  assert.equal((await send("/restart", "v1.4.0")).status, 409);
  assert.deepEqual(events, ["prepare"]);
  assert.equal((await send("/restart", "v1.3.0")).status, 204);
  assert.deepEqual(events, ["prepare", "v1.3.0"]);
});

test("live reload requires a connected client and replaces the watched folder without quitting", async (t) => {
  const { applyPrepared } = await import("../scripts/restart.mjs");
  const { verifyBundle } = await import("../scripts/updates.mjs");
  const { args, make, app } = fixture(t);
  const { live } = publish(args);
  const target = make("next");
  const prepared = {
    app,
    live,
    target,
    previousHash: installedVersion(live).hash,
    hash: verifyBundle(target),
  };
  assert.throws(
    () =>
      applyPrepared(
        prepared,
        () => false,
        () => true,
        () => app,
      ),
    /disconnected/,
  );
  assert.equal(installedVersion(live).build, app.version);
  assert.equal(
    applyPrepared(
      prepared,
      () => true,
      () => true,
      () => app,
    ),
    true,
  );
  assert.equal(installedVersion(live).build, "next");
});

test("update progress streams before completion and fails closed on an interrupted download", async (t) => {
  const { restartServer } = await import("../scripts/restart.mjs");
  const { updateStatus } = await import("../web/dotUpdateProgress.ts");
  const { app } = fixture(t);
  const gate = Promise.withResolvers();
  const server = restartServer(
    app.path,
    async (_, tag, report) => {
      report(37);
      await gate.promise;
      report(100);
      report("verifying");
      return { tag };
    },
    () => true,
    () => true,
  );
  t.after(() => server.close());
  await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
  const { installKey } = await import("../scripts/updates.mjs");
  const url = "http://127.0.0.1:" + server.address().port + "/" + installKey(app.path);
  const response = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(5000),
    headers: {
      origin: "t3code://app",
      Accept: "application/x-ndjson",
      "X-T3DotCode-Update": "v1.6.2",
    },
  });
  const stages = [];
  const status = await updateStatus(response, (event) => {
    stages.push(event);
    if (event === 37) gate.resolve();
  });
  assert.equal(status, 204);
  assert.deepEqual(stages, ["preparing", 37, 100, "verifying", "installing"]);
  const incomplete = new Response("100\n", { headers: { "Content-Type": "application/x-ndjson" } });
  await assert.rejects(
    updateStatus(incomplete, () => {}),
    /connection lost/,
  );
  assert.equal(await updateStatus(new Response(null, { status: 202 }), () => {}), 202);
});

test("T3 compatibility stages ahead, confirms startup, and rolls back a failed boot once", async (t) => {
  const { compatibility } = await import("../scripts/compatibility.mjs");
  const { args, app, base, make } = fixture(t);
  const mark = (dir, version) => {
    writeFileSync(join(dir, ".dot-version"), "v1.6.3");
    writeFileSync(join(dir, ".t3-version"), version);
    return dir;
  };
  mark(args.target, app.version);
  const { live } = publish(args);
  let time = 0,
    downloads = 0;
  const options = {
    inspect: () => ({ ...app }),
    running: () => true,
    now: () => time,
    download: async (_, version, tag) => {
      assert.equal(tag, "v1.6.3");
      downloads++;
      return version === "0.1.20" ? undefined : mark(make(version), version);
    },
  };
  const check = compatibility(base, app.path, options);
  await check("prefetch", "0.1.18");
  assert.equal(installedVersion(live).version, "0.1.17");
  assert.equal(await check("startup", "0.1.18", () => true), false);
  app.version = "0.1.18";
  assert.equal(await check("startup", app.version, () => false), false);
  assert.equal(await check("startup", app.version, () => true), true);
  assert.equal(downloads, 1);
  await check("healthy", app.version);
  assert.equal(installedVersion(live).version, "0.1.18");
  app.version = "0.1.19";
  await check("startup", app.version, () => true);
  const restarted = compatibility(base, app.path, options);
  await restarted("healthy", "0.1.18");
  await restarted();
  time += 91000;
  await restarted();
  assert.equal(installedVersion(live).version, "0.1.18");
  assert.equal(await restarted("startup", app.version, () => true), false);
  app.version = "0.1.20";
  assert.equal(await restarted("startup", app.version, () => true), false);
  assert.equal(installedVersion(live).version, "0.1.18");
  assert.equal(downloads, 3);
});
