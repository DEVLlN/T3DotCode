import { useEffect, useRef } from "react";
import { DotIcon, useDotIdentity } from "./DotIdentity";

// The bridge supplies a flattened 96px PNG. Only separate a matching pair of
// dark oval eyes on a light face. Keep other artwork intact.
function separateEyes(image: HTMLImageElement, body: HTMLCanvasElement, eyes: HTMLCanvasElement) {
  const ctx = body.getContext("2d");
  const overlay = eyes.getContext("2d");
  if (!ctx || !overlay) return false;
  ctx.clearRect(0, 0, 96, 96);
  ctx.drawImage(image, 0, 0, 96, 96);
  const face = ctx.getImageData(0, 0, 96, 96);
  const layer = overlay.createImageData(96, 96);
  const pixels = face.data;
  const pair = [];
  for (const start of [23, 48]) {
    let left = 96,
      right = 0,
      top = 96,
      bottom = 0,
      count = 0;
    for (let y = 26; y < 66; y++) {
      for (let x = start; x < start + 25; x++) {
        const i = (y * 96 + x) * 4;
        if (pixels[i + 3] < 240 || Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 110)
          continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        count++;
      }
    }
    const w = right - left + 1;
    const h = bottom - top + 1;
    if (w < 4 || w > 12 || h < w || h > 19 || count < w * h * 0.58 || count > w * h * 0.96)
      return false;
    pair.push({ left, right, top, bottom, w, h });
  }
  const [a, b] = pair;
  if (
    Math.abs(a.top - b.top) > 3 ||
    Math.abs(a.h - b.h) > 3 ||
    Math.abs(a.w - b.w) > 2 ||
    b.left - a.right < 6
  )
    return false;

  for (const { left, right, top, bottom } of pair) {
    for (let y = top - 2; y <= bottom + 2; y++) {
      const row = y * 96;
      const from = (row + left - 3) * 4;
      const to = (row + right + 3) * 4;
      for (const edge of [from, to]) {
        if (
          pixels[edge + 3] < 245 ||
          Math.min(pixels[edge], pixels[edge + 1], pixels[edge + 2]) < 155
        )
          return false;
      }
      for (let x = left - 2; x <= right + 2; x++) {
        const i = (row + x) * 4;
        const t = (x - left + 3) / (right - left + 6);
        layer.data.set(pixels.subarray(i, i + 4), i);
        for (let c = 0; c < 3; c++) pixels[i + c] = pixels[from + c] * (1 - t) + pixels[to + c] * t;
        if (pixels[i] - layer.data[i] < 8) layer.data[i + 3] = 0;
      }
    }
  }
  ctx.putImageData(face, 0, 0);
  overlay.putImageData(layer, 0, 0);
  return true;
}

export function DotPortrait() {
  const { icon, name } = useDotIdentity();
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = host.current!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const image = root.querySelector("img");
    const [body, eyes] = root.querySelectorAll("canvas");
    let frame = 0;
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
        root.style.setProperty(
          "--gaze",
          `translate(${(dx * 4) / distance}px,${(dy * 3) / distance}px)`,
        );
      });
    }
    function start() {
      if (image) {
        if (!image.naturalWidth || !separateEyes(image, body, eyes)) return;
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
