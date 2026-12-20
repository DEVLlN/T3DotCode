// Runs only on an isolated, signed-in ChatGPT Dot view. Navigation labels
// are fixed. Never click a task decision, grant, pause, delete or send.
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
      (el) => visible(el) && !el.matches('[data-testid*="account"],[data-testid*="user-profile"]'),
    );
  const surface = () =>
    [
      ...document.querySelectorAll(
        '[data-testid="dot-activity"],[data-testid="dot-profile"],[data-role="dot-activity"],[role="dialog"],[data-app-shell-focus-area="right-panel"],[data-retained-panel-content]',
      ),
    ]
      .reverse()
      .find(
        (el) =>
          visible(el) &&
          /activity|customize|scheduled|tasks|in progress|completed/i.test(el.innerText),
      );
  const caption = (el) =>
    (el.getAttribute("aria-label") || el.innerText || "").trim().replace(/\s+/g, " ");
  const controls = (root) =>
    [
      ...root.querySelectorAll('button:not(:disabled),a[href],[role="tab"],[role="menuitem"]'),
    ].filter(visible);
  if (!valid()) return null;
  let panel = surface();
  if (!panel) {
    const open = await find(profile, 35);
    if (!open || !valid()) return null;
    open.click();
    panel = await find(surface, 30);
  }
  if (!panel || !valid()) return null;
  const nav = async (pattern) => {
    const el = await find(() => controls(surface() || panel).find((b) => pattern.test(caption(b))));
    if (!el || !valid()) return false;
    if (el.getAttribute("aria-selected") !== "true") el.click();
    return true;
  };
  const paths = {
    customize: [/^customize(?: dot)?$/i],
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
