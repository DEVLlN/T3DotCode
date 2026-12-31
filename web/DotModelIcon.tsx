import { useSyncExternalStore } from "react";
import { dotModelIcon, subscribeDotIcons } from "./dotModelIcons.js";

export function DotModelIcon({ model }: { model?: string | undefined }) {
  const icon = useSyncExternalStore(subscribeDotIcons, () => dotModelIcon(model));
  const className = "size-4 shrink-0 scale-125 object-contain";
  return icon ? <img alt="" src={icon} className={className} /> : <DotFace name="Dot" className={className} />;
}

export function DotFace({ name, className }: { name: string | undefined; className: string }) {
  // A neutral face for a known Dot while its artwork is unavailable.
  // Never infer a user's design from their Dot's name.
  if (name)
    return (
      <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
        <rect x="1" y="7" width="34" height="23" rx="11.5" fill="var(--color-slate-300)" />
        <rect x="1.5" y="6" width="33" height="21" rx="10.5" fill="var(--color-zinc-50)" />
        <g
          className="motion-safe:transition-transform motion-safe:duration-100"
          style={{ transform: "var(--gaze, none)" }}
        >
          <ellipse cx="14" cy="17" rx="1.45" ry="2.45" fill="var(--color-zinc-800)" />
          <ellipse cx="22" cy="17" rx="1.45" ry="2.45" fill="var(--color-zinc-800)" />
        </g>
      </svg>
    );
  return (
    <span
      aria-hidden="true"
      className={
        className +
        " rounded-full bg-[radial-gradient(circle_at_30%_24%,#e2fff8,#40cbb4_36%,#467fe7_68%,#5544ba)]"
      }
    />
  );
}
