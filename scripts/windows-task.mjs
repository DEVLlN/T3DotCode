import { execFileSync } from "node:child_process";
import { constants, copyFileSync, existsSync, readFileSync } from "node:fs";
import { join, win32 } from "node:path";
import { checkedDirectory, installKey } from "./updates.mjs";

const system = win32.join(process.env.SystemRoot || "C:\\Windows", "System32");
const host = win32.join(system, "wscript.exe");

function launcherArgs(exe, script) {
  const launcher = win32.join(win32.dirname(script), "background.js");
  if ([exe, launcher, system].some((s) => /["\r\n%]/.test(s)))
    throw Error("Unsupported character in helper path.");
  const mode = win32.basename(script) === "restart.mjs" ? "restart" : "refresh";
  return `//B //NoLogo "${launcher}" "${exe}" ${mode}`;
}

export function taskCommand(exe, script) {
  return `"${host}" ${launcherArgs(exe, script)}`;
}

// Repair the existing action in place. Preserve its owner, triggers and running instance.
export function repairWindowsTask(base, app) {
  const key = installKey(app.path);
  for (const [type, group, config, entry] of [
    ["restart", "restart", "config.json", "restart.mjs"],
    ["refresh", "helpers", "follow.json", "setup.mjs"],
  ]) {
    const folder = join(base, group, key);
    const file = join(folder, config);
    if (!existsSync(file)) continue;
    checkedDirectory(folder);
    const scripts = join(folder, "scripts");
    checkedDirectory(scripts);
    if (JSON.parse(readFileSync(file, "utf8")).path !== app.path) throw Error("App changed.");
    const launcher = join(scripts, "background.js");
    const script = join(scripts, entry);
    const args = launcherArgs(process.execPath, script);
    const source = new URL("./background.js", import.meta.url);
    if (!existsSync(launcher)) copyFileSync(source, launcher, constants.COPYFILE_EXCL);
    else if (!readFileSync(launcher).equals(readFileSync(source)))
      throw Error("Unexpected Windows launcher. Reinstall the helper.");
    // Only migrate the original limited, interactive Node action for this installation.
    const update = `
      $ErrorActionPreference = 'Stop'
      $task = Get-ScheduledTask -TaskPath '\\' -TaskName $env:DOT_TASK
      $action = $task.Actions[0]
      if ($task.Actions.Count -ne 1 -or $task.Principal.RunLevel -ne 'Limited' -or
          $task.Principal.LogonType -ne 'Interactive') { throw 'Unexpected task settings' }
      if ($action.Execute.Trim('"') -eq $env:DOT_HOST -and $action.Arguments -eq $env:DOT_ARGS) { exit 0 }
      if ($action.Execute.Trim('"') -ne $env:DOT_NODE -or $action.Arguments.Replace('"','') -ne $env:DOT_OLD) {
        throw 'Unexpected T3DotCode task action'
      }
      $next = New-ScheduledTaskAction -Execute $env:DOT_HOST -Argument $env:DOT_ARGS
      Set-ScheduledTask -TaskPath '\\' -TaskName $env:DOT_TASK -Action $next | Out-Null
    `;
    execFileSync(
      join(system, "WindowsPowerShell", "v1.0", "powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-Command", update],
      {
        windowsHide: true,
        env: {
          ...process.env,
          DOT_TASK: "app.t3dotcode." + type + "." + key,
          DOT_NODE: process.execPath,
          DOT_OLD: script + (type === "refresh" ? " --refresh" : ""),
          DOT_HOST: host,
          DOT_ARGS: args,
        },
      },
    );
    console.log("Windows background launcher configured for", app.path);
  }
}
