import { RegistryContext } from "@effect/atom-react";
import * as DateTime from "effect/DateTime";
import { EnvironmentId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { render } from "../../test/render";
import appCss from "../index.css?inline";
import { DotConversation } from "./DotConversation";
import DotEnvironments, { chatGPTGrants, environmentDraft } from "./DotEnvironments";
import {
  closeUseInAnotherApp,
  mcpAppDialogRequestAtom,
  openUseInAnotherApp,
} from "./mcp/useInAnotherAppDialogStore";
import { DotSidebar } from "./sidebar/DotSidebar";
import { SidebarProvider } from "./ui/sidebar";

vi.mock("./settings/useAccessEnvironment", () => {
  const candidates = [
    { environmentId: "alpha-123", label: "Workstation", connection: { phase: "connected" } },
    { environmentId: "beta-456", label: "Build server", connection: { phase: "connected" } },
    { environmentId: "gamma-789", label: "Offline", connection: { phase: "disconnected" } },
  ];
  return { useAccessEnvironment: () => ({ candidates, environment: candidates[0] }) };
});

it("targets the selected server for setup and editable requests without sending or granting access", async () => {
  localStorage.removeItem("t3.dot.mode");
  const send = vi.fn(async () => ({ state: "busy" as const }));
  window.dotChat = {
    view: async () => ({ state: "loading" }),
    read: async () => ({ state: "ready", room: "local|/dots/home", messages: [] }),
    send,
  };
  try {
    await using screen = await render(
      <RegistryContext.Provider value={appAtomRegistry}>
        <SidebarProvider>
          <style>{appCss}</style>
          <DotSidebar />
          <DotConversation />
        </SidebarProvider>
      </RegistryContext.Provider>,
    );
    const open = async () => {
      await userEvent.click(screen.getByRole("button", { name: "Dot options" }));
      await userEvent.click(page.getByRole("menuitem", { name: "T3 environments" }));
      await expect
        .element(page.getByRole("dialog", { name: "Connect Dot to T3 Code" }))
        .toBeVisible();
    };
    await userEvent.click(screen.getByRole("button", { name: "ChatGPT Dot", exact: true }));
    const box = screen.getByRole("textbox", { name: "Message Dot" });
    await expect.element(box).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Connect T3" })).not.toBeInTheDocument();
    await open();
    await userEvent.click(page.getByRole("button", { name: "Check all online devices" }));
    expect((box.element() as HTMLTextAreaElement).value).toMatch(/alpha-123.*beta-456/);
    expect((box.element() as HTMLTextAreaElement).value).not.toContain("gamma-789");
    await box.fill("");
    await open();
    await userEvent.click(page.getByRole("button", { name: /Build server/ }));
    await userEvent.click(page.getByRole("button", { name: "Set up ChatGPT" }));
    expect(appAtomRegistry.get(mcpAppDialogRequestAtom)).toEqual({
      environmentId: "beta-456",
      forDot: true,
    });
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    closeUseInAnotherApp();
    await userEvent.click(page.getByRole("button", { name: "Check access" }));
    await expect.element(box).toHaveValue(environmentDraft("beta-456", "check", "")!);
    await box.fill("Review this project.");
    await open();
    await expect.element(page.getByRole("button", { name: "Check access" })).toBeDisabled();
    await userEvent.click(page.getByText("Ask your Dot"));
    await expect.element(page.getByRole("button", { name: "List projects" })).toBeDisabled();
    await userEvent.click(page.getByRole("button", { name: "Use my draft" }));
    await expect
      .element(box)
      .toHaveValue(environmentDraft("beta-456", "custom", "Review this project.")!);
    expect(appAtomRegistry.get(mcpAppDialogRequestAtom)).toBeNull();
    await open();
    await userEvent.click(page.getByRole("button", { name: "Set up ChatGPT" }));
    expect(appAtomRegistry.get(mcpAppDialogRequestAtom)).toEqual({
      environmentId: "beta-456",
      forDot: true,
    });
    expect(send).not.toHaveBeenCalled();
    openUseInAnotherApp(null);
    expect(appAtomRegistry.get(mcpAppDialogRequestAtom)).toEqual({ environmentId: null });
  } finally {
    closeUseInAnotherApp();
    delete window.dotChat;
  }
});

it("never substitutes the primary machine when a selected environment disappears", async () => {
  const insert = vi.fn();
  await using screen = await render(
    <DotEnvironments
      selected={EnvironmentId.make("removed")}
      select={vi.fn()}
      canDraft
      draft=""
      onClose={vi.fn()}
      insert={insert}
    />,
  );
  await expect.element(page.getByText("Choose an available environment.")).toBeVisible();
  expect(page.getByRole("button", { name: "Set up ChatGPT" }).query()).toBeNull();
  expect(page.getByRole("button", { name: "Check access" }).query()).toBeNull();
  expect(insert).not.toHaveBeenCalled();
});

it("blocks setup and actions when disconnected", async () => {
  await using screen = await render(
    <DotEnvironments
      selected={EnvironmentId.make("gamma-789")}
      select={vi.fn()}
      canDraft
      draft=""
      onClose={vi.fn()}
      insert={vi.fn()}
    />,
  );
  await expect.element(page.getByRole("button", { name: "Set up ChatGPT" })).toBeDisabled();
  expect(page.getByRole("button", { name: "Check access" }).query()).toBeNull();
});

it("keeps requests scoped, preserves drafts, and rejects unexpected IDs and double targeting", () => {
  for (const task of ["check", "projects", "threads", "preferences", "links"] as const) {
    const text = environmentDraft("env-123", task, "")!;
    expect(text).toContain("env-123");
    expect(text).toContain("t3_environment_read");
    expect(text).toContain("Do not change anything.");
    expect(environmentDraft("env-456", "custom", text)).toBeNull();
    expect(environmentDraft("env-456", task, "unsent")).toBeNull();
  }
  for (const id of ["", "id\nrun", "https://untrusted.test/?code=secret", "a".repeat(161)])
    expect(environmentDraft(id, "custom", "")).toBeNull();
  expect(environmentDraft("env-123", "custom", "a".repeat(16000))).toBeNull();
});

it("only hints at unexpired ChatGPT MCP grants, ignoring unrelated sessions", () => {
  const session = {
    client: { label: "ChatGPT", deviceType: "bot" as const },
    subject: "mcp-client",
    expiresAt: DateTime.makeUnsafe(2000),
  };
  expect(
    chatGPTGrants(
      [
        session,
        { ...session, subject: "user" },
        { ...session, expiresAt: DateTime.makeUnsafe(1500) },
        { ...session, client: { label: "Different client", deviceType: "bot" } },
      ],
      1500,
    ),
  ).toEqual([session]);
});
it("prepares management requests for review without changing existing text", () => {
  expect(environmentDraft("env-123", "change", "")).toContain("wait for my approval");
  expect(environmentDraft("env-123", "launch", "")).toContain("before launching");
  expect(environmentDraft("env-123", "change", "existing")).toBeNull();
});

it("prepares a scoped Codex CLI delegation without starting it or requesting full access", () => {
  const draft = environmentDraft("local-1", "codex", "Summarize my workspace.");
  expect(draft).toContain('environment "local-1"');
  expect(draft).toContain("t3_thread_launch");
  expect(environmentDraft("local-1", "preferCodex", "")).toContain("Do not start a task now");
  expect(draft).toContain("approval-required");
  expect(draft).toContain("Summarize my workspace.");
  expect(environmentDraft("bad\nserver", "codex", "")).toBeNull();
});
