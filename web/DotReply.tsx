import { useGT } from "gt-react";
import { lazy, Suspense, Fragment, useState, type ReactNode } from "react";
import type { DotPart } from "./dotDelivery";

const DotMath = lazy(() => import("./DotMath"));
type OpenPasswords = ((action: "settings" | "connect") => Promise<boolean>) | undefined;

function PasswordLink({
  action,
  children,
  open,
}: {
  action: "settings" | "connect";
  children: ReactNode;
  open: OpenPasswords;
}) {
  const gt = useGT();
  const [state, setState] = useState<"idle" | "opening" | "failed">("idle");
  const style =
    "cursor-pointer text-start text-inherit underline underline-offset-2 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-ring";
  if (!open) {
    // Browser connector mode has no access to the local desktop session.
    const href =
      action === "connect"
        ? "https://chatgpt.com/settings/passwords?connect=onepassword"
        : "https://chatgpt.com/settings/passwords#onepassword";
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={style}>
        {children}
      </a>
    );
  }
  return (
    <>
      <button
        type="button"
        className={style}
        disabled={state === "opening"}
        aria-busy={state === "opening"}
        onClick={async () => {
          setState("opening");
          const ok = await open(action).catch(() => false);
          setState(ok ? "idle" : "failed");
        }}
      >
        {children}
        {state === "opening" && "…"}
      </button>
      {state === "failed" && (
        <span
          role="status"
          className="block text-xs text-muted-foreground"
        >{gt`Couldn’t open ChatGPT password settings. Check the current connection status and try again.`}</span>
      )}
    </>
  );
}

function renderPart(part: DotPart, index: number, openPasswords: OpenPasswords): ReactNode {
  if (typeof part === "string") return part;
  const children = part.children.map((child, i) => renderPart(child, i, openPasswords));
  // The bridge reads an external page. Only these elements and attributes
  // can reach T3, even if a connector sends unexpected markup.
  const tag = part.tag;
  switch (tag) {
    case "math":
    case "math-block": {
      const formula = part.children[0];
      if (typeof formula !== "string" || formula.length > 4096)
        return <Fragment key={index}>{children}</Fragment>;
      return (
        <Suspense key={index} fallback={formula}>
          <DotMath formula={formula} block={tag === "math-block"} />
        </Suspense>
      );
    }
    case "table":
      return (
        <div key={index} className="max-w-full overflow-x-auto">
          <table className="w-full text-left [&_td]:border [&_th]:border [&_td]:p-2 [&_th]:p-2">
            {children}
          </table>
        </div>
      );
    case "thead":
    case "tbody":
    case "tr":
    case "th":
    case "td":
    case "tfoot":
    case "caption": {
      const Tag = tag;
      return <Tag key={index}>{children}</Tag>;
    }

    case "password-settings":
      return (
        <PasswordLink key={index} action="settings" open={openPasswords}>
          {children}
        </PasswordLink>
      );
    case "connection":
      return (
        <span
          key={index}
          data-slot="dot-connection"
          className="my-1 flex w-fit max-w-full flex-wrap items-baseline gap-x-2 gap-y-1 rounded-md border border-current/70 px-2 py-1 text-xs leading-4 [overflow-wrap:anywhere]"
        >
          <span role="status">{children}</span>
          {part.actionLabel && (
            <PasswordLink action="connect" open={openPasswords}>
              {part.actionLabel}
            </PasswordLink>
          )}
        </span>
      );
    case "a": {
      const url = part.href && URL.parse(part.href);
      if (
        url &&
        (url.protocol === "https:" || url.protocol === "http:") &&
        !url.username &&
        !url.password
      ) {
        return (
          <a key={index} href={url.href} target="_blank" rel="noopener noreferrer">
            {children}
          </a>
        );
      }
      return <Fragment key={index}>{children}</Fragment>;
    }
    case "br":
      return <br key={index} />;
    case "ol":
      return (
        <ol key={index} start={part.start}>
          {children}
        </ol>
      );
    case "li":
      return (
        <li key={index} value={part.value}>
          {children}
        </li>
      );
    case "pre":
      return (
        <pre key={index} className="max-w-full overflow-x-auto whitespace-pre">
          {children}
        </pre>
      );
    case "strong":
    case "em":
    case "s":
    case "del":
    case "code":
    case "sub":
    case "sup":
    case "p":
    case "div":
    case "blockquote":
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6":
    case "ul": {
      const Tag = tag;
      return <Tag key={index}>{children}</Tag>;
    }
    default:
      return <Fragment key={index}>{children}</Fragment>;
  }
}

export function DotReply({
  parts,
  openPasswords,
}: {
  parts: DotPart[];
  openPasswords: OpenPasswords;
}) {
  return (
    <div
      data-slot="dot-reply"
      className="chat-markdown min-w-0 max-w-full select-text whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere] [&_li>p:first-child]:mt-0 [&_li>p:last-child]:mb-0"
    >
      {parts.map((part, index) => renderPart(part, index, openPasswords))}
    </div>
  );
}
