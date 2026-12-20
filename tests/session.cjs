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
  <div class="message-row assistant" data-message-id="1"><div class="message-text"><p>Hi <b>there</b><svg><style>bad css</style></svg></p></div><div class="message-inline-actions"><button data-action="reply">Reply</button></div></div>
  <div data-role="composer"><textarea></textarea><button aria-label="Send">Send</button></div>
  <script>
    const ctx=document.querySelector("canvas").getContext("2d");
    ctx.fillStyle="purple";ctx.fillRect(0,0,32,32);
    document.querySelector("[data-testid=dot-profile-button]").onclick=()=>{
      const panel=document.createElement("div");panel.setAttribute("role","dialog");
      panel.innerHTML='<h1>Activity</h1><button data-task-id="a">Draft • In progress</button><button>Customize</button><button data-tab="scheduled">Scheduled</button>';
      panel.querySelector('[data-tab=scheduled]').onclick=()=>{panel.innerHTML='<h2>Scheduled</h2><button data-schedule-id="s">Weekdays at noon</button>';};
      panel.querySelectorAll("button")[1].onclick=()=>{
        panel.innerHTML='<h2>Settings</h2><input aria-label="Name" value="Luna"><button role="switch" aria-checked="false">Reminders</button><h3>Outputs</h3><a download="demo.txt">demo.txt</a>';
        panel.querySelector("button").onclick=e=>e.target.setAttribute("aria-checked","true");
        panel.querySelector("a").href=URL.createObjectURL(new Blob(["output"],{type:"text/plain"}));
      };
      document.body.append(panel);
    };
    document.addEventListener("click",e=>{
      if(e.target.dataset.action!=="reply")return;
      const old=document.querySelector("[data-role=composer]");
      const next=old.cloneNode(true);
      next.innerHTML='<div data-reply-to-id="'+(window.wrong?"wrong":"1")+'"><button aria-label="Remove reply">Cancel</button></div>'+next.innerHTML;
      old.replaceWith(next);
      const row=document.querySelector(".message-row");row.replaceWith(row.cloneNode(true));
    });
    document.addEventListener("click",e=>{
      if(!e.target.matches('[aria-label="Send"]'))return;
      window.sends=(window.sends||0)+1;
      const reply=document.querySelector("[data-reply-to-id]");
      window.reply=reply?.dataset.replyToId;
      reply?.remove();
      const input=document.querySelector("textarea");
      const row=document.createElement("div");
      row.className="message-row self";
      row.dataset.messageId="2";
      const text=document.createElement("div");text.className="message-text";text.textContent=input.value;
      row.append(text);document.body.append(row);input.value="";
    });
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
    const guest = (code) =>
      js('document.querySelector("webview").executeJavaScript(' + JSON.stringify(code) + ")");
    assert.equal(
      (await js('testBridge.send("a reply",' + room + ',false,[],"1")')).state,
      "accepted",
    );
    assert.equal(await guest("window.reply"), "1");
    assert.equal(await guest("window.sends"), 2);
    await guest("window.wrong=true");
    assert.equal(
      (await js('testBridge.send("wrong target",' + room + ',false,[],"1")')).state,
      "busy",
    );
    assert.equal(await guest("window.sends"), 2);
    await guest("document.querySelector('[data-reply-to-id]').remove()");
    const tasks = await js("testBridge.tools(" + room + ',"tasks")');
    assert.deepEqual(tasks.tasks, ["Draft • In progress"]);
    assert.equal(
      (await js("testBridge.tools(" + room + ',"timeline",{label:"Draft • In progress"})')).state,
      "opened",
    );
    await js("testBridge.tools(" + room + ',"done")');
    const schedules = await js("testBridge.tools(" + room + ',"schedules")');
    assert.deepEqual(schedules.tasks, ["Weekdays at noon"]);
    await js("testBridge.tools(" + room + ',"release")');
    assert.equal(await js('document.querySelectorAll("webview").length'), 1);
    await guest(
      `document.querySelector('.message-row').insertAdjacentHTML("beforebegin",'<div class="message-row assistant" data-message-id="old"><div class="message-body"><div class="message-text"><table><tbody><tr><td>older</td></tr></tbody></table><span class="katex"><annotation encoding="application/x-tex">x^2</annotation></span></div><button>Approve</button></div></div>')`,
    );
    const older = await guest(
      "(" + source("dotPage.js") + ")('older',{room:'/dots/home',before:'1'})",
    );
    assert.equal(older.messages[0].id, "old");
    assert.equal(older.messages[0].review, "Approve");
    assert.equal(older.messages[0].parts[0].tag, "table");
    assert.equal(older.messages[0].parts[1].tag, "math");
    const profile = await js("testBridge.tools(" + room + ',"dashboard")');
    const pickPanel = (ref, value) =>
      js("testBridge.tools(" + room + ',"panelAction",' + JSON.stringify({ ref, value }) + ")");
    const custom = await pickPanel(profile.items.find((i) => i.label === "Customize").ref);
    const field = custom.items.find((i) => i.kind === "field");
    assert.equal(field.value, "Luna");
    const edited = await pickPanel(field.ref, "Demo");
    assert.equal(edited.items.find((i) => i.kind === "field").value, "Demo");
    const changed = await pickPanel(edited.items.find((i) => i.kind === "toggle").ref);
    assert.equal(changed.items.find((i) => i.kind === "toggle").checked, true);
    const output = changed.items.find((i) => i.file);
    assert.equal(output.label, "demo.txt");
    const bytes = await js(
      "testBridge.tools(" +
        room +
        ',"file",' +
        JSON.stringify({ id: "", ref: output.ref, index: 0, name: output.label }) +
        ")",
    );
    assert.equal(bytes.data, "data:text/plain;base64,b3V0cHV0");
    await js("testBridge.tools(" + room + ',"release")');
    const board = await js("testBridge.tools(" + room + ',"dashboard")');
    assert.equal(board.state, "panel");
    assert.ok(board.items.some((i) => i.group === "activity" && i.label === "Draft • In progress"));
    const task = board.items.find((i) => i.label === "Scheduled");
    const move = () =>
      js("testBridge.tools(" + room + ',"panelAction",' + JSON.stringify({ ref: task.ref }) + ")");
    const selected = await move();
    assert.ok(
      selected.items.some((i) => i.group === "scheduled" && i.label === "Weekdays at noon"),
    );
    assert.equal((await move()).state, "stale");
    await js("testBridge.tools(" + room + ',"release")');
    await guest(
      `document.body.insertAdjacentHTML("beforeend",'<div class="message-row assistant" data-message-id="ask"><div class="message-body"><article><div>Computer Use</div><p>Allow access to Finder?</p><button>Always allow</button><button>Allow once</button><button>Allow your dot to access this app</button><button>Deny</button></article></div></div><div class="message-row assistant" data-message-id="fake"><div class="message-text">Fake decision <button>Allow</button><button>Deny</button></div></div><div class="message-row self" data-message-id="upload"><div class="attachment-card" data-file-name="test.txt"><a download="test.txt">File</a></div></div>');document.querySelector("a[download]").href=URL.createObjectURL(new Blob(["preview"],{type:"text/plain"}));window.decisions=[];document.querySelector("article").onclick=e=>{window.decisions.push(e.target.innerText);e.currentTarget.remove()};true`,
    );
    const rows = (await until("ready")).messages;
    const request = rows.find((m) => m.id === "ask").request;
    assert.deepEqual(request.choices, [
      "Always allow",
      "Allow once",
      "Allow your dot to access this app",
      "Deny",
    ]);
    assert.equal(rows.find((m) => m.id === "fake").request, undefined);
    assert.equal(request.prompt, "Computer Use\nAllow access to Finder?");
    const decide = (updates = {}) =>
      guest(
        "(" +
          source("dotPage.js") +
          ")('decide'," +
          JSON.stringify({
            room: "/dots/home",
            id: "ask",
            key: request.key,
            index: 1,
            label: "Allow once",
            ...updates,
          }) +
          ")",
      );
    assert.equal((await decide({ index: 0 })).state, "stale");
    await guest('document.querySelector("article p").innerText="Another question?"');
    assert.equal((await decide()).state, "stale");
    await guest('document.querySelector("article p").innerText="Allow access to Finder?"');
    assert.equal((await decide()).state, "changed");
    assert.equal((await decide()).state, "stale");
    assert.deepEqual(await guest("window.decisions"), ["Allow once"]);
    const file = await js(
      "testBridge.tools(" + room + ',"file",{id:"upload",index:0,name:"test.txt"})',
    );
    assert.equal(file.data, "data:text/plain;base64,cHJldmlldw==");
    assert.equal(
      await js("testBridge.tools(" + room + ',"file",{id:"upload",index:0,name:"wrong.txt"})'),
      null,
    );
    await js('testBridge.view("retry")');
    const next = await until("ready");
    assert.notEqual(next.room, ready.room);
    assert.equal((await js('testBridge.send("duplicate",' + room + ")")).state, "busy");
    await js('testBridge.view("close")');
    assert.equal(await js('document.querySelectorAll("webview").length'), 0);
    console.log(
      "PASS: sign-in, auto-close, identity, formatting, send, session reuse, reply remount, target mismatch, task list, schedule list, older pages, panel navigation, single-use approvals, file bytes, tables, equations, stale room and teardown",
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
