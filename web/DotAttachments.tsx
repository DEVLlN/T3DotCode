import { useGT } from "gt-react";
import { FileText, ImageIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DotAttachment } from "./dotDelivery";
import { Dialog, DialogPopup, DialogTitle, DialogTrigger } from "./ui/dialog";

export function DotAttachmentCard({
  file,
  room,
  id,
  index,
}: {
  file: DotAttachment;
  room: string;
  id: string;
  index: number;
}) {
  const gt = useGT();
  const [feedback, setFeedback] = useState("");
  async function download() {
    if (file.local) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file.local);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      return;
    }
    const result = await window.dotChat
      ?.tools?.(room, "download", { id, index, name: file.name })
      .catch(() => null);
    setFeedback(
      result?.state === "requested"
        ? "Download requested"
        : result
          ? "Choose Download in ChatGPT"
          : "Download unavailable.",
    );
  }
  const card = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState("");
  const local = file.local;
  const image = file.image;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Acquire an image only while its message is in view and release local blob URLs on exit.
  useEffect(() => {
    const node = card.current;
    if (!node || !image) return;
    let revision = 0;
    let url = "";
    const release = () => {
      revision++;
      if (url) URL.revokeObjectURL(url);
      url = "";
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        release();
        if (!entry?.isIntersecting) {
          setSrc("");
        } else if (local) {
          url = URL.createObjectURL(local);
          setSrc(url);
        } else {
          const active = revision;
          void window.dotChat
            ?.preview?.(room, id, index)
            .then((result) => {
              if (active === revision && result) setSrc(result);
            })
            .catch(() => {});
        }
      },
      { rootMargin: "240px" },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      release();
    };
  }, [room, id, index, local, image]);

  const label = file.name || (image ? gt`Image` : gt`Attachment`);
  const Icon = image ? ImageIcon : FileText;
  return (
    <div
      ref={card}
      data-slot="dot-attachment"
      className="min-w-0 max-w-full overflow-hidden rounded-xl border border-border/60 bg-background/65 text-foreground"
    >
      {src && image && (
        <Dialog>
          <DialogTrigger
            className="block max-w-full cursor-zoom-in"
            aria-label={gt`Preview ${label}`}
          >
            <img
              className="max-h-44 w-56 max-w-full object-contain"
              src={src}
              alt={label}
              onError={() => setSrc("")}
            />
          </DialogTrigger>
          <DialogPopup variant="media">
            <DialogTitle className="sr-only">{label}</DialogTitle>
            <img src={src} alt={label} className="max-h-[80dvh] max-w-[90vw] object-contain" />
          </DialogPopup>
        </Dialog>
      )}
      <div className="flex min-w-0 items-center gap-2 px-2.5 py-2 text-xs">
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 select-text break-all">{label}</span>
        {(file.local || window.dotChat?.tools) && (
          <button
            type="button"
            className="ml-auto text-xs text-primary hover:underline"
            aria-label={gt`Download ${label}`}
            onClick={() => void download()}
          >
            Download
          </button>
        )}
        {feedback && <span role="status">{feedback}</span>}
      </div>
    </div>
  );
}
