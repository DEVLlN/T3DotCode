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
