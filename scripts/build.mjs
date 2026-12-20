import { execFileSync } from "node:child_process";
import { join, dirname, delimiter } from "node:path";
import { existsSync } from "node:fs";

export function build(root, version) {
  const env = {
    ...process.env,
    APP_VERSION: version,
    VITE_RELEASE_CHANNEL: version.includes("nightly") ? "nightly" : "stable",
    T3CODE_WEB_SOURCEMAP: "0",
    RAYON_NUM_THREADS: "2",
    GOMAXPROCS: "2",
    PATH: [dirname(process.execPath), join(root, "node_modules/.bin"), process.env.PATH].join(
      delimiter,
    ),
  };
  for (const key of Object.keys(env)) {
    if (key.startsWith("VITE_") && key !== "VITE_RELEASE_CHANNEL") delete env[key];
  }
  const web = join(root, "apps/web");
  execFileSync(process.execPath, [join(root, "node_modules/vite-plus/bin/vp"), "build"], {
    cwd: web,
    env,
    stdio: "inherit",
  });
  if (!existsSync(join(web, "dist/index.html"))) throw Error("Missing web output");
  return join(web, "dist");
}
