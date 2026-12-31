import { readFileSync, writeFileSync, cpSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

export const kit = resolve(import.meta.dirname, "..");
const read = (file) => readFileSync(file, "utf8");
function edit(file, before, after) {
  const text = read(file);
  if (!before || text.split(before).length !== 2)
    throw Error("Unexpected upstream source in " + file);
  writeFileSync(
    file,
    text.replace(before, () => after),
  );
}

// Only exact, unique context matches in the pinned web sources are supported.
// No fuzzy patching, external Git installation or shell command required.
export function overlay(root, version) {
  const patch = read(join(kit, "scripts/integration.patch")).replaceAll("\r\n", "\n");
  for (const section of patch.split(/^diff --git /m).slice(1)) {
    const path = section.match(/^a\/(apps\/web\/src\/[\w./-]+) b\//)?.[1];
    if (!path || path.includes("..")) throw Error("Unexpected patch target");
    for (const part of section.split(/^@@ .*?@@[^\n]*\n/m).slice(1)) {
      const lines = part.trimEnd().split("\n");
      const block = (skip) =>
        lines
          .filter((l) => !l.startsWith(skip))
          .map((l) => l.slice(1))
          .join("\n");
      const target = join(root, path);
      if (path.endsWith("/sidebar/mainAppLocation.ts") && read(target).includes("issues|workflows|wrapped")) {
        edit(target, "pull-requests|issues|workflows|wrapped", "pull-requests|issues|workflows|wrapped|dot");
      } else {
        edit(target, block("+"), block("-"));
      }
    }
  }
  const web = join(root, "apps/web/src");
  for (const entry of readdirSync(join(kit, "web"))) {
    cpSync(
      join(kit, "web", entry),
      join(web, entry === "_chat.dot.tsx" ? "routes" : "components", entry),
      { recursive: true },
    );
  }
  edit(join(web, "components/DotUpdates.tsx"), "__T3DOT_BUILD_VERSION__", version);
  // Newer T3 builds expose contracts through individual modules only.
  if (read(join(web, "components/mcp/UseInAnotherAppDialog.tsx")).includes('"@t3tools/contracts/auth"')) {
    const components = join(web, "components");
    const environments = join(components, "DotEnvironments.tsx");
    edit(environments, "  type EnvironmentId,\n", "");
    edit(environments, 'from "@t3tools/contracts";', 'from "@t3tools/contracts/auth";\nimport type { EnvironmentId } from "@t3tools/contracts/baseSchemas";');
    for (const file of ["DotConversation.tsx", "DotEnvironments.browser.test.tsx", "DotSetup.browser.test.tsx"]) {
      edit(join(components, file), 'from "@t3tools/contracts";', 'from "@t3tools/contracts/baseSchemas";');
    }
  } else {
    edit(
      join(web, "components/DotProvider.tsx"),
      'from "@t3tools/contracts/providerInstance";',
      'from "@t3tools/contracts";',
    );
  }
  const chrome = join(web, "components/sidebar/SidebarChrome.tsx");
  edit(chrome, 'import { T3Wordmark } from "../T3Wordmark";', "");
  edit(
    chrome,
    '<T3Wordmark aria-label="T3" className="h-[1cap] w-auto shrink-0" />',
    '<span title="Unofficial community build">T3DotCode</span>',
  );
  edit(chrome, '{"Code"}', version.includes("nightly") ? '{"Nightly"}' : '{"Stable"}');
  edit(chrome, "T3 Code home", "T3DotCode home");
}
