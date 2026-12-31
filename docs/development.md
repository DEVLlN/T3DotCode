# Development and releases

## Compatibility and testing

| Target | Checks |
| --- | --- |
| Stable 0.1.17 | Clean macOS frontend build and browser tests |
| Nightly 0.1.18-nightly.20261220.6533 | macOS frontend build and browser tests |
| Nightly 0.1.17-nightly.20261216.6329 | Installed version detection and source patch check |
| Windows | Launcher and discovery logic included. Simulated install layouts tested. Native Windows setup awaits verification. |

Setup pins source checksums for stable 0.1.17 and 0.1.18, the Nightlies above, and Nightly builds 6574, 6587, 6600, 6683, 6859 and 6885. Other released versions use their exact official GitHub tag and require compatible frontend code and build tools. Setup stops if the tag is missing or the changes cannot be applied cleanly. Custom forks may differ from their release tag. There is no automatic switch to a different T3 version.

For manual selection, pass a quoted path to the launcher, or use `--version 0.1.17` with your installed version. Use `--list` to inspect detected apps.

## Local checks

Run `node --test tests/installed.test.mjs` for installer tests. With Electron installed, run `electron tests/session.cjs` to exercise a simulated login, avatar, send and reconnect in a temporary profile. No live account is needed. The browser tests in `web/` run inside the matching T3 web workspace after applying `scripts/overlay.mjs` with its exported `overlay(root, version)` function. Run `vp test run --project browser --maxWorkers=1 src/components/Dot*.browser.test.tsx` in `apps/web` with Playwright Chromium installed.

Based on [T3 Code](https://github.com/pingdotgg/t3code). See [LICENSE](../LICENSE) for the MIT terms.

## Publishing a release

Set `dotVersion` in `web/DotUpdates.tsx` to the release number without the leading v. After desktop checks pass, download the web artifacts with `gh run download RUN_ID --pattern "web-*" --dir packages`. Attach every `packages/web-*/T3DotCode-web-*.tar.gz`, both archives below and `T3DotCode-Setup.cmd` from the same release commit to the matching GitHub tag before publishing it as stable.

```sh
git archive --format=zip --prefix=T3DotCode/ -o T3DotCode.zip HEAD
git archive --format=tar.gz --prefix=T3DotCode/ -o T3DotCode.tar.gz HEAD
```

## Building native installers

On a Mac with Xcode command-line tools and Go, create an empty output directory. Run `git archive -o "$out/kit.zip" HEAD scripts web T3DotCode.cmd T3DotCode.command LICENSE` then `bash installers/build.sh "$out"` with `out` set to that directory. The installers use the same pinned runtime and verified interface packages as the manual launchers.
