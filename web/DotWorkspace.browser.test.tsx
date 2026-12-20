import appCss from "../index.css?inline";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render, act } from "../../test/render";
import { SidebarProvider } from "./ui/sidebar";
import { DotConversation } from "./DotConversation";
import { newReplies } from "./dotInbox";

it("counts new incoming messages only after a common history row", () => {
  const rows = [
    { id: "1", self: false, text: "Hi" },
    { id: "2", self: true, text: "Hi" },
    { id: "3", self: false, text: "Reply" },
  ];
  expect(newReplies([], rows)).toBe(0);
  expect(newReplies(["1"], rows)).toBe(1);
  expect(newReplies(["other"], rows)).toBe(0);
  expect(newReplies(["3"], rows)).toBe(0);
});
it("keeps a failed reply editable, and turns it into a quote only on request", async () => {
  const send = vi.fn(async () => ({ state: "busy" as const }));
  window.dotChat = {
    view: async () => ({ state: "existing" }),
    send,
    read: async () => ({
      state: "ready",
      room: "room-A",
      messages: [{ id: "target", text: "Target text", self: false, canReply: true }],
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
    await userEvent.click(screen.getByRole("button", { name: "Reply to message" }));
    await box.fill("Question");
    await userEvent.click(screen.getByRole("button", { name: "Send to Dot" }));
    await expect.element(screen.getByText("Use quoted text")).toBeVisible();
    await expect.element(box).toHaveValue("Question");
    await userEvent.click(screen.getByText("Use quoted text"));
    await expect.element(box).toHaveValue("> Target text\n\nQuestion");
    expect(send).toHaveBeenCalledExactlyOnceWith("Question", "room-A", false, [], "target");
  } finally {
    delete window.dotChat;
    sessionStorage.removeItem("t3.dot.windowDraft");
  }
});
it("pages and searches earlier messages, lists files and opens review without sending", async () => {
  const send = vi.fn(async () => ({ state: "busy" as const }));
  const tools = vi.fn(async (_room: string, action: string) =>
    action === "older"
      ? {
          state: "page",
          messages: [
            { id: "old", self: true, text: "Archive result", attachments: [{ name: "note.txt" }] },
          ],
        }
      : { state: "opened" },
  );
  window.dotChat = {
    view: async () => ({ state: "existing" }),
    send,
    tools,
    read: async () => ({
      state: "ready",
      room: "room-B",
      messages: [{ id: "m", text: "Review request", self: false, review: "Approve" }],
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
    await userEvent.click(screen.getByRole("button", { name: "Open Dot activity" }));
    await userEvent.click(page.getByRole("button", { name: "Search" }));
    await userEvent.click(page.getByRole("button", { name: "Load earlier messages" }));
    expect(tools).toHaveBeenCalledWith("room-B", "older", { before: "m" });
    await page.getByRole("searchbox").fill("archive");
    await expect.element(page.getByText("Archive result")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Files" }));
    await userEvent.click(page.getByRole("button", { name: "Download note.txt" }));
    expect(tools).toHaveBeenCalledWith("room-B", "download", {
      id: "old",
      index: 0,
      name: "note.txt",
    });
    await userEvent.click(page.getByRole("button", { name: "Activity" }));
    await userEvent.click(page.getByRole("dialog").getByText("Review in ChatGPT · Approve"));
    expect(tools).toHaveBeenCalledWith("room-B", "review", { id: "m" });
    expect(send).not.toHaveBeenCalled();
  } finally {
    delete window.dotChat;
  }
});

it("shows every approval alternative inline and submits one exact choice without opening a guest", async () => {
  const request = {
    key: "req42",
    prompt: "Allow access to this computer?",
    choices: ["Always allow", "Allow once", "Allow your dot to access this app", "Deny"],
  };
  const tools = vi.fn(async () => ({ state: "changed" }));
  const send = vi.fn(async () => ({ state: "busy" as const }));
  window.dotChat = {
    view: async () => ({ state: "existing" }),
    send,
    tools,
    read: async () => ({
      state: "ready",
      room: "A",
      messages: [{ id: "id", text: request.prompt, self: false, request }],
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
    for (const name of request.choices)
      await expect.element(screen.getByRole("button", { name, exact: true })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Allow once" }));
    await expect.element(screen.getByRole("button", { name: "Deny" })).toBeDisabled();
    expect(tools).toHaveBeenCalledExactlyOnceWith("A", "decide", {
      key: "req42",
      id: "id",
      label: "Allow once",
      index: 1,
    });
    expect(send).not.toHaveBeenCalled();
  } finally {
    delete window.dotChat;
  }
});
it("browses profile data, confirms a schedule change, searches to the earliest page and previews text", async () => {
  const tools = vi.fn(async (_room: string, action: string, args?: { before?: string }) => {
    if (action === "dashboard")
      return {
        state: "panel",
        items: [
          {
            group: "devices",
            kind: "button" as const,
            label: "Demo workstation",
            detail: "This computer · Access allowed",
            ref: "machine",
          },
          {
            group: "activity",
            kind: "button" as const,
            label: "Weekly briefing",
            detail: "Monitoring",
            ref: "task",
          },
          {
            group: "outputs",
            kind: "button" as const,
            label: "output.png",
            detail: "",
            ref: "file",
          },
        ],
      };
    if (action === "schedulePanel")
      return {
        state: "panel",
        items: [
          { group: "scheduled", kind: "button" as const, label: "Pause", detail: "", ref: "pause" },
        ],
      };
    if (action === "older")
      return {
        state: "page",
        messages:
          args?.before === "now"
            ? [{ id: "then", self: false, text: "First page" }]
            : args?.before === "then"
              ? [
                  {
                    id: "start",
                    self: true,
                    text: "Earlier result",
                    attachments: [{ name: "sample.txt" }],
                  },
                ]
              : [],
      };
    if (action === "file") return { state: "file", data: "data:text/plain;base64,cHJldmlldw==" };
    return { state: "closed" };
  });
  window.dotChat = {
    view: async () => ({ state: "existing" }),
    send: async () => ({ state: "busy" }),
    tools,
    read: async () => ({
      state: "ready",
      room: "B",
      messages: [{ id: "now", text: "Newest", self: false }],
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
    await userEvent.click(screen.getByRole("button", { name: "Open Dot activity" }));
    for (const label of ["Demo workstation", "Weekly briefing", "output.png"])
      await expect.element(page.getByText(label)).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Scheduled", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Pause", exact: true }));
    expect(tools.mock.calls.some((c) => c[1] === "panelAction")).toBe(false);
    await userEvent.click(page.getByRole("button", { name: "Confirm", exact: true }));
    expect(tools).toHaveBeenCalledWith("B", "panelAction", { ref: "pause" });
    await userEvent.click(page.getByRole("button", { name: "Search", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Search all history" }));
    await expect
      .element(page.getByText("Reached the earliest message available from Dot."))
      .toBeVisible();
    await page.getByRole("searchbox").fill("earlier");
    await expect.element(page.getByText("Earlier result")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Preview sample.txt" }));
    await expect.element(page.getByText("preview", { exact: true })).toBeVisible();
  } finally {
    delete window.dotChat;
  }
});
