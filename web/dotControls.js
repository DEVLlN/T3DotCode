// Runs only on an isolated, signed-in ChatGPT Dot view. Navigation labels
// are fixed. Dynamic controls require a single-use reference from the current panel.
async function dotWorkspace(action, expected) {
  const valid = () =>
    location.origin === "https://chatgpt.com" &&
    /^\/dots(?:\/|$)/.test(location.pathname) &&
    location.pathname + location.search + location.hash === expected.room;
  const visible = (el) =>
    el &&
    !el.closest('[hidden],[aria-hidden="true"],[inert],.message-row,[data-role="composer"],nav') &&
    el.getClientRects().length;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const find = async (fn, count = 16) => {
    for (let n = 0; n < count && valid(); n++) {
      const el = fn();
      if (el) return el;
      await wait(100);
    }
    return null;
  };
  const profile = () =>
    [
      ...document.querySelectorAll(
        '[data-testid="dot-profile-button"],button[data-role="dot-profile"],button[aria-label^="Open "][aria-label$="profile"]',
      ),
    ].find(
      (el) =>
        visible(el) &&
        !el.closest('[data-testid*="account"],[data-testid*="user-profile"]') &&
        (!expected.artworkOnly ||
          el.matches('[data-testid="dot-profile-button"],button[data-role="dot-profile"]') ||
          (!el.closest("aside,[role=dialog],[role=menu]") &&
            /^Open .+?[’']s? profile$/i.test(el.ariaLabel))),
    );
  const surface = () =>
    [
      ...document.querySelectorAll(
        '[data-testid="dot-activity"],[data-testid="dot-profile"],[data-role="dot-activity"],[role="dialog"],[role="menu"],[data-radix-popper-content-wrapper],aside,[data-app-shell-focus-area="right-panel"],[data-retained-panel-content]',
      ),
    ]
      .reverse()
      .find(
        (el) =>
          visible(el) &&
          (el.matches('[data-testid="dot-profile"]') ||
            /activity|customize|scheduled|tasks|in progress|completed|devices|outputs/i.test(
              el.innerText,
            )),
      );
  const caption = (el) =>
    (el.getAttribute("aria-label") || el.innerText || "").trim().replace(/\s+/g, " ");
  const controls = (root) =>
    [
      ...root.querySelectorAll('button:not(:disabled),a[href],[role="tab"],[role="menuitem"]'),
    ].filter(visible);
  if (!valid()) return null;
  // The inspector is disposable and separate from the active chat. Keep element
  // identities inside it. A renderer can only return refs already displayed.
  const roots =
    '[data-radix-popper-content-wrapper],aside,[role=dialog],[role=menu],[role=listbox],[data-testid="dot-profile"],[data-testid="dot-activity"],[data-role=dot-activity],[data-app-shell-focus-area="right-panel"],[data-retained-panel-content]';
  const front = () =>
    [...document.querySelectorAll(roots)]
      .reverse()
      .find(
        (el) =>
          visible(el) &&
          (!el.matches("aside") ||
            /devices|recent activity|outputs|scheduled tasks/i.test(el.innerText)),
      );
  const compact = (value) => value.replace(/\s+/g, " ").trim();
  const scope = Symbol.for("t3dot.panel");
  const sections =
    /^(devices|computers|recent activity|activity|outputs|files|scheduled(?: tasks)?|tasks|in progress|upcoming|completed)$/i;
  function snapshot(root) {
    if (!root || !valid() || !visible(root)) return null;
    const items = [],
      refs = new Map();
    const previous = new Map();
    if (action === "panelRead")
      for (const [ref, record] of window[scope] ?? []) previous.set(record.el, { ref, ...record });
    const labels = new Set();
    let group = "navigation";
    const title = compact(root.querySelector("h1,h2,h3,[role=heading]")?.innerText || "").slice(
      0,
      200,
    );
    const interactive =
      "button,[role=button],[role=switch],[role=checkbox],[role=tab],[role=option],[role=menuitem],input,textarea,select,a[href],[data-task-id],[data-activity-id],[data-device-id],[data-output-id],[data-schedule-id]";
    const restrict =
      'nav,footer,.message-row,.message-text,[contenteditable],form[action*="auth"],[data-role=composer],pre,code';
    if (
      root.querySelector(
        'input[type=password],input[autocomplete="one-time-code"],[data-testid="login-button"]',
      )
    )
      return null;
    for (const el of root.querySelectorAll("*")) {
      if (!visible(el) || el.closest(restrict) || el.matches("script,style,svg,svg *,option"))
        continue;
      const isControl = el.matches(interactive);
      if (!isControl && el.childElementCount > 0) continue;
      if (
        el.matches("img") &&
        !el.closest(interactive) &&
        el.naturalWidth >= 80 &&
        el.naturalHeight >= 60
      ) {
        try {
          const c = document.createElement("canvas"),
            scale = Math.min(1, 1200 / Math.max(el.naturalWidth, el.naturalHeight));
          c.width = Math.round(el.naturalWidth * scale);
          c.height = Math.round(el.naturalHeight * scale);
          c.getContext("2d").drawImage(el, 0, 0, c.width, c.height);
          items.push({
            kind: "image",
            group,
            label: el.alt || "Output",
            detail: "",
            thumb: c.toDataURL("image/webp", 0.85),
          });
        } catch {}
        continue;
      }
      const heading = compact(el.innerText || "");
      if (!isControl && sections.test(heading)) {
        group = /devices|computers/i.test(heading)
          ? "devices"
          : /files|outputs/i.test(heading)
            ? "outputs"
            : /scheduled|upcoming/i.test(heading)
              ? "scheduled"
              : "activity";
        labels.add(group);
        continue;
      }
      if (!isControl && (el.parentElement.closest(interactive) || !heading)) continue;
      if (isControl && el.parentElement.closest("button,[role=button],a[href]")) continue;
      if (
        el.matches("a:not([download])") &&
        (!el.href.startsWith("https://chatgpt.com/dots/") || el.target === "_blank")
      )
        continue;
      if (
        el.matches("input") &&
        !/^(text|date|time|datetime-local|number|checkbox|radio|color)$/.test(el.type)
      )
        continue;
      const kind = el.matches(
        "[role=switch],[role=checkbox],input[type=checkbox],input[type=radio]",
      )
        ? "toggle"
        : el.matches("textarea,input,select")
          ? "field"
          : isControl
            ? "button"
            : "text";
      const lines = (el.innerText || "").split("\n").map(compact).filter(Boolean);
      if (isControl && lines.length === 1) {
        const fragments = [...el.querySelectorAll("span,p,div")]
          .filter((child) => !child.childElementCount && visible(child))
          .map((child) => compact(child.innerText))
          .filter(Boolean);
        if (fragments.length === 2 && fragments.join("") === lines[0].replace(/\s*·\s*/g, ""))
          lines.splice(0, 1, ...fragments);
      }
      const label = compact(
        el.getAttribute("aria-label") ||
          el.labels?.[0]?.innerText ||
          el.getAttribute("title") ||
          el.getAttribute("placeholder") ||
          lines[0] ||
          el.querySelector("img")?.alt ||
          "",
      );
      if (
        !label ||
        label.length > 4000 ||
        /password|passkey|secret|api key|token|billing|log out|sign out|delete account|payment|verification code/i.test(
          label,
        )
      )
        continue;
      const category = el.matches("[data-device-id]")
        ? "devices"
        : el.matches("[data-output-id]")
          ? "outputs"
          : el.matches("[data-schedule-id]")
            ? "scheduled"
            : el.matches("[data-activity-id],[data-task-id]")
              ? "activity"
              : group;
      const detail = lines
        .filter((l, i) => i || l !== label)
        .join(" · ")
        .slice(0, 1200);
      const item = { group: category, kind, label, detail };
      if (category === "outputs" && (el.matches("a[download]") || el.querySelector("a[download]")))
        item.file = true;
      if (kind === "field") {
        item.type = el.localName === "input" ? el.type : el.localName;
        item.value = el.value.slice(0, 8000);
        if (el.localName === "select")
          item.options = [...el.options]
            .filter((o) => !o.disabled)
            .map((o) => ({ label: o.label, value: o.value }));
      }
      if (kind === "toggle")
        item.checked = el.checked ?? el.getAttribute("aria-checked") === "true";
      if (
        isControl &&
        !el.matches(":disabled,[aria-disabled=true],[readonly]") &&
        !el.closest("[aria-disabled=true]") &&
        !/^(allow|always allow|approve|grant|authorize|send|connect|buy|pay|install|sign in|accept|deny|reject|share|enable access)\b/i.test(
          label,
        )
      ) {
        const prior = previous.get(el);
        const ref =
          prior?.root === root && prior.title === title && prior.signature === JSON.stringify(item)
            ? prior.ref
            : crypto.randomUUID();
        refs.set(ref, { el, signature: JSON.stringify(item), root, category, label, title });
        item.ref = ref;
      }
      const img = el.querySelector("img");
      if (img?.naturalWidth && category === "outputs" && items.length < 80) {
        try {
          const c = document.createElement("canvas");
          c.width = c.height = 32;
          c.getContext("2d").drawImage(img, 0, 0, 32, 32);
          item.thumb = c.toDataURL("image/png");
        } catch {}
      }
      items.push(item);
    }
    window[scope] = refs;
    return { state: "panel", title, items, groups: [...labels] };
  }
  if (action === "panelAction" || action === "panelRead") {
    const root = front();
    if (!root || !valid()) return null;
    if (action === "panelRead") return snapshot(root);
    const old = window[scope]?.get(expected.ref);
    if (!old || old.root !== root || !old.el.isConnected) return { state: "stale" };
    const current = snapshot(root);
    const entry = current?.items.find((i) => i.ref && window[scope].get(i.ref)?.el === old.el);
    if (
      !entry ||
      current.title !== old.title ||
      window[scope].get(entry.ref).signature !== old.signature
    )
      return { state: "stale" };
    window[scope].clear();
    const el = old.el;
    if (entry.kind === "field") {
      if (
        typeof expected.value !== "string" ||
        expected.value.length > 8000 ||
        (entry.options && !entry.options.some((o) => o.value === expected.value))
      )
        return null;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(
        el,
        expected.value,
      );
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.blur();
    } else el.click();
    await wait(350);
    return snapshot(front()) || { state: "closed" };
  }
  let panel = surface();
  if (!panel) {
    const open = await find(profile, 35);
    if (!open || !valid()) return null;
    open.click();
    panel = await find(surface, 30);
  }
  if (!panel || !valid()) return null;
  // No activity, output thumbnails or action references are needed for artwork.
  if (action === "dashboard" && expected.artworkOnly) return { state: "panel" };
  if (
    [
      "dashboard",
      "customPanel",
      "schedulePanel",
      "behaviorPanel",
      "memoryPanel",
      "contactPanel",
      "optionsPanel",
    ].includes(action)
  ) {
    if (action !== "dashboard") {
      const pattern =
        action === "optionsPanel"
          ? /^(more|more options|profile options|dot options)$/i
          : action === "schedulePanel"
            ? /^scheduled(?: tasks)?$/i
            : /^(customize|edit)(?: dot| profile| appearance)?$/i;
      const button = controls(panel).find((el) => pattern.test(caption(el)));
      if (button) {
        button.click();
        await wait(350);
      }
      const sub = {
        contactPanel: /^contact(?: info(?:rmation)?)?$/i,
        memoryPanel: /^memory$/i,
        behaviorPanel: /^behavior$/i,
      }[action];
      if (sub) {
        const next = await find(() =>
          controls(front() || panel).find((el) => sub.test(caption(el))),
        );
        if (next) {
          next.click();
          await wait(300);
        }
      }
    }
    return snapshot(front() || panel);
  }
  const nav = async (pattern) => {
    const el = await find(() => controls(surface() || panel).find((b) => pattern.test(caption(b))));
    if (!el || !valid()) return false;
    if (el.getAttribute("aria-selected") !== "true") el.click();
    return true;
  };
  if (action === "customize") {
    const button = await find(() => {
      const buttons = controls(surface() || panel);
      return (
        buttons.find((el) => /^customize(?: dot)?$/i.test(caption(el))) ??
        buttons.find((el) => /^edit (?:dot(?: profile)?|appearance|avatar)$/i.test(caption(el)))
      );
    });
    if (!valid()) return null;
    if (!button) return { state: "profile" };
    button.click();
    return { state: "opened" };
  }
  const paths = {
    behavior: [/^customize(?: dot)?$/i, /^behavior$/i],
    memory: [/^customize(?: dot)?$/i, /^memory$/i],
    contact: [/^customize(?: dot)?$/i, /^contact info(?:rmation)?$/i],
    computers: [/^(computers|devices|computer access|local computer)$/i],
    scheduled: [/^scheduled(?: tasks)?$/i],
    pause: [/^(more|more options|profile options|dot options)$/i],
  };
  if (action === "schedules" || action === "schedule") {
    if (!(await nav(paths.scheduled[0]))) return { state: "profile" };
  }
  if (Object.hasOwn(paths, action)) {
    for (const pattern of paths[action]) if (!(await nav(pattern))) return { state: "profile" };
    return { state: "opened" };
  }
  if (action === "activity") return { state: "opened" };
  if (!["tasks", "timeline", "schedules", "schedule"].includes(action)) return null;
  const items = () =>
    [
      ...(surface() || panel).querySelectorAll(
        '[data-task-id],[data-activity-id],[data-schedule-id],[data-testid*="schedule-row"],[data-testid*="task-row"],[data-testid*="activity-item"],a[href*="/tasks/"],a[href*="/codex/"],[role="listitem"] button,li > button',
      ),
    ].filter(
      (el) =>
        visible(el) &&
        !el.closest("footer") &&
        !el.querySelector("[data-task-id],[data-activity-id]") &&
        caption(el) &&
        !/^(delete|allow|approve|cancel|pause|resume|decline|stop|confirm|reject|more|edit)\b/i.test(
          caption(el),
        ),
    );
  await find(() => items().length, 18);
  if (!valid()) return null;
  const list = items().slice(0, 100);
  if (action === "timeline" || action === "schedule") {
    // Only highlight the selected item. The user opens its details and
    // makes any decisions on ChatGPT. Never execute a row's nested actions.
    const item = list.find((el) => caption(el).slice(0, 300) === expected.label);
    if (!item) return { state: "profile" };
    item.scrollIntoView({ block: "center" });
    item.style.outline = "2px solid #40b6bb";
    return { state: "opened" };
  }
  return { state: "tasks", tasks: [...new Set(list.map((el) => caption(el).slice(0, 300)))] };
}
