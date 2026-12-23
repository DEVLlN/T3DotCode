import { T, useGT } from "gt-react";
import { ArrowUp, LoaderCircle, Mic, Reply, Paperclip, Phone, X } from "lucide-react";
import { useEffect, useRef, type RefObject } from "react";
import { usePrimaryEnvironmentId } from "~/state/environments";
import {
  SpeechTextField,
  TextFieldDictationCover,
  TextFieldSpeechControls,
  type TextFieldSpeech,
} from "~/speech/useTextFieldSpeech";
import { ComposerSurface } from "./chat/ComposerSurface";
import { useStableCallback } from "~/hooks/useStableCallback";
import { useDictationSubmissionShortcut } from "~/speech/useDictationSubmissionShortcut";
import { prepareRecordingMicrophones } from "~/speech/browserMicrophones";
import { DotVoice } from "./DotVoice";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";

type Props = {
  textarea: RefObject<HTMLTextAreaElement | null>;
  reply: { author: string; text: string } | null;
  cancelReply: () => void;
  draft: string;
  setDraft: (value: string) => void;
  files: File[];
  add: (files: FileList) => void;
  remove: (index: number) => void;
  room: string;
  submit: (text: string) => void;
  control: (action: "attach" | "call" | "hangup" | "dictate") => void;
  direct: boolean;
  ready: boolean;
  calling: boolean;
  recording: boolean;
  setRecording: (value: boolean) => void;
  uploads: boolean;
  sending: boolean;
  blocked: boolean;
};

export function DotComposer(props: Props) {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  return props.direct && environmentId ? (
    <SpeechTextField
      environmentId={environmentId}
      ownerKey={"dot-composer:" + props.room}
      label={gt`Dot`}
      text={props.draft}
      textareaRef={props.textarea}
      onTextChange={props.setDraft}
      disabled={props.sending || props.blocked || props.calling || props.recording}
    >
      {(speech) => <DotComposerBody {...props} speech={speech} />}
    </SpeechTextField>
  ) : (
    <DotComposerBody {...props} />
  );
}

function DotComposerBody(props: Props & { speech?: TextFieldSpeech }) {
  const gt = useGT();
  const textarea = props.textarea;
  const picker = useRef<HTMLInputElement>(null);
  const { draft, setDraft, files, ready, sending, calling, blocked, direct, uploads, speech } =
    props;
  const locked = sending || blocked || calling || props.recording;
  const dictating = !!speech?.blocksSubmission;
  const queued = !!speech?.sendPending;
  const canSend =
    ready &&
    !locked &&
    !queued &&
    !speech?.preparing &&
    (dictating || !!draft.trim() || files.length > 0);
  const prewarm = speech?.available ? speech.prewarm : undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Ask the selected voice destination to prepare when the composer appears. No audio is opened here.
  useEffect(() => {
    prewarm?.();
  }, [prewarm]);

  // The transcript can arrive before React has committed the new textarea value.
  // Send that exact text, only if the original destination and context are intact.
  const submitTranscript = useStableCallback((text: string, original: Props) => {
    if (
      !ready ||
      locked ||
      props.room !== original.room ||
      props.files !== original.files ||
      props.reply !== original.reply ||
      !textarea.current?.isConnected
    )
      return;
    props.submit(text);
  });
  function submit() {
    if (!canSend) return;
    if (speech?.blocksSubmission) {
      speech.submitAfterDictation((text) => submitTranscript(text, props));
    } else props.submit(draft);
  }
  useDictationSubmissionShortcut({
    enabled: dictating && !speech?.preparing,
    onKeyDown(event) {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.repeat) return;
      event.preventDefault();
      event.stopPropagation();
      submit();
    },
  });
  function warmVoice() {
    if (!prewarm || locked || dictating) return;
    prewarm();
    prepareRecordingMicrophones();
  }
  return (
    <ComposerSurface.Shell>
      <ComposerSurface.Host
        className="cursor-text p-1.5 text-sm leading-6 focus-within:ring-1 focus-within:ring-ring/50"
        onPointerEnter={warmVoice}
        onPointerDown={(event) => {
          const target = event.target;
          if (
            event.button !== 0 ||
            !(target instanceof Element) ||
            event.defaultPrevented ||
            target.closest('button,textarea,input,a,[role="button"],[data-slot="dot-reply-target"]')
          )
            return;
          event.preventDefault();
          textarea.current?.focus({ preventScroll: true });
        }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) e.preventDefault();
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          if (uploads && !locked) props.add(e.dataTransfer.files);
        }}
      >
        <input
          ref={picker}
          hidden
          type="file"
          multiple
          aria-label={gt`Select Dot files`}
          onChange={(e) => {
            if (e.target.files) props.add(e.target.files);
            e.target.value = "";
          }}
        />
        {props.reply && (
          <div
            data-slot="dot-reply-target"
            className="mx-1 mb-2 flex min-w-0 items-center gap-2 rounded-lg border-l-2 border-primary bg-background/50 px-2 py-1.5 text-xs"
          >
            <Reply className="size-3.5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{gt`Replying to ${props.reply.author}`}</div>
              <div className="truncate text-muted-foreground">{props.reply.text}</div>
            </div>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={gt`Cancel reply`}
              disabled={sending}
              onClick={() => {
                props.cancelReply();
                textarea.current?.focus();
              }}
            >
              <X />
            </Button>
          </div>
        )}
        {files.length > 0 && (
          <div className="flex flex-wrap gap-1 px-1 pt-1">
            {files.map((file, i) => (
              <Button
                key={file.name}
                size="sm"
                variant="outline"
                disabled={sending}
                aria-label={gt`Remove ${{ file: file.name }}`}
                onClick={() => props.remove(i)}
              >
                <Paperclip />
                <span className="max-w-44 truncate">{file.name}</span>
                <X />
              </Button>
            ))}
          </div>
        )}
        <div className="flex min-w-0 flex-wrap items-end gap-1">
          <Button
            variant="ghost"
            size="icon-sm-pill"
            aria-label={gt`Attach files`}
            title={gt`Attach files`}
            disabled={!ready || locked}
            onClick={() => (uploads ? picker.current?.click() : props.control("attach"))}
          >
            <Paperclip />
          </Button>
          <div className="min-w-0 flex-1 basis-32 @max-[360px]/dot:order-first @max-[360px]/dot:basis-full">
            <TextFieldDictationCover speech={speech}>
              <Textarea
                data-dot-editor=""
                ref={textarea}
                unstyled
                rows={1}
                maxLength={16000}
                aria-label={gt`Message Dot`}
                placeholder={speech?.preparing ? gt`Starting microphone…` : gt`Message`}
                onFocus={warmVoice}
                value={draft}
                readOnly={speech?.freezesEditor}
                className="block w-full [&_textarea]:block [&_textarea]:max-h-[min(28dvh,12rem)] [&_textarea]:resize-none [&_textarea]:px-1"
                onPaste={(event) => {
                  if (uploads && event.clipboardData.files.length) {
                    event.preventDefault();
                    if (!locked) props.add(event.clipboardData.files);
                  }
                }}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Escape" &&
                    props.reply &&
                    !locked &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    event.stopPropagation();
                    props.cancelReply();
                  }
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    if (!event.repeat) submit();
                  }
                }}
              />
            </TextFieldDictationCover>
          </div>
          <div className="ml-auto flex min-w-0 items-center gap-1 text-muted-foreground">
            {queued && (
              <span role="status" className="min-w-0 truncate text-xs">
                <T>Finishing dictation…</T>
              </span>
            )}
            {speech ? (
              <div
                className="contents"
                onPointerDownCapture={() => textarea.current?.focus({ preventScroll: true })}
              >
                <TextFieldSpeechControls speech={speech} disabled={locked} />
              </div>
            ) : !direct && ready ? (
              <Button
                variant="ghost"
                size="icon-sm-pill"
                aria-label={gt`Dictate`}
                title={gt`Dictate`}
                disabled={locked}
                onClick={() => props.control("dictate")}
              >
                <Mic />
              </Button>
            ) : null}
            {direct &&
              uploads &&
              typeof MediaRecorder !== "undefined" &&
              navigator.mediaDevices?.getUserMedia && (
                <DotVoice
                  key={props.room}
                  add={props.add}
                  disabled={!ready || sending || blocked || calling || dictating}
                  setRecording={props.setRecording}
                />
              )}
            {!calling && (
              <Button
                variant="ghost"
                size="icon-sm-pill"
                aria-label={gt`Start call`}
                title={gt`Start call`}
                disabled={!ready || locked || speech?.blocksSubmission}
                onClick={() => props.control("call")}
              >
                <Phone />
              </Button>
            )}
            <Button
              size="icon-sm-pill"
              className="size-8 shrink-0 rounded-full sm:size-8"
              aria-label={gt`Send to Dot`}
              title={gt`Send to Dot`}
              disabled={!canSend}
              onClick={submit}
            >
              {sending || queued ? <LoaderCircle className="animate-spin" /> : <ArrowUp />}
            </Button>
          </div>
        </div>
      </ComposerSurface.Host>
    </ComposerSurface.Shell>
  );
}
