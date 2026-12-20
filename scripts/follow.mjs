// Optional per-user checks. No elevated task, network listener, shell string
// interpolation or modification of T3's settings, update channel or app bundle.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  cpSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { kit } from "./overlay.mjs";
import { checkedDirectory, installKey } from "./updates.mjs";

export const helperName = (path) => "app.t3dotcode.refresh." + installKey(path);
const escape = (value) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export function agent(label, exe, script, log) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${escape(label)}</string>
<key>ProgramArguments</key><array>${[exe, script, "--refresh"].map((s) => "<string>" + escape(s) + "</string>").join("")}</array>
<key>StartInterval</key><integer>600</integer>
<key>ProcessType</key><string>Background</string>
<key>LowPriorityIO</key><true/>
<key>StandardErrorPath</key><string>${escape(log)}</string>
</dict></plist>\n`;
}
export function taskArguments(label, exe, script) {
  if ([exe, script].some((s) => /["\r\n%]/.test(s)))
    throw Error("Unsupported character in helper path.");
  return [
    "/Create",
    "/SC",
    "MINUTE",
    "/MO",
    "10",
    "/IT",
    "/RL",
    "LIMITED",
    "/TN",
    label,
    "/TR",
    `"${exe}" "${script}" --refresh`,
  ];
}
export function manage(base, app, enable, options = {}) {
  const label = helperName(app.path);
  const folder = join(base, "helpers", installKey(app.path));
  const script = join(folder, "scripts", "setup.mjs");
  const config = join(folder, "follow.json");
  const mac = process.platform === "darwin";
  const agentPath = join(homedir(), "Library", "LaunchAgents", label + ".plist");
  const domain = mac ? "gui/" + process.getuid() : "";
  const tasks = join(process.env.SystemRoot || "C:\\Windows", "System32", "schtasks.exe");
  if (!mac && process.platform !== "win32")
    throw Error("Only macOS and Windows support automatic checks.");
  if (!enable) {
    checkedDirectory(folder);
    if (JSON.parse(readFileSync(config, "utf8")).path !== app.path)
      throw Error("Helper target changed.");
    if (mac) {
      execFileSync("/bin/launchctl", ["bootout", domain + "/" + label]);
      rmSync(agentPath);
    } else execFileSync(tasks, ["/Delete", "/TN", label, "/F"]);
    rmSync(config);
    console.log("Automatic T3DotCode checks are off for", app.path);
    return;
  }
  if (existsSync(config) || (mac && existsSync(agentPath)))
    throw Error("Checks already configured. Use --unfollow before changing the helper.");
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  checkedDirectory(folder);
  for (const dir of ["scripts", "web"]) {
    const target = join(folder, dir);
    if (existsSync(target)) renameSync(target, target + "-previous-" + Date.now());
    cpSync(join(kit, dir), target, {
      recursive: true,
      filter: (src) => !src.endsWith(".DS_Store"),
    });
  }
  rmSync(join(folder, "last-check.json"), { force: true });
  writeFileSync(config, JSON.stringify({ path: app.path, ...options }), {
    flag: "wx",
    mode: 0o600,
  });
  let wroteAgent = false;
  try {
    if (mac) {
      mkdirSync(dirname(agentPath), { recursive: true, mode: 0o700 });
      writeFileSync(agentPath, agent(label, process.execPath, script, join(folder, "errors.log")), {
        flag: "wx",
        mode: 0o600,
      });
      wroteAgent = true;
      execFileSync("/bin/launchctl", ["bootstrap", domain, agentPath]);
    } else
      execFileSync(tasks, taskArguments(label, process.execPath, script), { stdio: "inherit" });
  } catch (error) {
    if (wroteAgent) rmSync(agentPath);
    rmSync(config);
    throw error;
  }
  console.log("Automatic checks enabled every ten minutes for", app.path);
}
