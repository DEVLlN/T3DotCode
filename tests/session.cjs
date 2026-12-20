// Run with Electron in a disposable user-data directory. All HTTPS traffic in
// the test partition resolves to the fixture below, including the login page.
const { app, BrowserWindow, session } = require("electron");
const { readFileSync, mkdtempSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const assert = require("node:assert/strict");
const home = mkdtempSync(join(tmpdir(), "t3dotcode-test-"));
app.setPath("userData", home);
app.on("quit", () => rmSync(home, { recursive: true, force: true, maxRetries: 3 }));
const source = (file) => readFileSync(join(__dirname, "../web", file), "utf8");
const bridge = source("dotBridge.js")
  .replace(/^import .*environments";$/m, "")
  .replace(
    /^import (\w+) from "\.\/(.*)\?raw";$/gm,
    (_, name, file) => "const " + name + "=" + JSON.stringify(source(file)) + ";",
  )
  .replace("export function createDotBridge", "function createDotBridge");
const fixture = `<!doctype html><title>ChatGPT</title>
  <button data-testid="dot-profile-button" aria-label="Open Luna’s profile"><canvas width=32 height=32></canvas></button>
  <div class="message-row assistant" data-message-id="1"><div class="message-text"><p>Hi <b>there</b><svg><style>bad css</style></svg></p></div></div>
  <div data-role="composer"><textarea></textarea><button aria-label="Send">Send</button></div>
  <script>
    const ctx=document.querySelector("canvas").getContext("2d");
    ctx.fillStyle="purple";ctx.fillRect(0,0,32,32);
    document.querySelector('[aria-label="Send"]').onclick=()=>{
      const input=document.querySelector("textarea");
      const row=document.createElement("div");
      row.className="message-row self";
      row.dataset.messageId="2";
      const text=document.createElement("div");text.className="message-text";text.textContent=input.value;
      row.append(text);document.body.append(row);input.value="";
    };
  </script>`;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app
  .whenReady()
  .then(async () => {
    const partition = "persist:t3dotcode-test";
    const ses = session.fromPartition(partition);
    await ses.protocol.handle("https", (req) => {
      assert.equal(new URL(req.url).origin, "https://chatgpt.com");
      return new Response(
        `<script>if(!localStorage.getItem("fixture")){document.addEventListener("DOMContentLoaded",()=>{document.body.innerHTML='<button data-testid="login-button">Sign in</button>';document.querySelector("button").onclick=()=>{localStorage.setItem("fixture","yes");location.reload()}})}</script>` +
          fixture,
        { headers: { "Content-Type": "text/html; charset=UTF-8" } },
      );
    });
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        webviewTag: true,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await session.defaultSession.protocol.handle(
      "https",
      () => new Response("<body></body>", { headers: { "Content-Type": "text/html" } }),
    );
    await win.loadURL("https://t3.invalid/");
    const js = (code) =>
      win.webContents.executeJavaScript(code).catch((e) => {
        throw Error(code.slice(0, 45) + " " + e?.message + " " + e?.stack);
      });
    await js(
      bridge +
        '\nwindow.testBridge=createDotBridge({getPreviewConfig:async(id,profile,tunnel)=>{if(profile!=="t3dotcode"||tunnel!==false)throw Error("Unexpected session");return {partition:' +
        JSON.stringify(partition) +
        ',webPreferences:"sandbox=yes,contextIsolation=yes"}}},()=>"local");true',
    );
    async function until(state) {
      let snapshot;
      for (let i = 0; i < 80; i++) {
        snapshot = await js("testBridge.read()");
        if (snapshot.state === state) return snapshot;
        await delay(100);
      }
      throw Error("Expected " + state + " but got " + snapshot?.state);
    }
    await until("login");
    await js('testBridge.view("login")');
    assert.equal(await js('document.querySelector("section").inert'), false);
    await js(
      'document.querySelector("webview").executeJavaScript(\'document.querySelector("button").click()\')',
    );
    const ready = await until("ready");
    assert.equal(ready.name, "Luna");
    assert.match(ready.icon, /^data:image\/png;base64,/);
    assert.equal(ready.messages[0].text, "Hi there");
    assert.equal(await js('document.querySelector("section").inert'), true);
    const room = JSON.stringify(ready.room);
    assert.equal((await js('testBridge.send("hello",' + room + ")")).state, "accepted");
    assert.equal((await until("ready")).messages[1].text, "hello");
    await js('testBridge.view("retry")');
    const next = await until("ready");
    assert.notEqual(next.room, ready.room);
    assert.equal((await js('testBridge.send("duplicate",' + room + ")")).state, "busy");
    await js('testBridge.view("close")');
    assert.equal(await js('document.querySelectorAll("webview").length'), 0);
    console.log(
      "PASS: sign-in, auto-close, identity, formatting, send, session reuse, stale room and teardown",
    );
    win.destroy();
    app.quit();
  })
  .catch((err) => {
    console.error(err);
    app.exit(1);
  });
setTimeout(() => {
  console.error("Timed out");
  app.exit(1);
}, 30000).unref();
