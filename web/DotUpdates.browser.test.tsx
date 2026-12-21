import appCss from "../index.css?inline";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../test/render";
import { DotUpdateBadge, newerRelease } from "./DotUpdates";

vi.mock("~/env", async (original) => ({
  ...(await original<typeof import("~/env")>()),
  isElectron: true,
}));
const openExternal = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("~/localApi", () => ({ readLocalApi: () => ({ shell: { openExternal } }) }));

it("announces a stable release, opens only its pinned download and snoozes it", async () => {
  const release = {
    tag_name: "v10.0.0",
    draft: false,
    prerelease: false,
    body: "New Dot features",
  };
  expect(newerRelease({ ...release, tag_name: "v0.99.99" })).toBeUndefined();
  expect(() => newerRelease({ ...release, prerelease: true })).toThrow();
  expect(() => newerRelease({ ...release, tag_name: "v2.0.0/other" })).toThrow();
  const fetchRelease = vi.fn(async () => Response.json(release));
  vi.stubGlobal("fetch", fetchRelease);
  localStorage.removeItem("t3dotcode.remind");
  try {
    await using screen = await render(
      <>
        <style>{appCss}</style>
        <DotUpdateBadge />
      </>,
    );
    const badge = screen.getByRole("button", { name: "T3DotCode update v10.0.0" });
    await userEvent.click(badge);
    await expect.element(page.getByText(release.body)).toBeVisible();
    expect(openExternal).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("button", { name: "Download update" }));
    expect(openExternal).toHaveBeenCalledWith(
      navigator.platform.startsWith("Win")
        ? "https://github.com/DEVLlN/T3DotCode/releases/download/v10.0.0/T3DotCode-Setup.cmd"
        : "https://github.com/DEVLlN/T3DotCode/releases/download/v10.0.0/T3DotCode.zip",
    );
    await userEvent.click(page.getByRole("button", { name: "Remind me later" }));
    await expect.element(badge).not.toBeInTheDocument();
  } finally {
    vi.unstubAllGlobals();
    localStorage.removeItem("t3dotcode.remind");
  }
});
