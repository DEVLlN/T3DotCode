// T3 owns the session, sandbox, preload and permissions. Vendored page helpers
// are raw scripts so bundler transformations cannot inject host references.
import { readPrimaryEnvironmentId } from "../state/environments";
import { rememberDotIcon, resetDotIcons } from "./dotModelIcons.js";
import workspace from "./dotControls.js?raw";
import page from "./dotPage.js?raw";
import openComputer from "./dotOpenComputer.js?raw";
import surface from "./dotComputerSurface.js?raw";
import viewerCSS from "./dotViewer.css?raw";

const home = "https://chatgpt.com/dots/home";
const origin = "https://chatgpt.com";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const busy = { state: "busy" };
const loading = { state: "loading" };
const unavailable = { state: "unavailable" };
const sessionFlag = "t3dotcode.connected";
const useDefault = "t3dotcode.useDefaultProfile";
const isDot = (url) => /^https:\/\/chatgpt\.com\/dots(?:\/|$)/.test(url);

function createGuest(config, src, title, onClose) {
  const panel = document.createElement("section");
  const bar = document.createElement("div");
  const label = document.createElement("span");
  const guest = document.createElement("webview");
  const instance = { panel, guest, started: Date.now(), ready: false, url: "", visible: false };
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", title);
  panel.style.cssText =
    "position:fixed;display:flex;flex-direction:column;background:var(--background,#151e27);color:var(--foreground,#fff);z-index:2147483646;inset:0";
  bar.style.cssText =
    "display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:12px 18px 12px 84px;font-size:13px;-webkit-app-region:no-drag";
  label.style.flex = "1";
  label.textContent = title;
  bar.append(label);
  instance.button = (text, fn) => {
    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText =
      "cursor:pointer;border:1px solid currentColor;padding:5px 9px;border-radius:8px";
    button.textContent = text;
    button.onclick = fn;
    bar.append(button);
  };
  instance.button("Close", onClose);
  instance.show = (visible) => {
    instance.visible = visible;
    panel.inert = !visible;
    Object.assign(
      panel.style,
      visible
        ? { left: "0", width: "100%", height: "100%", opacity: "1", pointerEvents: "auto" }
        : {
            left: "-12000px",
            width: "1140px",
            height: "920px",
            opacity: "0",
            pointerEvents: "none",
          },
    );
  };
  instance.show(false);
  guest.style.cssText = "flex:1;min-height:0;width:100%;display:flex";
  guest.setAttribute("partition", config.partition);
  guest.setAttribute("webpreferences", config.webPreferences);
  if (config.preloadUrl) guest.setAttribute("preload", config.preloadUrl);
  guest.addEventListener("did-start-navigation", (e) => {
    if (e.isMainFrame && !e.isInPlace) {
      if (instance.calling) {
        guest.setAudioMuted(true);
        instance.calling = instance.sawCall = false;
      }
      instance.artwork = undefined;
      instance.artworkCheck = undefined;
      instance.ready = false;
      instance.error = false;
      instance.started = Date.now();
      instance.url = "";
      label.textContent = title;
    }
  });
  function update() {
    const url = guest.getURL();
    if (instance.calling && url !== instance.url) {
      guest.setAudioMuted(true);
      instance.calling = instance.sawCall = false;
    }
    instance.url = url;
    const host = URL.parse(url)?.origin;
    label.textContent =
      title +
      " · " +
      (host || "Loading…") +
      (host === "https://accounts.google.com"
        ? " · If Google blocks sign-in, go back and use your ChatGPT password."
        : "");
  }
  guest.addEventListener("dom-ready", () => {
    update();
    instance.ready = true;
  });
  guest.addEventListener("did-navigate-in-page", (e) => {
    if (e.isMainFrame) update();
  });
  guest.addEventListener("did-fail-load", (e) => {
    if (e.isMainFrame && e.errorCode !== -3) instance.error = true;
  });
  guest.addEventListener("render-process-gone", () => {
    instance.error = true;
  });
  guest.setAttribute("src", src);
  panel.append(bar, guest);
  document.body.append(panel);
  return instance;
}

async function execute(d, source, ...args) {
  if (!d?.panel.isConnected || !d.ready || !isDot(d.url) || d.url !== d.guest.getURL()) return null;
  const url = d.url;
  const result = await d.guest.executeJavaScript(
    "(" + source + ")(..." + JSON.stringify(args) + ")",
  );
  return d.panel.isConnected && d.url === url && d.guest.getURL() === url ? result : null;
}

export function createDotBridge(preview, environmentId) {
  let primary,
    starting,
    viewer,
    sending = false,
    generation = 0,
    foregroundReads = 0,
    idle;
  let inspector, archive;
  function clearExtras() {
    inspector?.panel.remove();
    archive?.panel.remove();
    inspector = archive = undefined;
  }
  function closeViewer() {
    viewer?.panel.remove();
    viewer = undefined;
  }
  function dispose() {
    clearTimeout(idle);
    generation++;
    clearExtras();
    closeViewer();
    primary?.panel.remove();
    primary = starting = undefined;
  }
  function park() {
    if (primary?.calling) {
      dispose();
      return;
    }
    clearExtras();
    primary?.show(false);
    closeViewer();
    clearTimeout(idle);
    idle = setTimeout(() => {
      if (!sending) dispose();
    }, 600000);
  }
  async function start() {
    const id = environmentId();
    if (!id) return;
    const epoch = generation;
    const shared = localStorage.getItem(useDefault) === "yes";
    const config = await preview.getPreviewConfig(id, shared ? undefined : "t3dotcode", false);
    if (epoch !== generation) return;
    if (!config.partition?.startsWith("persist:"))
      throw Error("T3 didn't provide a persistent browser profile.");
    const d = createGuest(config, home, "ChatGPT", () => {
      d.review = false;
      d.picking = false;
      d.started = Date.now();
      d.show(false);
    });
    primary = d;
    d.config = config;
    d.session = crypto.randomUUID();
    d.key = crypto.randomUUID() + "|";
    d.button("Back", () => {
      if (d.ready && d.guest.canGoBack()) d.guest.goBack();
    });
    d.button("Return to Dot", () => {
      d.followed = false;
      d.guest.src = home;
    });
    d.button(shared ? "Use separate Dot profile" : "Use T3 browser profile", async () => {
      if (sending || d.calling || d !== primary || d.review) return;
      localStorage.setItem(useDefault, shared ? "no" : "yes");
      dispose();
      await api.view("login");
    });
    return d;
  }
  async function ensure() {
    clearTimeout(idle);
    if (primary) return primary;
    if (!starting) {
      const pending = start().finally(() => {
        if (starting === pending) starting = undefined;
      });
      starting = pending;
    }
    return starting;
  }
  function current(room) {
    const d = primary;
    return d && d.last?.room === room && d.url === origin + d.path && d.ready && !d.error
      ? d
      : null;
  }
  async function read() {
    const d = await ensure();
    if (!d || d !== primary) return unavailable;
    if (d.picking) return loading;
    const key = d.key;
    const pending = Date.now() - d.started > 18000 ? { state: "stalled" } : loading;
    if (d.error) return { state: "error" };
    if (!d.ready) {
      // Resume the first read at DOM readiness, even between UI polls.
      await new Promise((resolve) => {
        function finish() {
          clearTimeout(timer);
          d.guest.removeEventListener("dom-ready", finish);
          resolve();
        }
        const timer = setTimeout(finish, 1000);
        d.guest.addEventListener("dom-ready", finish);
      });
      if (d !== primary || d.key !== key || d.picking || !d.ready) return pending;
    }
    if (!isDot(d.url)) {
      resetDotIcons();
      d.session = undefined;
      if (d.last) {
        d.key = crypto.randomUUID() + "|";
        d.last = undefined;
        d.artwork = undefined;
        clearExtras();
        closeViewer();
      }
      if (!d.followed && /^https:\/\/chatgpt\.com\/(?:[?#]|$)/.test(d.url)) {
        const link = await d.guest.executeJavaScript(
          `location.origin==="https://chatgpt.com" && location.pathname==="/" && !!document.querySelector('a[href="/dots/home"],a[href="https://chatgpt.com/dots/home"]')`,
        );
        if (link && primary === d && !d.followed && d.url === d.guest.getURL()) {
          d.followed = true;
          d.guest.src = home;
          return loading;
        }
      }
      return { state: d.url.startsWith("https://accounts.google.com/") ? "google" : "login" };
    }
    // Animated artwork needn't be rasterized on every message poll.
    const cached = d.artwork;
    const result = await execute(
      d,
      page,
      "read",
      cached && cached.until > Date.now() ? { room: cached.room, cachedName: cached.name } : {},
    );
    if (d !== primary || d.key !== key || d.picking) return loading;
    if (result?.state !== "ready") {
      if (d.calling && d.last) return { ...d.last, calling: true };
      if (result?.state === "login") {
        resetDotIcons();
        d.session = undefined;
        if (d.last) {
          d.key = crypto.randomUUID() + "|";
          d.last = undefined;
          d.artwork = undefined;
          clearExtras();
          closeViewer();
        }
        return result;
      }
      return pending;
    }
    if (origin + result.room !== d.url) return pending;
    if (d.last && (d.path !== result.room || d.last.identity !== result.identity)) {
      if (d.calling) {
        dispose();
        return loading;
      }
      d.key = crypto.randomUUID() + "|";
      d.artwork = d.artworkCheck = undefined;

      closeViewer();
      clearExtras();
    }
    if (result.icon && result.name) {
      d.artwork = {
        room: result.room,
        name: result.name,
        icon: result.icon,
        until: Date.now() + 30000,
      };
    } else if (d.artwork && d.artwork.room === result.room && d.artwork.name === result.name) {
      result.icon = d.artwork.icon;
    } else {
      d.artwork = undefined;
    }
    d.path = result.room;
    d.started = Date.now();
    if (d.calling && result.callActive && !d.sawCall) d.sawCall = Date.now();
    if (d.calling && d.sawCall && !result.callActive) {
      d.guest.setAudioMuted(true);
      d.sawCall = false;
      d.calling = false;
      if (d.review) {
        d.review = false;
        d.show(false);
      }
    }
    const previous = d.last;
    if (d.visible && !d.review) d.show(false);
    if (!d.last) localStorage.setItem(sessionFlag, "yes");
    d.session ??= crypto.randomUUID();
    const dotKey = JSON.stringify([
      d.session,
      result.dotPath || d.path,
      result.identity,
      result.name,
    ]);
    if (d.avatarSession !== d.session) {
      d.avatarSession = d.session;
      resetDotIcons();
      d.avatars = new Map();
    }
    rememberDotIcon(result.dotPath ?? "", result.name, result.icon);
    if (result.icon && result.dotPath) {
      d.avatars.set(JSON.stringify([result.dotPath, result.name]), result.icon);
      if (d.avatars.size > 50) d.avatars.delete(d.avatars.keys().next().value);
    }
    for (const dot of result.dots) {
      const icon = d.avatars.get(JSON.stringify([dot.path, dot.name]));
      if (icon && !dot.icon) dot.icon = icon;
      rememberDotIcon(dot.path, dot.name, dot.icon);
    }
    d.last = {
      ...result,
      dotKey,
      room: d.key + d.path,
      calling: !!d.calling,
      callStarted: d.sawCall || undefined,
      speakerMuted: d.calling && d.guest.isAudioMuted(),
      reviewingDraft: !!d.review,
    };
    // Give the header two reads to paint. If it still has no artwork, try
    // the isolated profile once per identity without holding up messages.
    if (
      result.name &&
      !result.icon &&
      !document.hidden &&
      !inspector &&
      !sending &&
      !d.visible &&
      !d.calling &&
      previous?.room === d.last.room &&
      previous.name === result.name &&
      (d.artworkCheck?.room !== d.last.room || d.artworkCheck.name !== result.name)
    ) {
      d.artworkCheck = { room: d.last.room, name: result.name };
      void tools(d.last.room, "dashboard", { artworkOnly: true }).catch(() => {});
    }
    return d.last;
  }
  async function openPanel(d, target) {
    closeViewer();
    const v = createGuest(
      d.config,
      origin + d.path,
      target ? "Call transcript" : "Dot computer",
      () => {
        if (target) closeViewer();
        else v.show(false);
      },
    );
    viewer = v;
    v.target = target;
    try {
      for (let i = 0; i < 80 && viewer === v && primary === d && !v.error; i++) {
        if (
          v.ready &&
          v.url === origin + d.path &&
          (await execute(v, page, "check", { identity: d.last.identity }))?.state === "ready"
        ) {
          const opened = target
            ? await execute(v, page, "transcript", { room: d.path, ...target })
            : await execute(v, openComputer, d.path, d.last.name || "Dot");
          if (opened === true && viewer === v && primary === d) {
            await v.guest.insertCSS(viewerCSS);
            if (target) v.show(true);
            return { state: "opened" };
          }
          break;
        }
        await wait(150);
      }
    } catch {
      /* Disposed or unavailable guest. */
    }
    if (viewer === v) closeViewer();
    return unavailable;
  }
  async function tools(room, action, args = {}) {
    const d = current(room);
    if (!d) return null;
    if (action === "release") {
      if (inspector && !inspector.visible) {
        inspector.panel.remove();
        inspector = undefined;
      }
      if (archive && !archive.visible) {
        archive.panel.remove();
        archive = undefined;
      }
      return { state: "released" };
    }
    if (sending || d.visible) return null;
    if (action === "callPanel" && d.calling) {
      d.review = true;
      d.show(true);
      return { state: "opened" };
    }
    if (d.calling) return null;
    const routes = {
      plugins: "/plugins",
      passwords: "/settings/passwords",
    };
    const valid = () => current(room) === d;
    if (action === "done") {
      clearExtras();
      return true;
    }
    if (action === "decide" || action === "file" || action === "openFile") {
      const currentMessage = d.last.messages.find((m) => m.id === args.id);
      if (
        action === "decide" &&
        (!document.hasFocus() ||
          !currentMessage?.request ||
          currentMessage.request.key !== args.key ||
          currentMessage.request.choices[args.index] !== args.label)
      )
        return { state: "stale" };
      const source = action === "file" && args.ref ? inspector : currentMessage ? d : archive;
      if (!source) return null;
      const result = await execute(source, page, action, {
        ...args,
        room: d.path,
        identity: source === d ? d.last.identity : undefined,
      });
      if (!valid()) return null;
      if (action === "openFile" && result?.state === "opened") {
        if (source === d) d.review = true;
        source.show(true);
      }
      return result;
    }
    if (action === "review" || action === "download") {
      const source = d.last.messages.some((m) => m.id === args.id) ? d : archive;
      if (!source) return null;
      const ok = await execute(source, page, action, {
        ...args,
        room: d.path,
        identity: source === d ? d.last.identity : undefined,
      });
      if (!valid()) return null;
      if (action === "download") return ok === true ? { state: "requested" } : null;
      if (source === d) d.review = true;
      source.show(true);
      return { state: ok === true ? "opened" : "locate" };
    }
    const customizing = action === "customize";
    const selected = d.last.dotKey;
    const history = action === "older";
    const panel = [
      "dashboard",
      "customPanel",
      "schedulePanel",
      "behaviorPanel",
      "memoryPanel",
      "contactPanel",
      "optionsPanel",
      "panelRead",
      "panelAction",
    ].includes(action);
    const reuse = action === "panelRead" || action === "panelAction";
    if (reuse && !inspector) return null;
    if (
      !history &&
      !panel &&
      ![
        "tasks",
        "timeline",
        "activity",
        "pause",
        "customize",
        "behavior",
        "contact",
        "computers",
        "memory",
        "scheduled",
        "schedules",
        "schedule",
        ...Object.keys(routes),
      ].includes(action)
    )
      return null;
    const route = Object.hasOwn(routes, action) ? routes[action] : d.path;
    let v = history ? archive : inspector;
    if (v?.visible) return null;
    if (!v || (!history && !reuse && action !== "timeline")) {
      v?.panel.remove();
      const title = customizing ? "Customize Dot" : history ? "Dot history" : "Dot controls";
      v = createGuest(d.config, origin + route, title, () => {
        if (customizing && valid() && d.last.dotKey === selected) {
          d.artwork = d.artworkCheck = undefined;
        }
        v.panel.remove();
        if (inspector === v) inspector = undefined;
        if (archive === v) archive = undefined;
      });
      if (history) archive = v;
      else inspector = v;
    }
    const artworkOnly = action === "dashboard" && args.artworkOnly;
    const profileName = d.last?.name;
    const alive = () =>
      valid() &&
      v.panel.isConnected &&
      (!customizing || (d.last.dotKey === selected && !d.picking && !d.calling)) &&
      (!artworkOnly || d.last?.name === profileName);
    if (route !== d.path) {
      v.show(true);
      return { state: "opened" };
    }
    try {
      for (let i = 0; i < 80 && alive() && !v.error; i++) {
        if (
          v.ready &&
          v.url === origin + d.path &&
          (reuse ||
            (await execute(v, page, "check", { identity: d.last.identity }))?.state === "ready")
        ) {
          const result = await execute(v, history ? page : workspace, action, {
            ...args,
            room: d.path,
          });
          if (!alive()) return null;
          if (customizing && !result) return null;
          if (action === "dashboard" && result?.state === "panel" && profileName === d.last?.name) {
            // Read the open profile in the inspector, never the active composer.
            const profile = await execute(v, page, "profile", {
              room: d.path,
              name: profileName,
            }).catch(() => null);
            if (!alive()) return null;
            if (
              profile?.icon &&
              profile.name &&
              profile.name === d.last?.name &&
              (!artworkOnly || !d.artwork)
            ) {
              d.artwork = {
                room: d.path,
                name: profile.name,
                icon: profile.icon,
                until: Date.now() + 30000,
              };
            }
          }
          if (!history && !panel && action !== "tasks" && action !== "schedules") v.show(true);
          return result || (v.visible ? { state: "profile" } : null);
        }
        await wait(150);
      }
      if (alive()) v.panel.remove();
      if (v === archive) archive = undefined;
      if (v === inspector) inspector = undefined;
      return null;
    } finally {
      // An explicit user action may already have replaced the temporary view.
      if ((artworkOnly || (customizing && !v.visible)) && inspector === v) {
        v.panel.remove();
        inspector = undefined;
      }
    }
  }
  const api = {
    tools,
    read() {
      foregroundReads++;
      return read();
    },
    async switchDot(room, choice) {
      const d = current(room);
      if (!d || sending || d.visible || d.calling || d.review || d.last.hasDraft) return false;
      const result = await execute(d, page, "switch", {
        room: d.path,
        identity: d.last.identity,
        path: choice?.path ?? null,
        name: choice?.name,
      });
      if (
        current(room) !== d ||
        sending ||
        d.calling ||
        d.visible ||
        !["picker", "switch"].includes(result?.state)
      )
        return false;
      clearExtras();
      closeViewer();
      d.last = d.artwork = d.artworkCheck = undefined;
      d.key = crypto.randomUUID() + "|";
      d.started = Date.now();
      if (result.state === "picker") {
        d.picking = true;
        d.show(true);
        await execute(d, page, "picker", { room: d.path }).catch(() => {});
      } else {
        d.ready = false;
        d.guest.src = origin + result.path;
      }
      return true;
    },
    async view(action) {
      if (action === "hide") {
        park();
        return loading;
      }
      if (action === "close") {
        dispose();
        return loading;
      }
      if (action === "retry" && !sending && !primary?.calling) dispose();
      const d = await ensure();
      if (!d || d !== primary) return unavailable;
      if (action === "login") {
        d.review = false;
        d.show(true);
      }
      return loading;
    },
    async prepare() {
      if (localStorage.getItem(sessionFlag) !== "yes") return loading;
      const before = foregroundReads;
      const d = await ensure();
      if (before === foregroundReads && d && d === primary && !d.last && !d.visible) {
        // Keep a read-only first frame in the current window, never on disk.
        for (
          let i = 0;
          i < 6 && before === foregroundReads && primary === d && !d.visible && !d.last;
          i++
        ) {
          const snapshot = await read();
          if (before !== foregroundReads) return loading;
          if (snapshot.state === "ready") {
            if (primary === d && !d.visible) park();
            return snapshot;
          }
          if (snapshot.state !== "loading") break;
          await wait(250);
        }
        if (before === foregroundReads && primary === d && !d.visible && !d.last) park();
      }
      return loading;
    },
    recover() {
      const d = primary;
      if (
        !d ||
        sending ||
        d.calling ||
        d.review ||
        d.visible ||
        d.picking ||
        d.last?.hasDraft ||
        (!d.error && (!d.last || Date.now() - d.started < 18000))
      )
        return false;
      d.error = false;
      d.ready = false;
      d.started = Date.now();
      const destination = d.path ? origin + d.path : home;
      try {
        if (d.guest.getURL() === destination) d.guest.reload();
        else d.guest.src = destination;
      } catch {
        // Recreate a destroyed webview on the next read.
        dispose();
        return false;
      }
      return true;
    },
    onLoginNavigation(refresh) {
      const guest = primary?.guest;
      if (!guest) return () => {};
      guest.addEventListener("dom-ready", refresh);
      guest.addEventListener("did-navigate-in-page", refresh);
      return () => {
        guest.removeEventListener("dom-ready", refresh);
        guest.removeEventListener("did-navigate-in-page", refresh);
      };
    },
    async watchActivity(room) {
      const d = current(room);
      if (!d || d.calling) return false;
      d.watch ??= execute(d, page, "watchActivity", {
        room: d.path,
        activity: d.last.activity ?? null,
        lastRow: d.last.lastRow,
      }).finally(() => {
        d.watch = undefined;
      });
      return (await d.watch) === true && current(room) === d;
    },
    async send(text, room, _legacy, files = [], replyId, turn) {
      const d = current(room);
      if (
        !d ||
        d.calling ||
        d.visible ||
        sending ||
        typeof text !== "string" ||
        text.length > 16000 ||
        (!text.trim() && !files.length) ||
        files.length > 10 ||
        files.some((f) => !f.name || /[\\/\0]/.test(f.name) || !f.data) ||
        files.reduce((sum, f) => sum + f.data.length, 0) > 35000000 ||
        (replyId && !d.last.messages.some((m) => m.id === replyId && m.canReply))
      )
        return busy;
      sending = true;
      try {
        return (
          (await execute(d, page, files.length ? "files" : "write", {
            room: d.path,
            identity: d.last.identity,
            replyId,
            ...(turn && { trackTurn: true, anchor: turn.anchor }),
            text,
            files,
          })) || { state: "review" }
        );
      } catch {
        return { state: "review" };
      } finally {
        sending = false;
      }
    },
    async react(room, id, emoji, remove) {
      const d = current(room);
      if (!d || sending || d.calling || !d.last.messages.some((m) => m.id === id && m.canReact))
        return false;
      sending = true;
      try {
        return (
          (await execute(d, page, "react", {
            room: d.path,
            identity: d.last.identity,
            id,
            emoji,
            remove,
          })) === true && current(room) === d
        );
      } finally {
        sending = false;
      }
    },
    async preview(room, id, index) {
      const d = current(room);
      if (!d) return null;
      const source = d.last.messages.some((m) => m.id === id && m.attachments?.[index]?.image)
        ? d
        : archive;
      const src = await execute(source, page, "preview", { room: d.path, id, index });
      return current(room) === d &&
        typeof src === "string" &&
        src.startsWith("data:image/webp;base64,") &&
        src.length < 3000000
        ? src
        : null;
    },
    async control(action, room) {
      const d = current(room);
      if (action === "hangup" && primary?.calling && primary.last?.room === room) {
        try {
          if (d) await Promise.race([execute(d, page, "hangup", { room: d.path }), wait(800)]);
        } finally {
          dispose();
        }
        return { state: "ended" };
      }
      if (!d || sending) return busy;
      if (action === "draft") {
        d.review = true;
        d.show(true);
        return { state: "opened" };
      }
      if (action === "computer") return openPanel(d);
      if ((action === "silence" || action === "listen") && d.calling) {
        d.guest.setAudioMuted(action === "silence");
        return { state: d.guest.isAudioMuted() ? "muted" : "audible" };
      }
      if (action === "call" && !d.calling) {
        const result = await execute(d, page, "call", { room: d.path, identity: d.last.identity });
        if (d !== current(room)) return busy;
        d.calling = result?.state === "opened";
        // T3 prepares every preview muted. Only the user-started call gets audio.
        if (d.calling) {
          d.guest.setAudioMuted(false);
          return { state: "opened", speakerMuted: d.guest.isAudioMuted() };
        }
        return result || unavailable;
      }
      return unavailable;
    },
    async computer(room, action) {
      const d = current(room),
        v = viewer;
      if (!d || !v || v.target) return null;
      if (action === "close") {
        closeViewer();
        return null;
      }
      if (v.visible) return { state: "interactive" };
      const result = await execute(v, surface, d.path, action);
      if (!result || viewer !== v) return null;
      if (action === "control" || action === "open") {
        v.show(true);
        return { state: "interactive" };
      }
      return typeof result === "string" &&
        result.startsWith("data:image/jpeg;base64,") &&
        result.length < 1000000
        ? { state: "preview", src: result }
        : { state: "viewer" };
    },
    async transcript(room, id, index) {
      const d = current(room);
      const card = d?.last.messages.find((m) => m.id === id)?.calls?.[index];
      return (
        !!card?.transcript &&
        (await openPanel(d, { id, index, label: card.label })).state === "opened"
      );
    },
    async passwords(room, id, action) {
      const d = current(room);
      const message = d?.last.messages.find((m) => m.id === id);
      const offered = (parts) =>
        parts?.some(
          (p) =>
            typeof p !== "string" &&
            ((action === "settings"
              ? p.tag === "password-settings"
              : p.tag === "connection" && !!p.actionLabel) ||
              offered(p.children)),
        );
      if (!message || message.self || !offered(message.parts)) return false;
      closeViewer();
      const path = action === "settings" ? "#onepassword" : "?connect=onepassword";
      viewer = createGuest(
        d.config,
        origin + "/settings/passwords" + path,
        "ChatGPT settings",
        closeViewer,
      );
      viewer.target = "settings";
      viewer.show(true);
      return true;
    },
  };
  return api;
}

if (
  typeof window !== "undefined" &&
  !window.dotChat &&
  window.desktopBridge?.preview?.getPreviewConfig
) {
  window.dotChat = createDotBridge(window.desktopBridge.preview, readPrimaryEnvironmentId);
}
