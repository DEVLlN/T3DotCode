import { useGT } from "gt-react";
import { Reply, SmilePlus } from "lucide-react";
import { useState } from "react";
import { Button } from "./ui/button";
import { Popover, PopoverTrigger, PopoverPopup } from "./ui/popover";
import type { DotMessage } from "./dotDelivery";

export function DotMessageActions({
  message,
  disabled,
  onReply,
  onReact,
}: {
  message: DotMessage;
  disabled: boolean;
  onReply: () => void;
  onReact: (emoji: string) => void;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <div
      data-slot="dot-actions"
      data-open={open || undefined}
      className="flex shrink-0 items-center gap-0.5 text-muted-foreground pointer-fine:opacity-0 group-hover/dot:opacity-100 focus-within:opacity-100 data-open:opacity-100"
    >
      {message.canReact && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={<Button variant="ghost" size="icon-xs" disabled={disabled} />}
            aria-label={gt`Choose a reaction`}
            title={gt`React`}
          >
            <SmilePlus />
          </PopoverTrigger>
          <PopoverPopup side="top" padding="none" aria-label={gt`Quick reactions`}>
            <div className="flex max-w-full flex-wrap justify-center gap-0.5 p-1">
              {["❤️", "👍", "👎", "‼️", "😂", "✅", "👀", "🔥"].map((emoji) => {
                const selected = message.ownReaction === emoji;
                return (
                  <Button
                    key={emoji}
                    size="icon-sm-pill"
                    variant={selected ? "secondary" : "ghost"}
                    aria-label={selected ? gt`Remove ${emoji} reaction` : gt`React with ${emoji}`}
                    aria-pressed={selected}
                    disabled={disabled}
                    onClick={() => {
                      setOpen(false);
                      onReact(emoji);
                    }}
                  >
                    <span className="text-base">{emoji}</span>
                  </Button>
                );
              })}
            </div>
          </PopoverPopup>
        </Popover>
      )}
      {message.canReply && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={gt`Reply to message`}
          title={gt`Reply`}
          disabled={disabled}
          onClick={onReply}
        >
          <Reply />
        </Button>
      )}
    </div>
  );
}
