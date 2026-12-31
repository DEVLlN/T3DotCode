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
  outputRef,
}: {
  outputRef?: string;
  file: DotAttachment;
  room: string;
  id: string;
  index: number;
}) {
  const gt = useGT();
  const [feedback, setFeedback] = useState("");
  const [preview, setPreview] = useState<{ url: string; type: string; text?: string } | null>(null);
  const [reading, setReading] = useState(false);
  const previewUrl = preview?.url;
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );
  async function acquire() {
    if (file.local) return file.local;
    const r = await window.dotChat?.tools?.(room, "file", {
      id,
      index,
      name: file.name,
      ...(outputRef ? { ref: outputRef } : {}),
    });
    if (
      r?.state !== "file" ||
      !r.data ||
      r.data.length > 17000000 ||
      !/^data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]+=*$/.test(r.data)
    )
      return null;
    // The desktop permits blob URLs but blocks fetch(data:). Decode the
    // validated payload locally, keeping the original MIME type.
    const comma = r.data.indexOf(",");
    const bytes = Uint8Array.from(atob(r.data.slice(comma + 1)), (c) => c.charCodeAt(0));
    return new Blob([bytes], { type: r.data.slice(5, r.data.indexOf(";")) });
  }
  async function inspect() {
    setReading(true);
    setFeedback("");
    try {
      const blob = await acquire();
      if (!blob && !outputRef) {
        const result = await window.dotChat?.tools?.(room, "openFile", { id, index, name: file.name });
        if (result?.state === "opened") return;
      }
      if (!blob || blob.size > 12582912) throw Error();
      const type = blob.type.toLowerCase();
      if (
        /^(text\/(plain|csv|markdown)|application\/json)$/.test(type) ||
        /\.(txt|csv|md|json|log)$/i.test(file.name)
      ) {
        setPreview({
          url: "",
          type: "text",
          text:
            (await blob.slice(0, 512000).text()) +
            (blob.size > 512000 ? "\n… Preview limited to 500 KB" : ""),
        });
      } else if (
        /^(application\/pdf|image\/(jpeg|webp|png|gif)|audio\/(ogg|mpeg|wav|mp4)|video\/(mp4|webm))$/.test(
          type,
        )
      ) {
        setPreview({ url: URL.createObjectURL(blob), type });
      } else throw Error();
    } catch {
      setFeedback("Preview unavailable. Try downloading the file.");
    } finally {
      setReading(false);
    }
  }
  async function download() {
    const localFile = file.local ?? (await acquire().catch(() => null));
    if (localFile) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(localFile);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      return;
    }
    if (outputRef) {
      setFeedback("This output is no longer available.");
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
        {(!image || !src) && (
          <button
            type="button"
            disabled={reading}
            aria-label={gt`Preview ${label}`}
            className="text-primary hover:underline"
            onClick={() => void inspect()}
          >
            {reading ? "Loading…" : "Preview"}
          </button>
        )}
        {preview && (
          <Dialog
            open
            onOpenChange={(open) => {
              if (!open) setPreview(null);
            }}
          >
            <DialogPopup className="max-w-3xl p-5">
              <DialogTitle className="truncate pr-8">{label}</DialogTitle>
              {preview.type === "text" ? (
                <pre className="max-h-[70dvh] select-text overflow-auto whitespace-pre-wrap break-words text-xs">
                  {preview.text}
                </pre>
              ) : preview.type === "application/pdf" ? (
                <iframe title={label} src={preview.url} className="h-[70dvh] w-full" />
              ) : preview.type.startsWith("audio/") ? (
                <audio controls src={preview.url} />
              ) : preview.type.startsWith("video/") ? (
                <video controls className="max-h-[70dvh]" src={preview.url} />
              ) : (
                <img alt={label} src={preview.url} className="max-h-[70dvh] object-contain" />
              )}
            </DialogPopup>
          </Dialog>
        )}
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
