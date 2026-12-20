import { T, useGT } from "gt-react";
import { LoaderCircle, Monitor, MousePointer2, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { observeResize } from "~/lib/observeResize";
import type { PreviewMiniPlayerSize, PreviewMiniPlayerPosition } from "~/previewMiniPlayerStore";
import { FloatingPreviewShell } from "./preview/FloatingPreviewShell";
import { resolvePreviewMiniPlayerFrame } from "./preview/previewMiniPlayerLayout";
import { Button } from "./ui/button";

const sourceSize = { width: 1140, height: 800 };

type Props = { room: string; onClose: () => void };
export function DotComputerPreview(props: Props) {
  const [attempt, retry] = useState(0);
  return <ComputerPlayer {...props} key={attempt} retry={() => retry((n) => n + 1)} />;
}
function ComputerPlayer({ room, onClose, retry }: Props & { retry: () => void }) {
  const gt = useGT();
  const host = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<PreviewMiniPlayerSize | null>(null);
  const [position, setPosition] = useState<PreviewMiniPlayerPosition | null>(null);
  const [width, setWidth] = useState<number | null>(null);

  const [status, setStatus] = useState<"connecting" | "unavailable" | "preview" | "interactive">(
    "connecting",
  );
  const [src, setSrc] = useState("");
  const bridge = window.dotChat;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The available canvas changes with the dock, the composer and the app window.
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    return observeResize(element, ([entry]) => {
      if (entry) setContainer({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Own the isolated viewer and sample it only while this preview is on screen.
  useEffect(() => {
    if (!bridge?.control) return;

    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function sample() {
      if (!active) return;
      if (document.hidden) {
        timer = setTimeout(sample, 1000);
        return;
      }
      const result = await bridge?.computer?.(room, "frame").catch(() => null);
      if (!active) return;
      if (!result) {
        setStatus("unavailable");
        void bridge?.computer?.(room, "close").catch(() => {});
        return;
      }
      if (result.state === "preview") {
        setSrc(result.src);
        setStatus("preview");
      } else if (result.state === "interactive") setStatus("interactive");
      else if (result.state === "viewer") {
        setSrc("");
        setStatus("preview");
      }
      timer = setTimeout(sample, result.state === "preview" ? 500 : 1000);
    }
    void bridge
      .control("computer", room)
      .catch(() => null)
      .then((result) => {
        if (!active) return;
        if (result?.state === "opened") void sample();
        else setStatus("unavailable");
      });
    return () => {
      active = false;
      clearTimeout(timer);
      void bridge.computer?.(room, "close").catch(() => {});
    };
  }, [room, bridge]);
  const frame =
    container && resolvePreviewMiniPlayerFrame({ width, position, container, source: sourceSize });
  const interactive = status === "interactive";
  const openOnly = interactive || !src;
  const label = openOnly ? gt`Show Dot computer window` : gt`Take control of Dot computer`;
  return (
    <div
      ref={host}
      className="pointer-events-none absolute inset-0"
      data-slot="dot-computer-preview"
    >
      <FloatingPreviewShell
        sourceKey="dot-computer"
        sourceSize={sourceSize}
        frame={frame}
        container={container}
        label={gt`Floating Dot computer preview`}
        onOpenInPanel={undefined}
        onClose={onClose}
        onMove={setPosition}
        onResize={(next) => {
          setWidth(next.width);
          setPosition({ x: next.x, y: next.y });
        }}
      >
        {() => (
          <div className="pointer-events-auto absolute inset-0 z-[48] flex flex-col items-center justify-center gap-2 overflow-hidden rounded-[inherit] bg-muted text-xs text-muted-foreground">
            {status === "connecting" ? (
              <>
                <LoaderCircle className="size-5 animate-spin" />
                <span role="status">
                  <T>Connecting to Dot computer…</T>
                </span>
              </>
            ) : status === "unavailable" ? (
              <>
                <Monitor className="size-5" />
                <span role="status">
                  <T>No computer preview available</T>
                </span>
                <Button variant="outline" size="sm" onClick={retry}>
                  <RotateCw />
                  <T>Try again</T>
                </Button>
              </>
            ) : (
              <button
                type="button"
                className="group relative flex size-full cursor-pointer items-center justify-center focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                aria-label={label}
                onClick={async () => {
                  const result = await bridge
                    ?.computer?.(room, openOnly ? "open" : "control")
                    .catch(() => null);
                  if (result?.state === "interactive") setStatus("interactive");
                }}
              >
                {!openOnly && (
                  <img src={src} alt="" draggable={false} className="size-full object-contain" />
                )}
                <span
                  className={
                    openOnly
                      ? "flex items-center gap-1.5"
                      : "absolute bottom-3 flex items-center gap-1.5 rounded-full bg-background/95 px-3 py-1.5 text-foreground opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100"
                  }
                >
                  <MousePointer2 className="size-3.5" />
                  {openOnly ? gt`Show computer window` : gt`Take control`}
                </span>
              </button>
            )}
          </div>
        )}
      </FloatingPreviewShell>
    </div>
  );
}
