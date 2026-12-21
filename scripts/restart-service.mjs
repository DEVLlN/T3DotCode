// A separate, opt-in login item. It never runs inside the T3 process tree.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { kit } from "./overlay.mjs";
import { checkedDirectory, installKey, installFolder, installedVersion } from "./updates.mjs";

export function configureRestart(base, app, enable) {
  const key = installKey(app.path);
  const label = "app.t3dotcode.restart." + key;
  const folder = join(base, "restart", key);
  const config = join(folder, "config.json");
  const mac = process.platform === "darwin";
  const plist = join(homedir(), "Library", "LaunchAgents", label + ".plist");
  const domain = mac ? "gui/" + process.getuid() : "";
  const tasks = join(process.env.SystemRoot || "C:\\Windows", "System32", "schtasks.exe");
  if (!mac && process.platform !== "win32") throw Error("Unsupported operating system.");
  if (!enable) {
    checkedDirectory(folder);
    if (JSON.parse(readFileSync(config, "utf8")).path !== app.path) throw Error("App changed.");
    if (mac) {
      execFileSync("/bin/launchctl", ["bootout", domain + "/" + label]);
      rmSync(plist);
    } else {
      execFileSync(tasks, ["/End", "/TN", label]);
      execFileSync(tasks, ["/Delete", "/TN", label, "/F"]);
    }
    rmSync(config);
    return console.log("Update and Restart disabled.");
  }
  if (installedVersion(installFolder(base, app))?.install !== key)
    throw Error("Run setup for this app first.");
  if (existsSync(join(base, "helpers", key, "follow.json")))
    throw Error("Disable the older compatibility helper with --unfollow first.");
  if (existsSync(config) || (mac && existsSync(plist)))
    throw Error("Already configured. Use --disable-restart before replacing the helper.");
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  checkedDirectory(folder);
  const scripts = join(folder, "scripts");
  cpSync(join(kit, "scripts"), scripts, { recursive: true });
  const script = join(scripts, "restart.mjs");
  const exe = process.execPath;
  writeFileSync(config, JSON.stringify({ path: app.path, staging: true, reload: true }), {
    mode: 0o600,
    flag: "wx",
  });
  let registered = false;
  try {
    if (mac) {
      const args = [exe, script]
        .map(
          (s) =>
            "<string>" +
            s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") +
            "</string>",
        )
        .join("");
      mkdirSync(dirname(plist), { recursive: true });
      writeFileSync(
        plist,
        `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array>${args}</array>
<key>KeepAlive</key><true/>
<key>ThrottleInterval</key><integer>60</integer>
</dict></plist>\n`,
        { mode: 0o600, flag: "wx" },
      );
      registered = true;
      execFileSync("/bin/launchctl", ["bootstrap", domain, plist]);
    } else {
      if ([exe, script].some((s) => /["\r\n%]/.test(s))) throw Error("Invalid path.");
      // Interactive user only. The scheduler ignores starts while the helper is running.
      execFileSync(tasks, [
        "/Create",
        "/TN",
        label,
        "/IT",
        "/RL",
        "LIMITED",
        "/SC",
        "MINUTE",
        "/MO",
        "5",
        "/TR",
        `"${exe}" "${script}"`,
      ]);
      registered = true;
      execFileSync(tasks, ["/Run", "/TN", label]);
    }
  } catch (error) {
    if (registered && mac) rmSync(plist);
    if (registered && !mac) execFileSync(tasks, ["/Delete", "/TN", label, "/F"]);
    rmSync(config);
    throw error;
  }
  console.log("Update and Restart enabled for", app.path);
}
