import { useEffect, useRef } from "react";
import { DotIcon, useDotIdentity } from "./DotIdentity";
import { separateEyes } from "./dotEyes";

export function DotPortrait() {
  const { icon, name } = useDotIdentity();
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = host.current!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const image = root.querySelector("img");
    const layers = root.querySelectorAll("canvas");
    const body = layers.item(0);
    const eyes = layers.item(1);
    let frame = 0;
    let travel = 7;
    function reset() {
      cancelAnimationFrame(frame);
      root.style.removeProperty("--gaze");
    }
    function move(event: PointerEvent) {
      if (event.pointerType === "touch" || reduced.matches) return reset();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = root.getBoundingClientRect();
        const dx = event.clientX - rect.left - rect.width / 2;
        const dy = event.clientY - rect.top - rect.height / 2;
        const distance = Math.max(120, Math.hypot(dx, dy));
        const scale = (image ? rect.width / 96 : 36 / 96) / distance;
        root.style.setProperty("--gaze", `translate(${dx * travel * scale}px,${dy * 5 * scale}px)`);
      });
    }
    function start() {
      if (image) {
        if (!image.naturalWidth) return;
        const range = separateEyes(image, body, eyes);
        if (!range) return;
        travel = range;
        image.style.visibility = "hidden";
        body.hidden = eyes.hidden = false;
      } else if (!name) return;
      window.addEventListener("pointermove", move, { passive: true });
      document.addEventListener("pointerleave", reset);
      window.addEventListener("blur", reset);
      reduced.addEventListener("change", reset);
    }
    if (image && !image.complete) image.addEventListener("load", start);
    else start();
    return () => {
      reset();
      image?.removeEventListener("load", start);
      if (image) image.style.removeProperty("visibility");
      if (body) body.hidden = eyes.hidden = true;
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", reset);
      window.removeEventListener("blur", reset);
      reduced.removeEventListener("change", reset);
    };
  }, [icon, name]);

  return (
    <span
      ref={host}
      aria-hidden="true"
      className="relative block size-14 [@media(max-height:520px)]:size-9"
    >
      <DotIcon className="block size-full" />
      {icon && (
        <>
          <canvas hidden width={96} height={96} className="absolute inset-0 size-full" />
          <canvas
            hidden
            width={96}
            height={96}
            className="absolute inset-0 size-full motion-safe:transition-transform motion-safe:duration-100"
            style={{ transform: "var(--gaze, none)" }}
          />
        </>
      )}
    </span>
  );
}
