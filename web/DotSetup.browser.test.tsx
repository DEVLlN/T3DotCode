import { RegistryContext } from "@effect/atom-react";
import { EnvironmentId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { render } from "../../test/render";
import { DotQuickSetup } from "./mcp/UseInAnotherAppDialog";
import { useAccessEnvironment } from "./settings/useAccessEnvironment";
import { UseInAnotherAppDialogHost } from "./LazyRootDialogs";
import { closeUseInAnotherApp, openDotSetup } from "./mcp/useInAnotherAppDialogStore";

// Exercise T3's real dialog host and handoff without contacting the relay,
// opening a browser, generating an approval code or granting permissions.
vi.mock("@clerk/react", async (original) => ({
  ...(await original<typeof import("@clerk/react")>()),
  useAuth: () => ({ isSignedIn: false }),
}));
vi.mock("~/cloud/publicConfig", async (original) => ({
  ...(await original<typeof import("~/cloud/publicConfig")>()),
  hasCloudPublicConfig: () => true,
}));
vi.mock("~/cloud/useCloudLinkController", () => ({
  useCloudLinkController: () => ({ linkState: { data: null, error: null } }),
}));
vi.mock("./mcp/mcpGate", () => ({
  resolveMcpGate: () => ({ kind: "open", mcpUrl: "https://example.invalid/mcp" }),
}));
vi.mock("./settings/useAccessEnvironment", () => ({
  useAccessEnvironment: (requested: string) => ({
    environment: {
      environmentId: requested === "removed" ? "fallback" : requested,
      entry: { target: { _tag: "Local" } },
      label: "Test server",
      connection: { phase: "connected" },
      serverConfig: {
        environment: {
          capabilities: { mcpApprovalCodes: true, mcpHostedApproval: requested === "hosted" },
        },
      },
    },
    label: "Test server",
  }),
}));

for (const target of ["hosted", "legacy", "removed"]) {
  it("uses the native ChatGPT setup for " + target + " environments", async () => {
    openDotSetup(EnvironmentId.make(target));
    try {
      await using screen = await render(
        <RegistryContext.Provider value={appAtomRegistry}>
          <UseInAnotherAppDialogHost />
        </RegistryContext.Provider>,
      );
      await expect
        .element(page.getByRole("dialog", { name: /Connect Dot to T3 Code/ }))
        .toBeVisible();
      if (target === "removed") {
        await expect.element(page.getByText("Connect to an environment first.")).toBeVisible();
      } else if (target === "hosted") {
        await expect
          .element(page.getByRole("button", { name: "Copy URL and open ChatGPT" }))
          .toBeVisible();
        await expect.element(page.getByText("https://example.invalid/mcp")).toBeVisible();
      } else {
        await expect.element(page.getByRole("radio", { name: /Read.only/i })).toBeChecked();
        await expect.element(page.getByRole("button", { name: "Next" })).toBeDisabled();
      }
    } finally {
      closeUseInAnotherApp();
    }
  });
}

it("shows the direct ChatGPT handoff when the selected hosted gate is open", async () => {
  function ReadyDevice() {
    const { environment } = useAccessEnvironment(EnvironmentId.make("hosted"));
    return <DotQuickSetup environment={environment!} fallback={<button>Fallback</button>} />;
  }
  await using screen = await render(
    <RegistryContext.Provider value={appAtomRegistry}>
      <ReadyDevice />
    </RegistryContext.Provider>,
  );
  await expect
    .element(screen.getByRole("button", { name: "Copy URL and open ChatGPT" }))
    .toBeVisible();
  expect(screen.getByText("Fallback").query()).toBeNull();
});
