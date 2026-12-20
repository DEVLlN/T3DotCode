function computerSurface(room, action) {
  if (
    location.origin !== "https://chatgpt.com" ||
    location.pathname + location.search + location.hash !== room
  )
    return false;
  const visible = (el) =>
    el.checkVisibility({ visibilityProperty: true }) &&
    el.getClientRects().length &&
    !el.closest('[hidden],[inert],[aria-hidden="true"]');
  const panel = [
    ...document.querySelectorAll(
      '[data-app-shell-focus-area="right-panel"],[data-testid="computer-viewer"],[data-testid="browser-viewer"]',
    ),
  ].find(
    (el) =>
      visible(el) &&
      (el.querySelector("canvas,video,iframe") ||
        /computer|browser/i.test(el.getAttribute("aria-label") || "")),
  );
  const dialog = [
    ...document.querySelectorAll('[role="dialog"],[role="alertdialog"],[role="menu"]'),
  ].find(visible);
  if (dialog) return !!panel || /computer|browser|window/i.test(dialog.innerText);
  if (!panel) return false;
  if (action === "frame") {
    // On macOS a hidden BrowserWindow can have no compositor surface.
    // Read only the visible remote stream, never the rest of the page.
    const src = [...panel.querySelectorAll("video,canvas")]
      .filter((el) => visible(el) && el.clientWidth >= 120 && el.clientHeight >= 80)
      .sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
    if (src) {
      const width = src.videoWidth || src.width;
      const height = src.videoHeight || src.height;
      if (width && height) {
        const scale = Math.min(640 / width, 480 / height, 1);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        try {
          canvas.getContext("2d").drawImage(src, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL("image/jpeg", 0.75);
        } catch {
          /* A protected stream remains interactive in the viewer. */
        }
      }
    }
  }
  if (action === "control") {
    // Only the explicit user gesture can request control. Leave confirmations,
    // device choices and other handoffs to the user in the interactive viewer.
    const buttons = [
      ...panel.querySelectorAll('button:not(:disabled):not([aria-disabled="true"])'),
    ].filter(
      (el) =>
        visible(el) &&
        /^(take control|take over)$/i.test((el.getAttribute("aria-label") || el.innerText).trim()),
    );
    if (buttons.length === 1) buttons[0].click();
  }
  return true;
}
