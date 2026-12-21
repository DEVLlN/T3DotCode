// Windows Script Host runs without a console. Wait for Node so Task Scheduler
// tracks the real lifetime and exit status and won't start a second copy.
var shell = new ActiveXObject("WScript.Shell");
var folder = WScript.ScriptFullName.slice(0, WScript.ScriptFullName.lastIndexOf("\\"));
var node = WScript.Arguments(0);
var mode = WScript.Arguments(1);
if (/["%\r\n]/.test(node + folder) || !/\\node\.exe$/i.test(node)) WScript.Quit(2);
var command = '"' + node + '" "' + folder + '\\';
if (mode === "restart") command += 'restart.mjs"';
else if (mode === "refresh") command += 'setup.mjs" --refresh';
else WScript.Quit(2);
WScript.Quit(shell.Run(command, 0, true));
