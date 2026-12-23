import appCss from "../index.css?inline";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render, act } from "../../test/render";
import { SidebarProvider } from "./ui/sidebar";
import { DotConversation } from "./DotConversation";
import { DotSidebar } from "./sidebar/DotSidebar";

it("keeps a Dot draft when changing threads, docking, restoring and closing", async () => {
  const send = vi.fn(async () => ({ state: "submitted" as const }));
  window.dotChat = {
    read: async () => ({
      state: "ready",
      room: "/dots/home",
      messages: [{ id: "one", self: false, text: "Ready to help" }],
    }),
    connect: async () => ({ state: "login" }),
    send,
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <DotSidebar />
        <DotConversation />
      </SidebarProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "ChatGPT Dot", exact: true }));
    const draft = screen.getByRole("textbox", { name: "Message Dot" });
    await expect.element(screen.getByText("Ready to help")).toBeVisible();
    await draft.fill("Keep this draft");
    await act(async () => {
      await screen.router!.navigate({ href: "/example/thread" });
    });
    await expect.element(screen.getByRole("button", { name: "Open as thread" })).toBeVisible();
    await expect.element(draft).toHaveValue("Keep this draft");
    await userEvent.click(screen.getByRole("button", { name: "Open as thread" }));
    await userEvent.click(screen.getByRole("button", { name: "Move to sidebar" }));
    await expect.element(draft).toHaveValue("Keep this draft");
    await userEvent.click(screen.getByRole("button", { name: "Close Dot" }));
    await expect.element(draft).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "ChatGPT Dot", exact: true }));
    await expect.element(draft).toHaveValue("Keep this draft");
    expect(send).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Send to Dot" }));
    expect(send).toHaveBeenCalledExactlyOnceWith("Keep this draft", "/dots/home");
  } finally {
    delete window.dotChat;
  }
});

it("offers sign-in only on request, including after a Google redirect", async () => {
  const view = vi.fn(async () => ({ state: "opened" }));
  window.dotChat = {
    view,
    read: async () => ({ state: "google" }),
    send: async () => ({ state: "busy" }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <DotSidebar />
        <DotConversation />
      </SidebarProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "ChatGPT Dot", exact: true }));
    await expect.element(screen.getByText(/Google may block/)).toBeVisible();
    expect(view).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Check sign-in" }));
    expect(view).toHaveBeenCalledExactlyOnceWith("login");
  } finally {
    delete window.dotChat;
  }
});

it("opens directly in Nightly by default without contacting Chrome", async () => {
  localStorage.removeItem("t3.dot.mode");
  const view = vi.fn(async (action: string) =>
    action === "profile" ? { state: "ready", name: "Comet" } : { state: "loading" },
  );
  const read = vi.fn(async () => ({
    state: "ready" as const,
    room: "local-1|/dots/home",
    name: "Comet",
    uploads: true,
    controls: true,
    messages: [{ id: "a", self: false, text: "Direct reply" }],
  }));
  const send = vi.fn(async () => ({ state: "busy" as const }));
  const control = vi.fn(async (action: string) => ({
    state: action === "call" ? "opened" : "ended",
  }));
  window.dotChat = { view, read, send, control };
  try {
    await using screen = await render(
      <SidebarProvider>
        <style>{appCss}</style>
        <DotSidebar />
        <DotConversation />
      </SidebarProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /^(Comet|ChatGPT Dot)$/ }));
    await expect.element(screen.getByRole("heading", { name: "Comet" })).toBeVisible();
    await expect.element(screen.getByText("Direct reply")).toBeVisible();
    expect(read).toHaveBeenCalledWith(true);
    expect(view).not.toHaveBeenCalled();
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    await expect.element(box).toBeVisible();
    expect(box.element().closest('[data-slot="composer-shell"]')).not.toBeNull();
    const editor = box.element().getBoundingClientRect();
    const attach = screen
      .getByRole("button", { name: "Attach files" })
      .element()
      .getBoundingClientRect();
    const sendButton = screen
      .getByRole("button", { name: "Send to Dot" })
      .element()
      .getBoundingClientRect();
    if (box.element().closest("section")!.clientWidth < 360) {
      expect(editor.bottom).toBeLessThanOrEqual(attach.top);
      expect(editor.bottom).toBeLessThanOrEqual(sendButton.top);
    } else {
      expect(attach.right).toBeLessThanOrEqual(editor.left);
      expect(editor.right).toBeLessThanOrEqual(sendButton.left);
    }
    expect(editor.width).toBeGreaterThan(120);
    await box.fill("One\nTwo\nThree");
    expect(box.element().getBoundingClientRect().height).toBeGreaterThan(editor.height);
    await box.fill("");
    expect(box.element().getBoundingClientRect().height).toBe(editor.height);
    const host = box.element().closest<HTMLElement>('[data-slot="composer-host"]')!;
    expect(host.textContent).not.toContain("Comet");
    await expect.element(box).toHaveAttribute("placeholder", "Message");
    await userEvent.click(host, {
      position: { x: Math.floor(host.clientWidth / 2), y: host.clientHeight - 20 },
    });
    await expect.element(box).toHaveFocus();
    await userEvent.keyboard("Lower area");
    await expect.element(box).toHaveValue("Lower area");
    expect(send).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Start call" }));
    await userEvent.click(screen.getByRole("button", { name: "End call" }));
    expect(control).toHaveBeenLastCalledWith("hangup", "local-1|/dots/home");
    await box.fill("Direct draft");
    await userEvent.click(screen.getByRole("button", { name: "Send to Dot" }));
    expect(send).toHaveBeenCalledExactlyOnceWith("Direct draft", "local-1|/dots/home");
    await expect.element(box).toHaveValue("Direct draft");
    await userEvent.click(screen.getByRole("button", { name: "Dot options" }));
    await expect.element(page.getByRole("menuitem", { name: "Reconnect" })).toBeVisible();
    await expect
      .element(page.getByRole("menuitem", { name: "Use Chrome" }))
      .not.toBeInTheDocument();
  } finally {
    delete window.dotChat;
    localStorage.removeItem("t3.dot.mode");
  }
});

it("stages a dropped file locally and sends it only with an explicit submit", async () => {
  const send = vi.fn(async () => ({ state: "submitted" as const }));
  window.dotChat = {
    send,
    read: async () => ({
      state: "ready",
      room: "7|/dots/home",
      chrome: true,
      uploads: true,
      messages: [],
    }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <DotSidebar />
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const composer = screen.getByRole("textbox", { name: "Message Dot" });
    await expect.element(screen.getByRole("button", { name: "Attach files" })).toBeVisible();
    const transfer = new DataTransfer();
    transfer.items.add(new File(["sample"], "sample.txt", { type: "text/plain" }));
    const drop = () =>
      composer
        .element()
        .dispatchEvent(
          new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }),
        );
    drop();
    const remove = screen.getByRole("button", { name: "Remove sample.txt" });
    await expect.element(remove).toBeVisible();
    await userEvent.click(remove);
    await expect.element(remove).not.toBeInTheDocument();
    drop();
    await expect.element(remove).toBeVisible();
    expect(send).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Send to Dot" }));
    await vi.waitFor(() =>
      expect(send).toHaveBeenCalledExactlyOnceWith("", "7|/dots/home", true, [
        { name: "sample.txt", type: "text/plain", data: "c2FtcGxl" },
      ]),
    );
  } finally {
    delete window.dotChat;
  }
});

it("resizes the dock from its left edge and restores the width after expanding", async () => {
  const viewport = [window.innerWidth, window.innerHeight] as const;
  await page.viewport(1280, 800);
  localStorage.removeItem("t3.dot.width");
  try {
    await using screen = await render(
      <SidebarProvider>
        <DotSidebar />
        <style>{appCss}</style>
        <div className="min-w-0 flex-1" />
        <DotConversation />
      </SidebarProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /^(Comet|ChatGPT Dot)$/ }));
    await act(async () => {
      await screen.router!.navigate({ href: "/example/thread" });
    });
    const grip = screen.getByRole("separator", { name: "Resize Dot panel" });
    await expect.element(grip).toBeVisible();
    const handle = grip.element();
    const start = Number(handle.getAttribute("aria-valuenow"));
    const dock = handle.parentElement!;
    await expect.poll(() => dock.getBoundingClientRect().width).toBe(start);
    const controls = screen.getByRole("button", { name: "Close Dot" }).element();
    expect(controls.getBoundingClientRect().right).toBeLessThanOrEqual(
      dock.getBoundingClientRect().right,
    );
    const capture = vi.spyOn(handle, "setPointerCapture").mockImplementation(() => {});
    try {
      await act(async () => {
        for (const [type, clientX] of [
          ["pointerdown", 700],
          ["pointermove", 650],
          ["pointerup", 650],
        ] as const) {
          handle.dispatchEvent(
            new PointerEvent(type, { bubbles: true, button: 0, pointerId: 2, clientX }),
          );
        }
      });
    } finally {
      capture.mockRestore();
    }
    await expect.element(grip).toHaveAttribute("aria-valuenow", String(start + 50));
    await expect
      .poll(() => document.documentElement.style.getPropertyValue("--dot-panel-width"))
      .toBe(start + 50 + "px");
    await userEvent.click(screen.getByRole("button", { name: "Open as thread" }));
    await expect.element(grip).not.toBeInTheDocument();
    expect(document.documentElement.style.getPropertyValue("--dot-panel-width")).toBe("");
    await userEvent.click(screen.getByRole("button", { name: "Move to sidebar" }));
    await expect.element(grip).toHaveAttribute("aria-valuenow", String(start + 50));
    await act(async () => {
      grip
        .element()
        .dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    await expect.element(grip).toHaveAttribute("aria-valuenow", String(start + 34));
  } finally {
    localStorage.removeItem("t3.dot.width");
    await page.viewport(...viewport);
  }
});

it("releases the composer on acceptance, keeps the new draft and reconciles delayed echoes once", async () => {
  const messages: { id: string; self: boolean; text: string; delivery?: "pending" | "issue" }[] = [
    { id: "old", self: true, text: "testing" },
  ];
  const read = async () => ({
    state: "ready" as const,
    room: "local-2|/dots/home",
    messages: [...messages],
  });
  const send = vi.fn(async () => {
    messages.push({ id: "reply", self: false, text: "Got it. Your message came through." });
    return { state: "accepted" as const };
  });
  window.dotChat = { read, send, view: async () => ({ state: "closed" }) };
  try {
    await using screen = await render(
      <SidebarProvider>
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    await expect.element(screen.getByText("testing")).toBeVisible();
    await box.fill("testing");
    await userEvent.keyboard("{Enter}");
    await expect.element(box).toHaveValue("");
    await expect.element(screen.getByText("Got it. Your message came through.")).toBeVisible();
    const log = screen.getByRole("log").element();
    expect(log.querySelectorAll("[data-user-message-bubble]")).toHaveLength(2);
    expect(log.textContent?.lastIndexOf("testing")).toBeLessThan(
      log.textContent!.indexOf("Got it."),
    );
    await box.fill("my next draft");
    await expect.element(screen.getByRole("button", { name: "Send to Dot" })).toBeEnabled();
    messages.splice(1, 0, { id: "new", self: true, text: "testing\u200B", delivery: "pending" });
    await expect.element(screen.getByText("Sending…")).toBeVisible();
    messages[1] = { id: "new", self: true, text: "testing" };
    await expect.element(screen.getByText("Sending…")).not.toBeInTheDocument();
    expect(log.querySelectorAll("[data-user-message-bubble]")).toHaveLength(2);
    await expect.element(box).toHaveValue("my next draft");
    expect(send).toHaveBeenCalledExactlyOnceWith("testing", "local-2|/dots/home");
  } finally {
    delete window.dotChat;
  }
});

it("does not mistake an old message or an unrelated reply for confirmation of a click", async () => {
  let clicked = false;
  const send = vi.fn(async () => {
    clicked = true;
    return { state: "submitted" as const };
  });
  const messages = [{ id: "old", self: true, text: "same text" }];
  window.dotChat = {
    send,
    read: async () => ({
      state: "ready",
      room: "test",
      messages: clicked
        ? [...messages, { id: "reply", self: false, text: "Other reply" }]
        : [...messages],
    }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    await expect.element(screen.getByText("same text")).toBeVisible();
    await box.fill("same text");
    await userEvent.keyboard("{Enter}{Enter}");
    await expect.element(screen.getByText("Other reply")).toBeVisible();
    await expect.element(box).toHaveValue("same text");
    expect(send).toHaveBeenCalledTimes(1);
    messages.push({ id: "new", self: true, text: "same\u00a0text" });
    await expect.element(box).toHaveValue("");
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    delete window.dotChat;
  }
});

it("keeps an unconfirmed draft available and never retries a reported failure", async () => {
  const send = vi.fn(async () => ({ state: "submitted" as const }));
  window.dotChat = {
    send,
    read: async () => ({
      state: "ready",
      room: "test",
      messages: send.mock.calls.length
        ? [{ id: "error", self: true, text: "unsent", delivery: "issue" }]
        : [],
    }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    await expect.element(screen.getByText("No messages loaded yet.")).toBeVisible();
    await box.fill("unsent");
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByText("ChatGPT couldn’t confirm this message.")).toBeVisible();
    await expect.element(box).toHaveValue("unsent");
    await userEvent.click(screen.getByRole("button", { name: "I checked" }));
    await expect.element(box).toHaveValue("unsent");
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    delete window.dotChat;
  }
});

it("opens quickly and keeps messages visible but read-only during a warm reconnect", async () => {
  let checks = 0;
  let ready = false;
  const view = vi.fn(async () => ({ state: "parked" }));
  const send = vi.fn(async () => ({ state: "busy" as const }));
  window.dotChat = {
    view,
    send,
    read: async () => {
      checks++;
      if (checks === 1 || (checks > 2 && !ready)) return { state: "loading" };
      return {
        state: "ready",
        room: "warm",
        messages: [{ id: "1", text: "Recent message", self: false }],
      };
    },
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <DotSidebar />
        <DotConversation />
      </SidebarProvider>,
    );
    const open = screen.getByRole("button", { name: /^(Comet|ChatGPT Dot)$/ });
    await userEvent.click(open);
    await expect.element(screen.getByText("Recent message"), { timeout: 1500 }).toBeVisible();
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    await box.fill("Unsent draft");
    await userEvent.click(screen.getByRole("button", { name: "Close Dot" }));
    await expect.element(box).not.toBeInTheDocument();
    expect(view).toHaveBeenCalledWith("hide");
    await userEvent.click(open);
    await expect.element(screen.getByText("Refreshing messages…")).toBeVisible();
    await expect.element(screen.getByText("Recent message")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Send to Dot" })).toBeDisabled();
    ready = true;
    await expect
      .element(screen.getByRole("button", { name: "Send to Dot" }), { timeout: 1500 })
      .toBeEnabled();
    await expect.element(box).toHaveValue("Unsent draft");
    expect(send).not.toHaveBeenCalled();
  } finally {
    delete window.dotChat;
  }
});

it("shows real Comet activity in both layouts and removes it when the signal ends", async () => {
  type Activity = { kind: "typing" | "working"; label?: string } | null;
  let activity: Activity = null;
  let wake: ((changed: boolean) => void) | undefined;
  const send = vi.fn(async () => ({ state: "busy" as const }));
  const control = vi.fn(async () => ({ state: "unavailable" }));
  window.dotChat = {
    control,
    computer: async () => null,
    view: async () => ({ state: "existing" }),
    send,
    watchActivity: async () =>
      new Promise<boolean>((resolve) => {
        wake = resolve;
      }),
    read: async () => ({
      state: "ready",
      room: "dot",
      name: "Comet",
      activity,
      messages: [{ id: "one", self: false, text: "Previous reply" }],
    }),
  };
  const change = async (next: Activity) => {
    await vi.waitFor(() => expect(wake).toBeDefined());
    activity = next;
    const notify = wake;
    wake = undefined;
    notify?.(true);
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <style>{appCss}</style>
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    await expect.element(screen.getByText("Previous reply")).toBeVisible();
    const status = screen.getByRole("status");
    await expect.element(status).toBeEmptyDOMElement();
    await change({ kind: "working", label: "Thinking" });
    await expect.element(status, { timeout: 900 }).toHaveTextContent("Comet · Thinking");
    const draft = screen.getByRole("textbox", { name: "Message Dot" });
    await draft.fill("Next question");
    await act(async () => {
      await screen.router!.navigate({ href: "/example/thread" });
    });
    await expect.element(screen.getByRole("button", { name: "Open as thread" })).toBeVisible();
    await change({ kind: "working", label: "Searching the web" });
    await expect.element(status, { timeout: 900 }).toHaveTextContent("Comet · Searching the web");
    expect(control).not.toHaveBeenCalled();
    await change({ kind: "working", label: "Using the computer" });
    const retry = screen.getByRole("button", { name: "Try again" });
    await expect.element(retry).toBeVisible();
    expect(control).toHaveBeenCalledExactlyOnceWith("computer", "dot");
    await userEvent.click(retry);
    await expect.element(retry).toBeVisible();
    expect(control).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole("button", { name: "Close Dot computer" }));
    await change({ kind: "working", label: "Using the browser" });
    await expect.element(status).toHaveTextContent("Comet · Using the browser");
    expect(control).toHaveBeenCalledTimes(2);
    await change({ kind: "typing" });
    await expect.element(status, { timeout: 900 }).toHaveTextContent("Comet · Typing");
    await change(null);
    await expect.element(status, { timeout: 900 }).toBeEmptyDOMElement();
    await expect.element(draft).toHaveValue("Next question");
    expect(send).not.toHaveBeenCalled();
  } finally {
    delete window.dotChat;
  }
});

it("updates the same outgoing bubble with a reaction and read time in the thread and dock", async () => {
  const send = vi.fn(async () => ({ state: "busy" as const }));
  let metadata: { reactions?: string[]; receipt?: string } = { receipt: "Delivered" };
  window.dotChat = {
    view: async () => ({ state: "existing" }),
    send,
    read: async () => ({
      state: "ready",
      room: "dot",
      name: "Comet",
      messages: [
        { id: "first", self: true, text: "Test" },
        { id: "reply", self: false, text: "👩🏾‍💻" },
        { id: "last", self: true, text: "Great. Respond to this with a thumbs up.", ...metadata },
      ],
    }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <style>{appCss}</style>
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    await expect.element(screen.getByText("Delivered")).toBeVisible();
    await expect.element(screen.getByText("👩🏾‍💻")).toBeVisible();
    metadata = { reactions: ["👍🏽"], receipt: "Read 1:38 PM" };
    const checkLayout = async () => {
      const badge = screen.getByRole("group", { name: "Reactions" });
      const receipt = screen.getByText("Read 1:38 PM");
      await expect.element(receipt).toBeVisible();
      await expect.element(badge).toHaveTextContent("👍🏽");
      const bubbles = screen
        .getByRole("log")
        .element()
        .querySelectorAll("[data-user-message-bubble]");
      expect(bubbles).toHaveLength(2);
      const bubble = bubbles[1]!.getBoundingClientRect();
      const reaction = badge.element().getBoundingClientRect();
      const time = receipt.element().getBoundingClientRect();
      expect(reaction.left).toBeLessThan(bubble.left);
      expect(reaction.right).toBeGreaterThan(bubble.left);
      expect(reaction.top).toBeLessThan(bubble.top);
      expect(reaction.bottom).toBeGreaterThan(bubble.top);
      expect(time.top).toBeGreaterThan(bubble.bottom);
      expect(time.right).toBeCloseTo(bubble.right);
    };
    await checkLayout();
    await act(async () => {
      await screen.router!.navigate({ href: "/example/thread" });
    });
    await expect.element(screen.getByRole("button", { name: "Open as thread" })).toBeVisible();
    await checkLayout();
    metadata = {};
    await expect.element(screen.getByText("Read 1:38 PM")).not.toBeInTheDocument();
    await expect.element(screen.getByText("👍🏽")).not.toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  } finally {
    delete window.dotChat;
  }
});

it("keeps file cards through send confirmation, expands images and opens the computer only on request", async () => {
  const control = vi.fn(async () => ({ state: "opened" }));
  const canvas = document.createElement("canvas");
  canvas.width = 40;
  canvas.height = 24;
  const preview = vi.fn(async () => canvas.toDataURL("image/webp"));
  let confirmed = false;
  const send = vi.fn(async () => {
    confirmed = true;
    return { state: "accepted" as const };
  });
  let controlled = false;
  const computer = vi.fn(async (_room: string, action: string) => {
    if (action === "close") return null;
    if (action === "control") controlled = true;
    return controlled
      ? { state: "interactive" as const }
      : { state: "preview" as const, src: canvas.toDataURL() };
  });
  window.dotChat = {
    computer,
    control,
    view: async () => ({ state: "existing" }),
    send,
    preview,
    read: async () => ({
      state: "ready",
      room: "room",
      uploads: true,
      name: "Comet",
      messages: [
        {
          id: "old",
          text: "See this",
          self: true,
          attachment: true,
          attachments: [{ name: "diagram.png", image: true }, { name: "handout.pdf" }],
        },
        ...(confirmed
          ? [
              {
                id: "echo",
                text: "",
                self: true,
                attachment: true,
                attachments: [{ name: "File" }],
              },
            ]
          : []),
      ],
    }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <style>{appCss}</style>
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    await expect.element(screen.getByText("handout.pdf")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Preview diagram.png" }));
    await expect.element(screen.getByRole("dialog")).toBeVisible();
    expect(preview).toHaveBeenCalledWith("room", "old", 0);
    await userEvent.keyboard("{Escape}");
    await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    const transfer = new DataTransfer();
    transfer.items.add(new File(["test"], "lesson.txt", { type: "text/plain" }));
    box
      .element()
      .dispatchEvent(
        new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }),
      );
    await userEvent.click(screen.getByRole("button", { name: "Send to Dot" }));
    const log = screen.getByRole("log");
    await expect.element(log.getByText("lesson.txt")).toBeVisible();
    await expect.element(screen.getByText("Submitted to ChatGPT")).not.toBeInTheDocument();
    await expect.element(log.getByText("lesson.txt")).toBeVisible();
    expect(control).not.toHaveBeenCalled();
    await box.fill("Draft");
    await act(async () => {
      await screen.router!.navigate({ href: "/example/thread" });
    });
    await userEvent.click(screen.getByRole("button", { name: "Open Dot computer" }));
    expect(control).toHaveBeenCalledExactlyOnceWith("computer", "room");
    const player = screen.getByRole("region", { name: "Floating Dot computer preview" });
    const take = player.getByRole("button", { name: "Take control of Dot computer" });
    await expect.element(take).toBeVisible();
    expect(controlled).toBe(false);
    expect(player.element().querySelectorAll("[data-preview-mini-player-resize]")).toHaveLength(8);
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    await expect.element(take).toBeVisible();
    expect(control).toHaveBeenCalledTimes(1);
    await userEvent.click(take);
    expect(computer).toHaveBeenCalledWith("room", "control");
    await expect
      .element(player.getByRole("button", { name: "Show Dot computer window" }))
      .toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Close Dot computer" }));
    await expect.element(player).not.toBeInTheDocument();
    expect(computer).toHaveBeenCalledWith("room", "close");
    await expect.element(log.getByText("lesson.txt")).toBeVisible();
    await expect.element(box).toHaveValue("Draft");
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    delete window.dotChat;
  }
});

it("renders formatted Dot replies with hanging list markers and safe links in both layouts", async () => {
  const viewport = [window.innerWidth, window.innerHeight] as const;
  await page.viewport(1280, 800);
  const send = vi.fn(async () => ({ state: "busy" as const }));
  window.dotChat = {
    send,
    view: async () => ({ state: "existing" }),
    read: async () => ({
      state: "ready",
      room: "dot",
      messages: [
        {
          id: "example",
          self: false,
          text: "Plain fallback",
          parts: [
            {
              tag: "p",
              children: [
                "On the ",
                { tag: "strong", children: ["Model A"] },
                ", here is the breakdown.",
              ],
            },
            {
              tag: "ul",
              children: [
                {
                  tag: "li",
                  children: [
                    { tag: "strong", children: ["Speed:"] },
                    " The device adjusts its operating speed based on the amount of work that is waiting in its queue.",
                  ],
                },
                {
                  tag: "li",
                  children: [
                    { tag: "strong", children: ["Power:"] },
                    " An optional battery. ",
                    { tag: "a", href: "https://example.org/specs", children: ["Model A specs"] },
                  ],
                },
              ],
            },
            {
              tag: "p",
              children: ["Summary: ", { tag: "strong", children: ["Choose a larger battery."] }],
            },
            { tag: "a", href: "javascript:void(1)", children: ["Unsafe"] },
            { tag: "a", href: "file:///tmp/example", children: ["Local"] },
          ],
        },
      ],
    }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <style>{appCss}</style>
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const log = screen.getByRole("log");
    const link = screen.getByRole("link", { name: "Model A specs" });
    await expect.element(link).toHaveAttribute("href", "https://example.org/specs");
    await expect.element(link).toHaveAttribute("target", "_blank");
    expect(log.element().querySelectorAll("a")).toHaveLength(1);
    expect(log.element().querySelectorAll("strong")).toHaveLength(4);
    await expect.element(screen.getByText("Plain fallback")).not.toBeInTheDocument();
    await expect.element(screen.getByRole("list")).toBeVisible();
    await act(async () => {
      await screen.router!.navigate({ href: "/example/thread" });
    });
    await expect.element(screen.getByRole("button", { name: "Open as thread" })).toBeVisible();
    await expect.element(link).toBeVisible();
    const list = screen.getByRole("list").element();
    const item = list.querySelector("li")!;
    expect(getComputedStyle(list).listStyleType).toBe("disc");
    expect(item.getBoundingClientRect().left).toBeGreaterThan(list.getBoundingClientRect().left);
    const range = document.createRange();
    range.selectNodeContents(item.lastChild!);
    // Chromium can return separate rectangles for trailing spaces on the same line.
    const lines = new Map<number, number>();
    for (const rect of range.getClientRects()) {
      lines.set(rect.top, Math.min(rect.left, lines.get(rect.top) ?? Infinity));
    }
    expect(lines.size).toBeGreaterThan(1);
    for (const left of [...lines.values()].slice(1)) {
      expect(left).toBeCloseTo(item.getBoundingClientRect().left, 0);
    }
    expect(log.element().scrollWidth).toBeLessThanOrEqual(log.element().clientWidth);
    expect(send).not.toHaveBeenCalled();
  } finally {
    delete window.dotChat;
    await page.viewport(...viewport);
  }
});

it("keeps the exact reply target through docking and leaves a draft alone when reacting or cancelling", async () => {
  const react = vi.fn(async () => true);
  let posted = false;
  const send = vi.fn(async () => {
    posted = true;
    return { state: "accepted" as const };
  });
  window.dotChat = {
    view: async () => ({ state: "existing" }),
    send,
    react,
    read: async () => ({
      room: "local-room",
      state: "ready",
      name: "Comet",
      messages: [
        { id: "first", text: "Same message", self: false, canReply: true, canReact: true },
        { id: "second", text: "Same message", self: false, canReply: true, canReact: true },
        ...(posted ? [{ id: "echo", self: true, text: "My reply" }] : []),
      ],
    }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <style>{appCss}</style>
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    await expect.element(box).toBeVisible();
    await box.fill("My reply");
    const reply = screen.getByRole("button", { name: "Reply to message" }).nth(1);
    await userEvent.hover(screen.getByText("Same message").nth(1));
    await userEvent.click(reply);
    await expect.element(box).toHaveFocus();
    await expect.element(screen.getByText("Replying to Comet")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect
      .element(screen.getByRole("button", { name: "Cancel reply" }))
      .not.toBeInTheDocument();
    await expect.element(box).toHaveValue("My reply");
    await userEvent.hover(screen.getByText("Same message").first());
    await userEvent.click(screen.getByRole("button", { name: "Choose a reaction" }).first());
    await userEvent.click(screen.getByRole("button", { name: "React with 👍" }));
    expect(react).toHaveBeenCalledExactlyOnceWith("local-room", "first", "👍", false);
    expect(send).not.toHaveBeenCalled();
    await userEvent.hover(screen.getByText("Same message").nth(1));
    await userEvent.click(reply);
    await act(async () => {
      await screen.router!.navigate({ href: "/example/thread" });
    });
    await expect.element(screen.getByText("Replying to Comet")).toBeVisible();
    await expect.element(box).toHaveValue("My reply");
    await userEvent.click(screen.getByRole("button", { name: "Send to Dot" }));
    await vi.waitFor(() =>
      expect(send).toHaveBeenCalledExactlyOnceWith("My reply", "local-room", false, [], "second"),
    );
    await expect.element(box).toHaveValue("");
    await expect
      .element(screen.getByRole("button", { name: "Cancel reply" }))
      .not.toBeInTheDocument();
    await expect
      .poll(
        () =>
          screen
            .getByRole("log")
            .element()
            .querySelector('[data-dot-message-id="echo"] [data-slot="dot-quote"]')?.textContent,
      )
      .toBe("Same message");
  } finally {
    delete window.dotChat;
  }
});

it("groups real Dot times and opens the selected call transcript in both layouts", async () => {
  const viewport = [window.innerWidth, window.innerHeight] as const;
  await page.viewport(1280, 800);
  const transcript = vi.fn(async () => true);
  const send = vi.fn(async () => ({ state: "busy" as const }));
  const summary = "You discussed the weekend itinerary and agreed to leave at noon.";
  window.dotChat = {
    view: async () => ({ state: "existing" }),
    send,
    transcript,
    read: async () => ({
      state: "ready",
      room: "dot",
      messages: [
        {
          id: "audio",
          self: true,
          text: "Fallback",
          timestamp: "Today 1:21 PM",
          createdAt: "2026-12-17T18:21:00Z",
          calls: [{ label: "0:16 · Call ended", summary, transcript: true }],
        },
        {
          id: "after",
          self: true,
          text: "testing",
          createdAt: "2026-12-17T18:21:08Z",
          receipt: "Read 1:22 PM",
        },
        { id: "same", self: false, text: "Same group", createdAt: "2026-12-17T18:51:08Z" },
        { id: "gap", self: false, text: "Later", createdAt: "2026-12-17T19:21:09Z" },
        {
          id: "failed",
          self: true,
          text: "Call failed",
          calls: [{ label: "Call failed", summary: "", transcript: false }],
        },
      ],
    }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <style>{appCss}</style>
        <DotConversation />
      </SidebarProvider>,
    );
    for (const href of ["/dot", "/example/thread"]) {
      await act(async () => {
        await screen.router!.navigate({ href });
      });
      const card = screen.getByRole("button", { name: /0:16 · Call ended/ });
      await expect.element(card).toBeVisible();
      await expect.element(screen.getByText(summary)).toBeVisible();
      await expect.element(screen.getByText("Read 1:22 PM")).toBeVisible();
      await expect.element(screen.getByText("Today 1:21 PM")).toBeVisible();
      await expect.element(screen.getByText("Fallback")).not.toBeInTheDocument();
      const log = screen.getByRole("log").element();
      expect(log.querySelectorAll('[data-slot="dot-timestamp"]')).toHaveLength(2);
      expect(log.querySelectorAll('button[data-slot="dot-call-card"]')).toHaveLength(1);
      expect(log.scrollWidth).toBeLessThanOrEqual(log.clientWidth);
      expect(card.element().scrollWidth).toBeLessThanOrEqual(card.element().clientWidth);
      const after = log.querySelector('[data-dot-message-id="after"]')!.getBoundingClientRect();
      const audio = card.element().getBoundingClientRect();
      expect(Math.abs(after.right - audio.right)).toBeLessThan(2);
      expect(after.top - audio.bottom).toBeLessThan(9);
      await userEvent.click(card);
      expect(transcript).toHaveBeenLastCalledWith("dot", "audio", 0);
    }
    expect(transcript).toHaveBeenCalledTimes(2);
    expect(send).not.toHaveBeenCalled();
  } finally {
    delete window.dotChat;
    await page.viewport(...viewport);
  }
});

it("keeps a Dot connection status and its setup action between the original paragraphs", async () => {
  const viewport = [window.innerWidth, window.innerHeight] as const;
  await page.viewport(1280, 800);
  const passwords = vi.fn(async () => true);
  const send = vi.fn(async () => ({ state: "busy" as const }));
  window.dotChat = {
    view: async () => ({ state: "existing" }),
    passwords,
    send,
    read: async () => ({
      state: "ready",
      room: "local-room",
      messages: [
        {
          id: "reply",
          self: false,
          text: "Fallback",
          parts: [
            {
              tag: "p",
              children: [
                "Yes. It’s called ",
                { tag: "strong", children: ["1Password for Agents"] },
                ", on your device, open ",
                { tag: "password-settings", children: ["ChatGPT → Settings → Passwords"] },
                ", choose ",
                { tag: "strong", children: ["Connect"] },
                " to continue. ",
                {
                  tag: "a",
                  href: "https://example.org/guide",
                  children: ["1Password’s setup guide"],
                },
              ],
            },
            {
              tag: "connection",
              children: ["1Password isn’t connected"],
              actionLabel: "Connect 1Password",
            },
            { tag: "p", children: ["After that, approve the request."] },
          ],
        },
        {
          id: "another",
          self: false,
          text: "Fallback",
          parts: [{ tag: "connection", children: ["1Password is connected"] }],
        },
      ],
    }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <style>{appCss}</style>
        <DotConversation />
      </SidebarProvider>,
    );
    for (const href of ["/dot", "/example/thread"]) {
      await act(async () => {
        await screen.router!.navigate({ href });
      });
      const settings = screen.getByRole("button", { name: "ChatGPT → Settings → Passwords" });
      const connect = screen.getByRole("button", { name: "Connect 1Password" });
      await expect.element(settings).toBeVisible();
      await expect.element(connect).toBeVisible();
      await expect.element(screen.getByText("1Password is connected")).toBeVisible();
      await expect
        .element(screen.getByRole("link", { name: "1Password’s setup guide" }))
        .toHaveAttribute("href", "https://example.org/guide");
      const log = screen.getByRole("log").element();
      const badge = log.querySelector('[data-slot="dot-connection"]')!;
      expect(badge.previousElementSibling?.tagName).toBe("P");
      expect(badge.nextElementSibling?.tagName).toBe("P");
      expect(badge.scrollWidth).toBeLessThanOrEqual(badge.clientWidth);
      expect(log.scrollWidth).toBeLessThanOrEqual(log.clientWidth);
      expect(log.querySelectorAll('[data-slot="dot-connection"] button')).toHaveLength(1);
      await userEvent.click(settings);
      expect(passwords).toHaveBeenLastCalledWith("local-room", "reply", "settings");
      await userEvent.click(connect);
      expect(passwords).toHaveBeenLastCalledWith("local-room", "reply", "connect");
    }
    expect(passwords).toHaveBeenCalledTimes(4);
    expect(send).not.toHaveBeenCalled();
  } finally {
    delete window.dotChat;
    await page.viewport(...viewport);
  }
});

it("keeps a blocked multiline message only in the composer and opens a saved draft on request", async () => {
  const send = vi.fn(async () => ({ state: "not-sent" as const }));
  const control = vi.fn(async () => ({ state: "opened" }));
  window.dotChat = {
    view: async () => ({ state: "existing" }),
    send,
    control,
    read: async () => ({ state: "ready", room: "local-room", hasDraft: true, messages: [] }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const text = '"A quoted paragraph."\nWhat does it mean?';
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    await expect.element(screen.getByText("No messages loaded yet.")).toBeVisible();
    await expect.element(screen.getByText("ChatGPT has an unfinished draft.")).toBeVisible();
    expect(send).not.toHaveBeenCalled();
    expect(control).not.toHaveBeenCalled();
    await box.fill(text);
    await userEvent.click(screen.getByRole("button", { name: "Send to Dot" }));
    const open = screen.getByRole("button", { name: "Review ChatGPT draft" });
    await expect.element(screen.getByText(/Not sent. ChatGPT couldn’t prepare/)).toBeVisible();
    await expect.element(open).toBeVisible();
    await expect.element(box).toHaveValue(text);
    expect(
      screen.getByRole("log").element().querySelectorAll("[data-user-message-bubble]"),
    ).toHaveLength(0);
    expect(control).not.toHaveBeenCalled();
    await userEvent.click(open);
    expect(control).toHaveBeenCalledExactlyOnceWith("draft", "local-room");
    expect(send).toHaveBeenCalledExactlyOnceWith(text, "local-room");
  } finally {
    delete window.dotChat;
  }
});

it("hides the provisional bubble during review and accepts a late multiline echo without resending", async () => {
  const send = vi.fn(async () => ({ state: "review" as const }));
  let received = false;
  const text = "Quoted text\n\nFollow-up question";
  window.dotChat = {
    view: async () => ({ state: "existing" }),
    send,
    read: async () => ({
      state: "ready",
      room: "local-room",
      messages: received
        ? [{ id: "confirmed", self: true, text: "Quoted text\nFollow-up question" }]
        : [],
    }),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    await expect.element(screen.getByText("No messages loaded yet.")).toBeVisible();
    await box.fill(text);
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByRole("button", { name: "I checked" })).toBeVisible();
    await expect.element(box).toHaveValue(text);
    const log = screen.getByRole("log").element();
    expect(log.querySelectorAll("[data-user-message-bubble]")).toHaveLength(0);
    await userEvent.keyboard("{Enter}");
    received = true;
    await expect.element(box).toHaveValue("");
    expect(log.querySelectorAll("[data-user-message-bubble]")).toHaveLength(1);
    expect(send).toHaveBeenCalledExactlyOnceWith(text, "local-room");
  } finally {
    delete window.dotChat;
  }
});

it("blocks switching with an unfinished draft and routes the next message to the selected Dot", async () => {
  let active = "Luna";
  const send = vi.fn(async () => ({ state: "submitted" as const }));
  const switchDot = vi.fn(async () => {
    active = "Nova";
    return true;
  });
  window.dotChat = {
    view: async () => ({ state: "loading" }),
    read: async () => ({
      state: "ready",
      room: active,
      name: active,
      dots: [{ path: "/dots/nova", name: "Nova" }],
      messages: [{ id: "one", self: false, text: "Hello from " + active }],
    }),
    switchDot,
    send,
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <style>{appCss}</style>
        <DotSidebar />
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    const choose = async () => {
      await userEvent.click(screen.getByRole("button", { name: "Switch Dot" }));
      await userEvent.click(page.getByRole("menuitem", { name: "Nova" }));
    };
    await box.fill("Private draft");
    await choose();
    expect(switchDot).not.toHaveBeenCalled();
    await expect.element(box).toHaveValue("Private draft");
    await box.fill("");
    await choose();
    await expect.element(screen.getByText("Hello from Nova")).toBeVisible();
    expect(send).not.toHaveBeenCalled();
    await box.fill("Hello");
    await userEvent.click(screen.getByRole("button", { name: "Send to Dot" }));
    expect(send).toHaveBeenCalledExactlyOnceWith("Hello", "Nova");
  } finally {
    delete window.dotChat;
  }
});

it("shows the sidebar picker only for multiple Dots and opens pinned Dots without moving pins", async () => {
  const dots = ["Luna", "Nova", "Sol"].map((name) => ({ name, path: "/dots/" + name }));
  let active = dots[0]!;
  let multiple = false;
  const switchDot = vi.fn(async (_room: string, choice: typeof active | null) => {
    active = choice!;
    return true;
  });
  localStorage.removeItem("t3.dot.pins");
  window.dotChat = {
    view: async () => ({ state: "loading" }),
    read: async () => ({
      state: "ready",
      room: active.path,
      dotPath: active.path,
      name: active.name,
      dots: multiple ? dots.filter((dot) => dot !== active) : [],
      messages: [{ id: "one", self: false, text: "Hello from " + active.name }],
    }),
    switchDot,
    send: vi.fn(),
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <style>{appCss}</style>
        <DotSidebar />
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const button = (name: string) => screen.getByRole("button", { name, exact: true });
    const click = (name: string) =>
      userEvent.click(page.getByRole("button", { name, exact: true }));
    await expect.element(screen.getByText("Hello from Luna")).toBeVisible();
    await expect.element(button("Choose Dots")).not.toBeInTheDocument();
    multiple = true;
    await expect.element(button("Choose Dots")).toBeVisible();
    await click("Choose Dots");
    await click("Pin Nova");
    await click("Pin Sol");
    await userEvent.keyboard("{Escape}");
    await expect.element(button("Luna")).not.toBeInTheDocument();
    const composer = screen.getByRole("textbox", { name: "Message Dot" });
    await composer.fill("Unsent");
    await click("Nova");
    await expect.element(composer).toHaveValue("Unsent");
    expect(switchDot).not.toHaveBeenCalled();
    await composer.fill("");
    await click("Nova");
    await expect.element(screen.getByText("Hello from Nova")).toBeVisible();
    expect(switchDot).toHaveBeenCalledExactlyOnceWith("/dots/Luna", dots[1]);
    await click("Choose Dots");
    await click("Pin all");
    await click("Unpin Sol");
    await click("Unpin Luna");
    await userEvent.keyboard("{Escape}");
    await expect.element(button("Nova")).toBeVisible();
    await expect.element(button("Sol")).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("t3.dot.pins")!)).toEqual(["/dots/Nova"]);
  } finally {
    localStorage.removeItem("t3.dot.pins");
    delete window.dotChat;
  }
});

it("uses the Dot palette to switch and restore independent text drafts", async () => {
  const names = ["Luna", "Nova"];
  let active = names[0]!;
  let revision = 0;
  const send = vi.fn();
  window.dotChat = {
    view: async () => ({ state: "loading" }),
    read: async () => ({
      state: "ready",
      room: revision + "|" + active,
      name: active,
      dotKey: "session-" + active,
      dotPath: "/dots/" + active,
      dots: names
        .filter((n) => n !== active)
        .map((name) => ({ name, path: "/dots/" + name, unread: 3 })),
      messages: [{ id: "hello", text: "Hello " + active, self: false }],
    }),
    switchDot: async (_room, choice) => {
      active = choice!.name;
      revision++;
      return true;
    },
    send,
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <style>{appCss}</style>
        <DotSidebar />
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    await box.fill("Luna's draft");
    for (const name of ["Nova", "Luna"]) {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          ctrlKey: true,
          shiftKey: true,
          code: "KeyJ",
          bubbles: true,
        }),
      );
      await page.getByRole("textbox", { name: "Find a Dot" }).fill(name);
      await userEvent.keyboard("{Enter}");
      await expect.element(screen.getByText("Hello " + name)).toBeVisible();
      if (name === "Nova") {
        await expect.element(box).toHaveValue("");
        await box.fill("Nova's draft");
      }
    }
    await expect.element(box).toHaveValue("Luna's draft");
    expect(send).not.toHaveBeenCalled();
  } finally {
    delete window.dotChat;
    sessionStorage.removeItem("t3.dot.windowDraft");
  }
});

it("records only while held and stages a voice attachment without sending", async () => {
  const send = vi.fn();
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] };
  const microphone = vi
    .spyOn(navigator.mediaDevices, "getUserMedia")
    .mockResolvedValue(stream as unknown as MediaStream);
  class Recorder {
    state = "inactive";
    stream = stream;
    mimeType = "audio/webm";
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["audio"]) });
      this.onstop?.();
    }
  }
  vi.stubGlobal("MediaRecorder", Recorder);
  window.dotChat = {
    view: async () => ({ state: "loading" }),
    read: async () => ({ state: "ready", room: "voice", uploads: true, messages: [] }),
    send,
  };
  try {
    await using screen = await render(
      <SidebarProvider>
        <DotConversation />
      </SidebarProvider>,
    );
    await act(async () => {
      await screen.router!.navigate({ href: "/dot" });
    });
    const button = screen.getByRole("button", { name: "Hold to record voice message" });
    await expect.element(button).toBeVisible();
    expect(microphone).not.toHaveBeenCalled();
    const element = button.element();
    element.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    await expect.element(screen.getByRole("button", { name: "Release to attach" })).toBeVisible();
    element.dispatchEvent(new KeyboardEvent("keyup", { key: " ", bubbles: true }));
    await expect.element(screen.getByRole("button", { name: /Remove Voice-.*webm/ })).toBeVisible();
    expect(stop).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  } finally {
    microphone.mockRestore();
    vi.unstubAllGlobals();
    delete window.dotChat;
  }
});
