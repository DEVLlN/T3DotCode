import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { requestDot, useDotDirectory, useDotIdentity, type DotChoice } from "./DotIdentity";

export function DotPalette() {
  const gt = useGT();
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const dots = useDotDirectory();
  const { name } = useDotIdentity();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const options = (dots.length ? dots : [{ name: name || gt`ChatGPT Dot`, path: "" }]).filter(
    (dot) => dot.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        !(e.ctrlKey || e.metaKey) ||
        !e.shiftKey ||
        e.altKey ||
        e.code !== "KeyJ" ||
        e.repeat ||
        e.isComposing
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      if (dialog.current?.open) return dialog.current.close();
      setQuery("");
      setIndex(0);
      dialog.current?.showModal();
      dialog.current?.querySelector("input")?.focus();
    }
    window.addEventListener("keydown", shortcut, true);
    return () => window.removeEventListener("keydown", shortcut, true);
  }, []);
  function choose(dot: DotChoice) {
    dialog.current?.close();
    requestDot(dot.path ? dot : null);
    void navigate({ to: "/dot" }).then(() =>
      document.querySelector<HTMLTextAreaElement>("[data-dot-editor]")?.focus(),
    );
  }
  return (
    <dialog
      ref={dialog}
      aria-label={gt`Message a Dot`}
      className="fixed inset-0 m-auto w-96 max-w-[92vw] rounded-xl border border-border bg-popover text-popover-foreground shadow-xl backdrop:bg-black/40"
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current.close();
      }}
    >
      <input
        className="w-full border-b border-border bg-transparent px-4 py-3 text-sm outline-none"
        aria-label={gt`Find a Dot`}
        placeholder={gt`Find a Dot`}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setIndex(0);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || !options.length) return;
          if (e.key === "Enter" && options[index]) {
            e.preventDefault();
            choose(options[index]);
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const next =
              (index + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
            setIndex(next);
            dialog.current?.querySelectorAll("button")[next]?.scrollIntoView({ block: "nearest" });
          }
        }}
      />
      <div className="max-h-[45vh] overflow-y-auto p-1.5">
        {!options.length && (
          <p className="p-2 text-sm text-muted-foreground">{gt`No matching Dots`}</p>
        )}
        {options.map((dot, i) => (
          <button
            key={dot.path}
            type="button"
            className="block w-full truncate rounded-lg px-3 py-2 text-left text-sm hover:bg-accent aria-[current=true]:bg-accent"
            aria-current={index === i}
            onClick={() => choose(dot)}
          >
            {dot.name}
          </button>
        ))}
      </div>
    </dialog>
  );
}
