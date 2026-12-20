async function openComputerPanel(room, name) {
  const here = () =>
    location.origin === "https://chatgpt.com" &&
    location.pathname + location.search + location.hash === room;
  const shown = (el) =>
    el.getClientRects().length && !el.closest('[hidden],[inert],[aria-hidden="true"]');
  const label = (el) =>
    (el.getAttribute("aria-label") || el.innerText || el.title || "")
      .replaceAll("’", "'")
      .trim()
      .toLowerCase();
  const owner = name.replaceAll("’", "'").trim().toLowerCase();
  const openLabels = new Set([
    "computer",
    "open computer",
    "open cloud browser",
    "open browser",
    "open " + owner + "'s browser",
    "open " + owner + "'s computer",
    owner + "'s computer",
    owner + "'s browser",
    "your dot's computer",
    "your dot's browser",
  ]);
  const find = (selector, matches) =>
    [...document.querySelectorAll(selector)].find(
      (el) =>
        shown(el) &&
        !el.disabled &&
        el.getAttribute("aria-disabled") !== "true" &&
        !el.closest('.message-row,[data-role="composer"],nav,[data-testid="sidebar"]') &&
        matches(label(el)),
    );
  const panel =
    '[data-app-shell-focus-area="right-panel"],[data-testid="computer-viewer"],[data-testid="browser-viewer"]';
  const wait = async (fn, count) => {
    for (let i = 0; i < count && here(); i++) {
      const result = fn();
      if (result) return result;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  };
  const controls =
    '[aria-label="Dot controls"] button,button[aria-label="More"],button[aria-label="Dot controls"]';
  const first = await wait(
    () =>
      document.querySelector('[data-role="composer"]') &&
      (find('[aria-label="Dot controls"] button', (text) => text === "more") ||
        find(controls, (text) => text === "more") ||
        find("button", (text) => openLabels.has(text)) ||
        find(controls, (text) => text === "dot controls")),
    90,
  );
  if (!first) return false;
  const active = () =>
    [...document.querySelectorAll(panel)].find(
      (el) =>
        shown(el) &&
        (el.querySelector("canvas,video,iframe") ||
          /computer|browser/i.test(el.getAttribute("aria-label") || "")),
    );
  let previousMenu;
  if (!active()) {
    const throughMenu = !openLabels.has(label(first));
    if (throughMenu && first.getAttribute("aria-haspopup") === "menu") {
      first.focus();
      first.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true }),
      );
      if (!(await wait(() => document.querySelector('[role="menu"]:not([hidden])'), 3)))
        first.click();
    } else first.click();
    if (throughMenu) {
      const item = await wait(
        () =>
          find(
            '[role="menuitem"],[role="menu"] button,[role="dialog"] button,[role="option"],[data-radix-popper-content-wrapper] button',
            (text) => openLabels.has(text),
          ),
        30,
      );
      if (!item) return false;
      previousMenu = item.closest('[role="menu"],[role="dialog"]');
      item.click();
    }
  }
  // Only expose the Dot viewer and its own window choices or consent prompts.
  const surface = await wait(
    () =>
      active() ||
      [...document.querySelectorAll('[role="dialog"],[role="menu"]')].find(
        (el) =>
          el !== previousMenu && shown(el) && /browser|computer|window|devices/.test(label(el)),
      ),
    60,
  );
  if (!surface || !here()) return false;
  return true;
}
