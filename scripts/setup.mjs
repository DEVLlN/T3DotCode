import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { prebuilt } from "./prebuilt.mjs";
import { activate } from "./restart.mjs";
import { configureRestart } from "./restart-service.mjs";
import { pipeline } from "node:stream/promises";
import { homedir } from "node:os";
import { basename, join, dirname, resolve, delimiter } from "node:path";
import { createInterface } from "node:readline/promises";
import { installedVersion, installFolder, publish, installKey, isRunning } from "./updates.mjs";
import { repairWindowsTask } from "./windows-task.mjs";
import { manage } from "./follow.mjs";
import { build } from "./build.mjs";
import { kit, overlay } from "./overlay.mjs";
import { detect, inspectApp, versionPattern } from "./detect.mjs";

const releases = {
  nightly6885: {
    version: "0.1.19-nightly.20261227.6885",
    commit: "8f88ab7b7c497713360bb7b6cd888e9d49809b8a",
    sha: "53462d22a90f119b142a9eeba425ae17851c9ea9cb0c64bde50f3a81e27ef45b",
  },
  nightly6859: {
    version: "0.1.19-nightly.20261227.6859",
    commit: "e642c1fa8fc2a4ee34376427185afc6b5859538d",
    sha: "23434a9d3e04e25612c28f83f584ac6f8832d0fab74ac8f3422e74925a4a95da",
  },
  nightly6683: {
    version: "0.1.18-nightly.20261223.6683",
    commit: "2a1be26af11892c2cd896117d46f34f7967fba1b",
    sha: "c639532773a72d54369f0dd036e11da1479923dfddcb88f6e3d744aa23e0d9dc",
  },
  stable018: {
    version: "0.1.18",
    commit: "54edf6af83e72fefa86c2977afdd762b9075101c",
    sha: "915ef52299d9e83727f94eb292eba904a04f285bc705bd23a56189f351f8fdbf",
  },
  nightly6600: {
    version: "0.1.18-nightly.20261222.6600",
    commit: "a382090f2ed007cf861630b380e9dbc989076749",
    sha: "a4acad501ebbe7a73be8f5378c5db8a1067fef15c47769bfb8a81b3aca067b10",
  },
  nightly6587: {
    version: "0.1.18-nightly.20261221.6587",
    commit: "e6cb4d2b65827c6501f672e31905e6acb7667c6a",
    sha: "03256ec1a6fd9ad5d4e5e992a9339e43b06f9daf81e3bec29862510ed3199bed",
  },
  nightly6574: {
    version: "0.1.18-nightly.20261221.6574",
    commit: "c6b578420ec0d035e2099dfa5102ec4858cff68f",
    sha: "6c3a75a0a8f309bdd48f4f34edb468928f7762a40b9153b80f800b8e78098eef",
  },
  previous: {
    version: "0.1.17-nightly.20261216.6329",
    commit: "9bb27ecf608bc87096d985f44abdd5e7f2389ac2",
    sha: "d2c1766bf3389719cb8d66b81b22ae0c1f6104b533f772e05bbc4f90d9a7a27a",
  },
  stable: {
    version: "0.1.17",
    commit: "7d83e0cad934e53da313b1e4e410695d9706669d",
    sha: "931ff8944b48ba7a98a7ab35d541db33b471f3b101d29c8cd5fe8f6fd18634db",
  },
  nightly: {
    version: "0.1.18-nightly.20261220.6533",
    commit: "5ee2fad260e5ab976675584034300936e236bd93",
    sha: "cd78838617413133f8c5c65a933f439914457ddf76e7305d3b0e4cf6eed9aafb",
  },
};
const win = process.platform === "win32";
const base = join(homedir(), ".t3dotcode");
const npm = resolve(
  dirname(process.execPath),
  win ? "node_modules/npm" : "../lib/node_modules/npm",
);
const tar = createRequire(import.meta.url)(join(npm, "node_modules/tar"));

async function source(release, directory) {
  const archive = join(directory, "source.tgz");
  console.log("Downloading matching upstream source", release.version);
  const response = await fetch(
    "https://codeload.github.com/pingdotgg/t3code/tar.gz/" + release.commit,
    { redirect: "error", signal: AbortSignal.timeout(600000) },
  );
  if (!response.ok) throw Error("Source download failed: HTTP " + response.status);
  await pipeline(response.body, createWriteStream(archive, { flags: "wx" }));
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(archive)) hash.update(chunk);
  if (release.sha && hash.digest("hex") !== release.sha)
    throw Error("Unexpected source checksum. Nothing will be run.");
  await tar.x({
    file: archive,
    cwd: directory,
    strip: 1,
    strict: true,
    filter: (path, entry) =>
      ["File", "Directory"].includes(entry.type) &&
      !/^[^/]+\/(?:\.repos|\.git|\.claude|\.agents)(?:\/|$)/.test(path),
  });
  rmSync(archive);
}

function fingerprint() {
  const hash = createHash("sha256").update(process.platform + process.arch);
  for (const dir of ["web", "scripts"]) {
    const root = join(kit, dir);
    for (const name of readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((x) => x.isFile())
      .map((x) => join(x.parentPath, x.name))
      .sort()) {
      if (!name.endsWith(".DS_Store"))
        hash.update(name.slice(root.length)).update(readFileSync(name));
    }
  }
  return hash.digest("hex").slice(0, 16);
}

async function choose() {
  const input = ["--follow", "--unfollow", "--enable-restart", "--disable-restart"].includes(
    process.argv[2],
  )
    ? process.argv[3]
    : process.argv[2];
  if (input === "--list") {
    for (const app of detect())
      console.log(
        app.version,
        app.supported ? "available" : "no custom frontend support",
        app.path,
      );
    return;
  }
  if (input === "--version") {
    if (!versionPattern.test(process.argv[3] || ""))
      throw Error("Enter the exact version from About T3 Code.");
    return process.argv[3];
  }
  let app;
  if (input) app = inspectApp(input);
  else {
    const apps = detect();
    console.log("T3DotCode • add Dot to an existing T3 Code desktop app");
    apps.forEach((a, i) =>
      console.log(
        "[" + (i + 1) + "]",
        a.path,
        a.version,
        a.supported ? "" : "(no custom frontend support)",
      ),
    );
    const supported = apps.filter((a) => a.supported);
    if (supported.length === 1) app = supported[0];
    else {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        const choice = (
          await rl.question(
            "Enter an app number, application path or exact version from About T3 Code: ",
          )
        ).trim();
        if (!choice) throw Error("No installation selected.");
        if (versionPattern.test(choice)) return choice;
        app = apps[Number(choice) - 1] || inspectApp(choice);
      } finally {
        rl.close();
      }
    }
  }
  if (!app.supported)
    throw Error(
      "This build lacks View → Use Custom Frontend or browser support. Your app is unchanged.",
    );
  console.log("Selected", app.path);
  return app;
}

async function resolveRelease(version) {
  const known = Object.values(releases).find((r) => r.version === version);
  if (known) return known;
  // Resolve only the official exact release tag. Never substitute a newer build.
  const url = "https://api.github.com/repos/pingdotgg/t3code/git/";
  async function object(path) {
    const res = await fetch(url + path, { signal: AbortSignal.timeout(30000) });
    if (!res.ok)
      throw Error(
        "Cannot resolve the official T3 Code tag v" +
          version +
          " (HTTP " +
          res.status +
          "). No changes made to T3.",
      );
    const { object } = await res.json();
    if (!/^[0-9a-f]{40}$/.test(object?.sha)) throw Error("Invalid upstream tag");
    return object;
  }
  let ref = await object("ref/tags/v" + version);
  if (ref.type === "tag") ref = await object("tags/" + ref.sha);
  if (ref.type !== "commit") throw Error("No matching upstream commit");
  console.log("Using an untested official tag at", ref.sha);
  return { version, commit: ref.sha };
}

async function setup() {
  if (process.versions.node !== "26.14.0")
    throw Error("Use the supplied launcher with Node 26.14.0.");
  const command = process.argv[2];
  const refresh = command === "--refresh";
  const config = refresh ? JSON.parse(readFileSync(join(kit, "follow.json"), "utf8")) : null;
  if (command === "--disable-restart" && process.argv[3]) {
    const path = resolve(process.argv[3]);
    return configureRestart(base, { path: /\.exe$/i.test(path) ? dirname(path) : path }, false);
  }
  if (command === "--unfollow" && process.argv[3]) {
    // Removal remains available if the host was uninstalled.
    let path = resolve(process.argv[3]);
    if (/\.exe$/i.test(path)) path = dirname(path);
    return manage(base, { path }, false);
  }
  const native = command === "--native";
  if (command === "--native-list") {
    for (const candidate of detect().filter((a) => a.supported)) {
      const key = installKey(candidate.path);
      console.log(
        "T3APP " +
          JSON.stringify({
            key,
            path: candidate.path,
            version: candidate.version,
            existing: !!installedVersion(installFolder(base, candidate)),
            helper:
              (existsSync(join(base, "restart", key, "config.json")) &&
                existsSync(join(base, "restart", key, "scripts", "compatibility.mjs"))) ||
              existsSync(join(base, "helpers", key, "follow.json")),
          }),
      );
    }
    return;
  }
  const choice = native
    ? detect().find(
        (a) =>
          installKey(a.path) === process.env.T3DOT_TARGET &&
          a.version === process.env.T3DOT_VERSION,
      )
    : refresh
      ? inspectApp(config.path)
      : await choose();
  if (native && !choice) throw Error("T3 Code changed. Reopen setup and select your app again.");
  if (!choice) return;
  const app = typeof choice === "string" ? null : choice;
  if (!app && ["--follow", "--unfollow", "--enable-restart", "--disable-restart"].includes(command))
    throw Error("Choose an installed application to track.");
  if (app && !app.supported)
    throw Error("T3 is missing custom frontend support. The last working build was kept.");
  if (command === "--disable-restart") return configureRestart(base, app, false);
  if (command === "--unfollow") return manage(base, app, false);
  if (
    command === "--follow" &&
    existsSync(join(base, "restart", installKey(app.path), "config.json"))
  )
    throw Error("Disable Update and Restart before switching to --follow.");
  const version = app ? app.version : choice;
  const live = app ? config?.live || installFolder(base, app) : null;
  const interactive = process.stdin.isTTY && !command;
  let updater;
  if (native) {
    if (installedVersion(live) && isRunning(app))
      throw Error("Save your work and quit the selected T3 Code app before updating.");
    if (win) repairWindowsTask(base, app);
    if (process.env.T3DOT_UPDATER === "yes")
      updater = existsSync(join(base, "restart", installKey(app.path), "config.json"))
        ? "upgrade"
        : "install";
  }
  if (app && interactive) {
    if (win) repairWindowsTask(base, app);
    const helper = join(base, "restart", installKey(app.path));
    const enabled = existsSync(join(helper, "config.json"));
    if (
      (!enabled ||
        !existsSync(join(helper, "scripts", "compatibility.mjs")) ||
        !existsSync(join(helper, "scripts", "dot-acp.mjs")) ||
        JSON.parse(readFileSync(join(helper, "config.json"), "utf8")).reload !== true) &&
      !existsSync(join(base, "helpers", installKey(app.path), "follow.json"))
    ) {
      const prompt = createInterface({ input: process.stdin, output: process.stdout });
      try {
        const answer = await prompt.question(
          enabled
            ? "Upgrade the updater to match T3 releases automatically? [Y/n] "
            : "Install with in-app updates? Runs a local helper at sign-in for updates you select. [Y/n] ",
        );
        if (/^(y(es)?)?$/i.test(answer.trim())) {
          updater = enabled ? "upgrade" : "install";
        }
      } finally {
        prompt.close();
      }
    }
  }
  if (refresh) {
    const current = installedVersion(live);
    if (current && current.install !== installKey(app.path))
      throw Error("The saved installation changed.");
    if (
      (current?.version ?? config.originalVersion) === version &&
      existsSync(join(live, "index.html"))
    ) {
      console.log("T3DotCode is current for", version);
      return;
    }
  }
  const stateFile = join(kit, "last-check.json");
  const record = (state) => {
    if (refresh)
      writeFileSync(stateFile, JSON.stringify({ version, state, at: new Date().toISOString() }), {
        mode: 0o600,
      });
  };
  if (refresh && existsSync(stateFile)) {
    const last = JSON.parse(readFileSync(stateFile, "utf8"));
    if (last.version === version) {
      if (last.state === "pending" && isRunning(app)) return;
      if (last.state === "building" && Date.now() - Date.parse(last.at) < 3600000) return;
    }
  }
  // Failed unattended builds get a one-hour cooldown, preventing repeated
  // downloads or builds when a tag or a compatible source patch is missing.
  record("building");
  const versionMatch = readFileSync(join(kit, "web/DotUpdates.tsx"), "utf8").match(
    /export const dotVersion = "(\d+\.\d+\.\d+)";/,
  );
  if (!versionMatch) throw Error("Missing T3DotCode version");
  const tag = "v" + versionMatch[1];
  // CI and explicit source builds always compile. Released installers and older
  // helpers requesting --print-target prefer the matching published assets.
  let target =
    app || process.argv[4] === "--print-target" ? await prebuilt(base, version, tag) : undefined;
  if (!target) {
    const release = await resolveRelease(version);
    const root = join(base, "frontends");
    mkdirSync(root, { recursive: true, mode: 0o700 });
    target = join(root, version + "-" + fingerprint());
    if (!existsSync(join(target, "index.html"))) {
      const temp = mkdtempSync(join(base, "work-"));
      try {
        await source(release, temp);
        overlay(temp, version);
        const pkg = JSON.parse(readFileSync(join(temp, "package.json"), "utf8"));
        if (!/^pnpm@12\.\d+\.\d+$/.test(pkg.packageManager))
          throw Error("Unsupported upstream build tool version.");
        const env = {
          ...process.env,
          CI: "1",
          PATH: dirname(process.execPath) + delimiter + process.env.PATH,
        };
        const runner = join(temp, ".installer");
        mkdirSync(runner);
        console.log("Preparing web dependencies…");
        execFileSync(
          process.execPath,
          [
            join(npm, "bin/npm-cli.js"),
            "install",
            "--prefix",
            runner,
            "--no-audit",
            "--no-fund",
            "--ignore-scripts",
            "--no-save",
            pkg.packageManager,
          ],
          { cwd: runner, env, stdio: "inherit" },
        );
        execFileSync(
          process.execPath,
          [
            join(runner, "node_modules/pnpm/bin/pnpm.mjs"),
            "--filter",
            ".",
            "--filter",
            "@t3tools/web...",
            "install",
            "--frozen-lockfile",
            "--ignore-scripts",
            "--reporter=append-only",
          ],
          { cwd: temp, env, stdio: "inherit" },
        );
        console.log("Building the interface for T3 Code", version);
        const dist = build(temp, version);
        writeFileSync(join(dist, ".upstream"), release.commit);
        writeFileSync(join(dist, ".dot-version"), tag);
        writeFileSync(join(dist, ".t3-version"), version);
        renameSync(dist, target);
      } finally {
        rmSync(temp, { recursive: true, force: true, maxRetries: 4 });
      }
    }
    if (readFileSync(join(target, ".upstream"), "utf8") !== release.commit)
      throw Error("Upstream commit mismatch.");
  }
  if (!app && process.argv[4] === "--print-target") return console.log(target);
  if (app) {
    let restart = false;
    const installed = interactive && installedVersion(live);
    if (installed && installed.build !== basename(target) && isRunning(app)) {
      const prompt = createInterface({ input: process.stdin, output: process.stdout });
      try {
        const answer = await prompt.question(
          "Save your work. Update and restart " + app.path + " now? [y/N] ",
        );
        restart = ["y", "yes"].includes(answer.trim().toLowerCase());
      } finally {
        prompt.close();
      }
      if (!restart) {
        console.log("Update staged. Quit T3 and rerun setup to install it.");
        return;
      }
    }
    const result = restart
      ? activate({ app, target, live })
      : publish({ base, app, target, live, adoptHash: config?.adoptHash });
    target = result.live;
    record(result.state);
    if (result.backup) console.log("Previous build retained at", result.backup);
    if (command === "--follow") manage(base, app, true);
    if (native && result.state === "pending")
      throw Error("Quit the selected T3 Code app and run setup again.");
    if (result.state === "pending") {
      console.log(
        "Matching build is ready. Quit T3, then",
        refresh || command === "--follow"
          ? "allow up to ten minutes for activation."
          : "rerun setup to activate it at the same path.",
      );
      return;
    }
    if (refresh) return;
    if (command === "--enable-restart") return configureRestart(base, app, true);
    if (updater) {
      try {
        if (updater === "upgrade") configureRestart(base, app, false);
        configureRestart(base, app, true);
      } catch (error) {
        if (native)
          throw Error(
            "Frontend installed at " + target + ". Updater unavailable: " + error.message,
          );
        console.error("In-app updates unavailable. The frontend is installed.", error.message);
      }
    }
    if (native) return console.log("T3DONE " + target);
    if (interactive && result.backup) {
      console.log("T3DotCode is ready at", target);
      if (existsSync(join(base, "helpers", installKey(app.path), "follow.json")))
        console.log(
          "Refresh the compatibility helper with --unfollow then --follow before T3 updates.",
        );
      return;
    }
  }
  console.log("\nReady for T3 Code", version, "\n\n" + target + "\n");
  console.log("Only on first setup, save drafts and open View → Use Custom Frontend…");
  console.log("Paste the folder path above. Choose Trust and Use only if you trust this code.");
  console.log(
    "A custom frontend has full T3 permissions. To undo, choose View → Restore Bundled Frontend.",
  );
  if (process.stdin.isTTY && !process.argv[2]) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const answer = await rl.question("Copy the folder path to your clipboard? [Y/n] ");
      if (["", "y", "yes"].includes(answer.trim().toLowerCase())) {
        execFileSync(win ? "clip.exe" : "/usr/bin/pbcopy", [], {
          input: win ? Buffer.from(target, "utf16le") : target,
        });
        console.log("Copied.");
      }
    } catch {
      console.log("Select and copy the path shown above.");
    } finally {
      rl.close();
    }
  }
}
setup().catch((error) => {
  console.error("Setup failed.", error.message);
  process.exitCode = 1;
});
