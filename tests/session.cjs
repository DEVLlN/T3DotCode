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
      panel.innerHTML='<h1>Activity</h1><button aria-label="Edit Dot profile"><div data-dot-avatar style="width:40px;height:40px;background:#ff0080"></div></button><button data-task-id="a">Draft • In progress</button><button>Customize</button><button data-tab="scheduled">Scheduled</button>';
      panel.querySelector('[data-tab=scheduled]').onclick=()=>{panel.innerHTML='<h2>Scheduled</h2><button data-schedule-id="s">Weekdays at noon</button>';};
      panel.querySelectorAll("button")[2].onclick=()=>{
        panel.innerHTML='<h2>Settings</h2><input aria-label="Name" value="Luna"><button role="switch" aria-checked="false">Reminders</button><h3>Outputs</h3><a download="demo.txt">demo.txt</a>';
        panel.querySelector("button").onclick=e=>e.target.setAttribute("aria-checked","true");
        panel.querySelector("a").href=URL.createObjectURL(new Blob(["output"],{type:"text/plain"}));
      };
      document.body.append(panel);
      document.querySelector("[data-testid=dot-profile-button]").inert=true;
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
      opacity: 0,
      focusable: false,
      skipTaskbar: true,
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
    await js("testBridge.prepare()");
    assert.equal(await js('document.querySelectorAll("webview").length'), 0);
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
    let room = JSON.stringify(ready.room);
    const guest = (code) =>
      js('document.querySelector("webview").executeJavaScript(' + JSON.stringify(code) + ")");
    // T3 starts preview webviews muted. Only a call should open this speaker.
    const speaker = () => js('document.querySelector("webview").isAudioMuted()');
    await js('document.querySelector("webview").setAudioMuted(true)');
    await guest(`const phone = document.createElement("button"); phone.textContent="Start call";
      phone.onclick=()=>phone.textContent="End call"; document.body.append(phone); true`);
    assert.equal((await js('testBridge.control("call",' + room + ")")).state, "opened");
    assert.equal(await speaker(), false);
    assert.ok((await until("ready")).callStarted);
    await js('testBridge.control("silence",' + room + ")");
    assert.equal(await speaker(), true);
    await js('testBridge.control("listen",' + room + ")");
    assert.equal(await speaker(), false);
    await guest("phone.remove()");
    assert.equal((await until("ready")).calling, false);
    assert.equal(await speaker(), true);
    // Simulate a rich editor enabling Send asynchronously, without typing activity.
    await guest(`document.querySelector('[aria-label="Send"]').disabled = true`);
    await js(
      "window.wake = testBridge.watchActivity(" +
        room +
        '); window.pendingSend = testBridge.send("hello",' +
        room +
        "); true",
    );
    for (let i = 0; i < 50 && !(await guest('document.querySelector("textarea").value')); i++)
      await delay(10);
    assert.equal(await guest("window.sends || 0"), 0);
    assert.equal((await js('testBridge.send("duplicate",' + room + ")")).state, "busy");
    await guest(`document.querySelector('[aria-label="Send"]').disabled = false`);
    assert.equal((await js("window.pendingSend")).state, "accepted");
    assert.equal(await js("window.wake"), true);
    assert.equal(await guest("window.sends"), 1);
    assert.equal((await until("ready")).messages[1].text, "hello");
    await js("window.streamWake = testBridge.watchActivity(" + room + ");true");
    await guest(
      'document.querySelector(".message-row:last-of-type .message-text").append(" streamed")',
    );
    assert.equal(await js("window.streamWake"), true);
    const setFace = (html) =>
      guest(
        'document.querySelector("[data-testid=dot-profile-button]").innerHTML=' +
          JSON.stringify(html),
      );
    const identity = () => guest("(" + source("dotPage.js") + ")('profile')");
    async function pixel(icon, x = 48, y = 48) {
      assert.match(icon, /^data:image\/png;base64,/);
      return js(`(async()=>{
        const i=new Image(); i.src=${JSON.stringify(icon)};await i.decode();
        const c=document.createElement('canvas');c.width=c.height=96;
        const ctx=c.getContext('2d');ctx.drawImage(i,0,0);
        return [...ctx.getImageData(${x},${y},1,1).data];
      })()`);
    }
    assert.deepEqual(await pixel(ready.icon), [128, 0, 128, 255]);
    await setFace(
      '<div aria-hidden="true" data-role="dot-avatar" style="width:64px;height:40px;border-radius:20px;background:linear-gradient(red,red);position:relative"><div style="position:absolute;left:25px;top:12px;width:14px;height:16px;background:blue;border-radius:50%"></div></div>',
    );
    const layered = await identity();
    assert.deepEqual(await pixel(layered.icon), [0, 0, 255, 255]);
    assert.deepEqual(await pixel(layered.icon, 20), [255, 0, 0, 255]);
    assert.equal((await pixel(layered.icon, 0, 0))[3], 0);
    await guest(
      `document.head.insertAdjacentHTML('beforeend','<style>.face::before {content:""; position:absolute;top:12px;left:12px;background:navy;width:8px;height:8px}</style>')`,
    );
    await setFace(
      '<div class="face" data-dot-avatar style="width:32px;height:32px;position:relative;background:lime"></div>',
    );
    assert.deepEqual(await pixel((await identity()).icon), [0, 0, 128, 255]);
    await setFace(
      '<div data-dot-avatar style="--face: rgb(0, 160, 32)"><svg aria-hidden="true" viewBox="0 0 36 36" width="36" height="36"><circle style="fill:var(--face)" cx="18" cy="18" r="16"/></svg></div>',
    );
    assert.deepEqual(await pixel((await identity()).icon), [0, 160, 32, 255]);
    await setFace('<img alt="Luna" width="32" height="32" src="' + ready.icon + '">');
    await guest('document.querySelector("[data-testid=dot-profile-button] img").decode()');
    assert.deepEqual(await pixel((await identity()).icon), [128, 0, 128, 255]);
    await setFace('<span data-testid="dot-avatar">🌗</span>');
    assert.match((await identity()).icon, /^data:image\/png;base64,/);
    await setFace('Luna<svg width="12" height="12" role="img"><path d="M0 0L12 6L0 12Z"/></svg>');
    await guest(`{
      const p=document.querySelector("[data-testid=dot-profile-button]");
      p.style="display:block;width:64px";
      p.insertAdjacentHTML("beforebegin",'<canvas id="face" aria-hidden="true" style="display:block" width="64" height="44"></canvas>');

    }`);
    // The hidden guest may not paint until the host window becomes visible.
    // A blank first frame must not be cached as the user's design.
    const blank = await identity();
    assert.deepEqual(blank, { state: "ready", name: "Luna" });
    await guest(
      `requestAnimationFrame(()=>{const ctx=document.querySelector("#face").getContext('2d');ctx.fillStyle="orange";ctx.fillRect(0,0,64,44)})`,
    );
    win.showInactive();
    let frame;
    for (let attempt = 0; attempt < 20 && !frame?.icon; attempt++) {
      frame = await identity();
      if (!frame.icon) await delay(50);
    }
    win.hide();
    assert.deepEqual(await pixel(frame.icon), [255, 165, 0, 255]);
    await guest(`document.querySelector("#face").remove();
      document.body.insertAdjacentHTML("afterbegin",'<nav id="unrelated"><button data-testid="user-profile" aria-label="Open Alex’s profile"><span data-dot-avatar>🍏</span></button><a href="/dots/other"><span data-dot-avatar>🐼</span></a></nav>');
      document.querySelector(".message-row").insertAdjacentHTML("beforeend",'<div id="fake-face" data-dot-avatar>😊</div>');true`);
    assert.deepEqual(await identity(), { state: "ready", name: "Luna" });
    await guest(
      'document.querySelector("#unrelated").remove();document.querySelector("#fake-face").remove()',
    );
    // Change the name to invalidate the earlier header image. With no
    // usable header, the next poll must recover the profile on its own.
    await guest(
      'document.querySelector("[data-testid=dot-profile-button]").ariaLabel="Open Mira’s profile"',
    );
    await until("ready");
    await guest(
      'document.querySelector("[data-testid=dot-profile-button]").ariaLabel="Open Luna’s profile"',
    );
    assert.equal((await until("ready")).icon, undefined);
    win.showInactive();
    let recovered;
    for (let attempt = 0; attempt < 50 && !recovered?.icon; attempt++) {
      recovered = await until("ready");
      if (!recovered.icon) await delay(100);
    }
    assert.deepEqual(await pixel(recovered.icon), [255, 0, 128, 255]);
    assert.equal(await js('document.querySelectorAll("webview").length'), 1);
    win.hide();
    await setFace('<canvas width="32" height="32"></canvas>');
    await guest('document.querySelector("canvas").getContext("2d").fillRect(0,0,32,32)');
    assert.notEqual(recovered.room, ready.room);
    assert.equal((await js('testBridge.send("wrong Dot",' + room + ")")).state, "busy");
    room = JSON.stringify(recovered.room);
    // The profile panel in the second guest can expose a richer design.
    await js("testBridge.tools(" + room + ',"dashboard")');
    assert.deepEqual(await pixel((await until("ready")).icon), [255, 0, 128, 255]);
    await js("testBridge.tools(" + room + ',"release")');
    await guest(
      'document.querySelector("[data-testid=dot-profile-button]").ariaLabel="Open Nova’s profile"',
    );
    const renamed = await until("ready");
    assert.equal(renamed.name, "Nova");
    assert.deepEqual(await pixel(renamed.icon), [0, 0, 0, 255]);
    await guest(
      'document.querySelector("[data-testid=dot-profile-button]").ariaLabel="Open Luna’s profile"',
    );
    assert.equal(
      (await js('testBridge.send("wrong Dot",' + JSON.stringify(renamed.room) + ")")).state,
      "busy",
    );
    room = JSON.stringify((await until("ready")).room);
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
    assert.deepEqual(await pixel(next.icon), [128, 0, 128, 255]);
    assert.notEqual(next.room, ready.room);
    assert.equal((await js('testBridge.send("duplicate",' + room + ")")).state, "busy");
    await guest(
      `document.body.insertAdjacentHTML("beforeend",'<nav><a aria-current="page" href="/dots/luna">Luna</a><a data-unread-count="3" href="/dots/nova">Nova</a><a href="https://example.org/dots/evil">Fake</a><a href="/dots/nova?token=secret">Private</a></nav><div class="message-row"><nav><a href="/dots/forged">Wrong</a></nav></div>')`,
    );
    const listed = await until("ready");
    assert.equal(listed.dotPath, "/dots/luna");
    const choices = listed.dots;
    assert.deepEqual(
      choices.map((d) => d.name),
      ["Nova"],
    );
    assert.equal(choices[0].unread, 3);
    const switchTo = (choice) =>
      js("testBridge.switchDot(" + JSON.stringify(next.room) + "," + JSON.stringify(choice) + ")");
    assert.equal(await switchTo({ name: "Fake", path: "/dots/evil" }), false);
    await guest('document.querySelector("textarea").value="unfinished"');
    assert.equal(await switchTo(choices[0]), false);
    await guest('document.querySelector("textarea").value=""');
    assert.equal(await switchTo(choices[0]), true);
    const switched = await until("ready");
    assert.ok(switched.room.endsWith("|/dots/nova"));
    assert.equal(
      (await js('testBridge.send("stale",' + JSON.stringify(next.room) + ")")).state,
      "busy",
    );
    await guest(`
      const form = document.querySelector('[data-role="composer"]');
      const input = document.createElement("input");
      input.type = "file";
      form.append(input);
      input.onchange = () => {
        form.insertAdjacentHTML("beforeend", '<button aria-label="Remove sample.txt"></button><progress></progress>');
      };
      form.querySelector('[aria-label="Send"]').addEventListener("click", () => {
        form.querySelector('[aria-label="Remove sample.txt"]').remove();
      }); true`);
    await js(
      'window.upload = testBridge.send("attachment",' +
        JSON.stringify(switched.room) +
        ',false,[{name:"sample.txt",type:"text/plain",data:"YWJj"}]);true',
    );
    await delay(1050);
    assert.equal(await guest('document.querySelector("input").files[0].name'), "sample.txt");
    assert.equal(await guest("window.sends || 0"), 0);
    await guest('document.querySelector("progress").remove()');
    assert.equal((await js("window.upload")).state, "accepted");
    assert.equal(await guest("window.sends"), 1);
    assert.equal(
      await js("testBridge.switchDot(" + JSON.stringify(switched.room) + ",null)"),
      true,
    );
    assert.equal((await js("testBridge.read()")).state, "loading");
    await js('document.querySelector("section button").click()');
    assert.notEqual((await until("ready")).room, switched.room);
    await js('testBridge.view("close")');
    assert.equal(await js('document.querySelectorAll("webview").length'), 0);
    console.log(
      "PASS: sign-in, auto-close, CSS/SVG/emoji/canvas artwork, profile recovery, identity isolation, formatting, send, session reuse, reply remount, target mismatch, task list, schedule list, older pages, panel navigation, single-use approvals, file bytes, tables, equations, stale room and teardown",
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
