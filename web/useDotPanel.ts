import { useState, type CSSProperties } from "react";
import { RESIZABLE_WIDTH_PROPERTY, useResizableWidth } from "~/hooks/useResizableWidth";
import { observeResize } from "~/lib/observeResize";

const minWidth = 300;
const minThread = 340;

export function useDotPanel(full: boolean) {
  const [available, setAvailable] = useState(1200);
  const maxWidth = Math.max(minWidth, available - minThread);
  const resize = useResizableWidth({
    edge: "left",
    storageKey: "t3.dot.width",
    defaultWidth: Math.min(500, Math.round(available * 0.36)),
    minWidth,
    maxWidth,
  });
  function ref(panel: HTMLElement | null) {
    if (full || !panel) return;
    const root = panel.ownerDocument.documentElement;
    const row = panel.parentElement!;
    const measure = () => {
      const rect = panel.getBoundingClientRect();
      const floating = getComputedStyle(panel).position === "fixed";
      // Thread layout controls are fixed to the viewport, outside the flex row.
      root.style.setProperty("--dot-panel-width", floating ? "0px" : rect.width + "px");
      const thread = panel.previousElementSibling;
      const left = thread?.getBoundingClientRect().left ?? 0;
      setAvailable(Math.round(rect.right - Math.max(0, left)));
    };
    measure();
    const stop = observeResize(
      [row, panel, ...(panel.previousElementSibling ? [panel.previousElementSibling] : [])],
      measure,
    );
    return () => {
      stop();
      root.style.removeProperty("--dot-panel-width");
    };
  }
  return {
    ref,
    minWidth,
    maxWidth,
    ...resize,
    style: full
      ? undefined
      : ({ [RESIZABLE_WIDTH_PROPERTY]: resize.width + "px" } as CSSProperties),
  };
}
