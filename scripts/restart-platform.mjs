import { execFileSync, spawn } from "node:child_process";
import { join } from "node:path";
import { isRunning } from "./updates.mjs";

const mac = process.platform === "darwin";
function powershell(script, env) {
  return execFileSync(
    join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-Command", "$ErrorActionPreference='Stop'; " + script],
    { encoding: "utf8", windowsHide: true, env: { ...process.env, ...env }, timeout: 15000 },
  ).trim();
}

// Check the owner of the client side of this exact TCP connection. A local
// program can set an Origin header, so that header alone is insufficient.
export function fromApp(socket, app) {
  if (!mac) {
    return (
      powershell(
        `
      $conn = Get-NetTCPConnection -LocalAddress 127.0.0.1 -RemoteAddress 127.0.0.1 -LocalPort $env:CLIENT_PORT -RemotePort $env:SERVER_PORT -State Established
      $p = Get-Process -Id $conn.OwningProcess
      $owner = Invoke-CimMethod -InputObject (Get-CimInstance Win32_Process -Filter "ProcessId = $($p.Id)") -MethodName GetOwnerSid
      ($owner.Sid -eq [Security.Principal.WindowsIdentity]::GetCurrent().User.Value) -and
        ($p.SessionId -eq (Get-Process -Id $PID).SessionId) -and
        ((Split-Path $p.Path) -eq $env:T3_FOLDER) -and ($p.ProcessName -match '^T3 Code( [(](Beta|Nightly)[)])?$')
    `,
        {
          T3_FOLDER: app.path,
          CLIENT_PORT: String(socket.remotePort),
          SERVER_PORT: String(socket.localPort),
        },
      ) === "True"
    );
  }
  const endpoints = execFileSync(
    "/usr/sbin/lsof",
    [
      "-nP",
      "-a",
      "-u",
      String(process.getuid()),
      "-iTCP@127.0.0.1:" + socket.localPort,
      "-sTCP:ESTABLISHED",
      "-Fpn",
    ],
    { encoding: "utf8", timeout: 5000 },
  );
  let pid;
  for (const line of endpoints.split("\n")) {
    if (/^p\d+$/.test(line)) pid = line.slice(1);
    if (pid && line === `n127.0.0.1:${socket.remotePort}->127.0.0.1:${socket.localPort}`) {
      const exe = execFileSync("/bin/ps", ["-p", pid, "-o", "comm="], { encoding: "utf8" }).trim();
      return exe.startsWith(app.path + "/Contents/");
    }
  }
  return false;
}

export function quitNormally(app) {
  if (mac) {
    execFileSync(
      "/usr/bin/osascript",
      [
        "-l",
        "JavaScript",
        "-e",
        `
      ObjC.import("AppKit");
      function run(argv) {
        const apps = $.NSWorkspace.sharedWorkspace.runningApplications;
        for (let i = 0; i < apps.count; i++) {
          const app = apps.objectAtIndex(i);
          if (ObjC.unwrap(app.bundleURL.path) === argv[0] && Number(app.activationPolicy) === 0) {
            if (!app.terminate) throw Error("Quit declined");
            return;
          }
        }
        throw Error("App not running");
      }`,
        app.path,
      ],
      { timeout: 15000 },
    );
    return app.path;
  }
  return powershell(
    `
    $apps = @(Get-Process -Name 'T3 Code*' | Where-Object {
      $_.MainWindowHandle -ne 0 -and $_.SessionId -eq (Get-Process -Id $PID).SessionId -and
      $_.Path -and (Split-Path $_.Path) -eq $env:T3_FOLDER -and $_.ProcessName -match '^T3 Code( [(](Beta|Nightly)[)])?$'
    })
    if ($apps.Count -ne 1) { throw 'Close extra windows and retry' }
    $exe = $apps[0].Path
    if (!$apps[0].CloseMainWindow()) { throw 'Quit declined' }
    $exe
  `,
    { T3_FOLDER: app.path },
  );
}

export function waitForExit(app) {
  const deadline = Date.now() + 60000;
  const wait = new Int32Array(new SharedArrayBuffer(4));
  while (isRunning(app)) {
    if (Date.now() > deadline) throw Error("T3 stayed open. No update applied.");
    Atomics.wait(wait, 0, 0, 250);
  }
}

export function reopen(executable) {
  if (mac) return execFileSync("/usr/bin/open", [executable]);
  const child = spawn(executable, [], { detached: true, stdio: "ignore" });
  child.unref();
}
