import { useEffect, useRef, useState } from "react";
import { AudioLines } from "lucide-react";
import { useGT } from "gt-react";

type Capture = {
  recorder?: MediaRecorder;
  cancelled?: boolean;
  limit?: ReturnType<typeof setTimeout>;
};

export function DotVoice({
  add,
  disabled,
  setRecording,
}: {
  add: (files: FileList) => void;
  disabled: boolean;
  setRecording: (active: boolean) => void;
}) {
  const gt = useGT();
  const current = useRef<Capture | null>(null);
  const [error, setError] = useState("");
  const [active, setActive] = useState(false);
  function finish(cancel = false) {
    const capture = current.current;
    if (!capture) return;
    clearTimeout(capture.limit);
    if (cancel || !capture.recorder) {
      capture.cancelled = true;
      current.current = null;
      setRecording(false);
      setActive(false);
    }
    if (capture.recorder?.state === "recording") capture.recorder.stop();
    capture.recorder?.stream.getTracks().forEach((track) => track.stop());
  }
  useEffect(() => {
    const cancel = () => finish(true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("blur", cancel);
      cancel();
    };
  }, []);
  useEffect(() => {
    if (disabled) finish(true);
  }, [disabled]);
  async function start() {
    if (disabled || current.current) return;
    setError("");
    const capture: Capture = {};
    current.current = capture;
    setRecording(true);
    setActive(true);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (capture.cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      capture.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onerror = () => {
        if (!capture.cancelled) {
          finish(true);
          setError(gt`Recording failed.`);
        }
      };
      recorder.onstop = () => {
        recorder.stream.getTracks().forEach((t) => t.stop());
        if (capture.cancelled || current.current !== capture) return;
        clearTimeout(capture.limit);
        current.current = null;
        setActive(false);
        setRecording(false);
        if (!chunks.length) return;
        const ext = recorder.mimeType.includes("mp4")
          ? "m4a"
          : recorder.mimeType.includes("ogg")
            ? "ogg"
            : "webm";
        const files = new DataTransfer();
        files.items.add(
          new File(chunks, "Voice-" + Date.now() + "." + ext, { type: recorder.mimeType }),
        );
        add(files.files);
      };
      recorder.start();
      capture.limit = setTimeout(() => finish(), 120000);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      if (!capture.cancelled) {
        finish(true);
        setError(gt`Microphone unavailable. Check microphone access.`);
      }
    }
  }
  const label = active ? gt`Release to attach` : gt`Hold to record voice message`;
  return (
    <>
      {error && (
        <span role="status" className="text-xs text-destructive">
          {error}
        </span>
      )}
      <button
        type="button"
        disabled={disabled}
        aria-label={label}
        title={label}
        aria-pressed={active}
        className="grid size-8 shrink-0 touch-none place-items-center rounded-full hover:bg-accent aria-pressed:bg-destructive aria-pressed:text-white disabled:opacity-40"
        onPointerDown={(e) => {
          if (e.button === 0) {
            e.currentTarget.setPointerCapture(e.pointerId);
            void start();
          }
        }}
        onPointerUp={() => finish()}
        onPointerCancel={() => finish(true)}
        onLostPointerCapture={() => {
          if (current.current?.recorder?.state === "recording") finish(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") finish(true);
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            if (!e.repeat) void start();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === " " || e.key === "Enter") finish();
        }}
        onBlur={() => finish(true)}
      >
        <AudioLines className="size-4" />
      </button>
    </>
  );
}
